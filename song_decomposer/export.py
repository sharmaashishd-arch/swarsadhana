from bisect import bisect_right
from pathlib import Path
import json
import shutil
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

import mido
import numpy as np
import soundfile as sf


PPQ = 960
DEFAULT_MIDI_BPM = 120


class MidiClock:
    def __init__(self, rhythm):
        beats = [beat["time_s"] for beat in rhythm["grid"]]
        fallback = 60 / (rhythm["bpm"] or DEFAULT_MIDI_BPM)
        intervals = [b - a for a, b in zip(beats, beats[1:])]
        first = intervals[0] if intervals else fallback
        initial = mido.bpm2tempo(60 / first)
        self.times = [0.]
        self.ticks = [0]
        self.tempos = [initial]
        if beats:
            offset = round(beats[0] * PPQ / first)
            if offset > 0:
                self.tempos[0] = round(beats[0] * 1_000_000 * PPQ / offset)
            for i, time_s in enumerate(beats):
                tempo = round((intervals[min(i, len(intervals) - 1)] if intervals else fallback) * 1e6)
                tick = offset + i * PPQ
                if tick == 0:
                    self.tempos[0] = tempo
                else:
                    self.times.append(time_s)
                    self.ticks.append(tick)
                    self.tempos.append(tempo)

    def tick_at(self, time_s):
        i = bisect_right(self.times, time_s) - 1
        return self.ticks[i] + round((time_s - self.times[i]) * 1_000_000 * PPQ / self.tempos[i])


def _midi_note(hz):
    return 69 + 12 * np.log2(hz / 440)


def _event_track(midi, name, events):
    track = midi.add_track(name)
    previous = 0
    for tick, order, message in sorted(events, key=lambda row: (row[0], row[1])):
        track.append(message.copy(time=tick - previous))
        previous = tick


def _melody_events(notes, tonic, clock, channel, pitch_data=None):
    events = []
    if pitch_data:
        for control, value in [(101, 0), (100, 0), (6, 2), (38, 0), (101, 127), (100, 127)]:
            events.append((0, -1, mido.Message("control_change", channel=channel, control=control, value=value)))
        hz = np.asarray(pitch_data["hz"], dtype=float)
        step = pitch_data["step_seconds"]
    for note in notes:
        start, end = clock.tick_at(note["start_s"]), clock.tick_at(note["end_s"])
        end = max(end, start + 1)
        key = max(0, min(127, round(_midi_note(tonic) + note["step"])))
        events.append((start, 3, mido.Message("note_on", channel=channel, note=key, velocity=80)))
        events.append((end, 0, mido.Message("note_off", channel=channel, note=key)))
        if pitch_data:
            index = max(0, round(note["start_s"] / step))
            stop = min(len(hz), round(note["end_s"] / step))
            previous = None
            for i in range(index, stop):
                if not np.isfinite(hz[i]) or hz[i] <= 0:
                    continue
                bend = int(np.clip(round((_midi_note(hz[i]) - key) * 4096), -8192, 8191))
                if bend != previous:
                    tick = min(end - 1, max(start, clock.tick_at(i * step)))
                    events.append((tick, 2, mido.Message("pitchwheel", channel=channel, pitch=bend)))
                    previous = bend
            events.append((end, 1, mido.Message("pitchwheel", channel=channel, pitch=0)))
    return events


def _write_midi(path, report, evidence, *, bends=False, drone=False):
    rhythm = report["rhythm"]
    clock = MidiClock(rhythm)
    signature = rhythm["meter_midi"] or [4, 4]
    midi = mido.MidiFile(type=1, ticks_per_beat=PPQ)
    events = [(0, 1, mido.MetaMessage("time_signature", numerator=signature[0],
                                     denominator=signature[1]))]
    previous = None
    for tick, tempo in zip(clock.ticks, clock.tempos):
        if tempo != previous:
            events.append((tick, 0, mido.MetaMessage("set_tempo", tempo=tempo)))
        previous = tempo
    for section in report["sections"]:
        events.append((clock.tick_at(section["start_s"]), 2,
                       mido.MetaMessage("marker", text=section["label"])))
    for beat in rhythm["grid"]:
        if "X" in beat["markers"]:
            events.append((clock.tick_at(beat["time_s"]), 3,
                           mido.MetaMessage("marker", text="Sam")))
    _event_track(midi, "Tempo and markers", events)
    tonic = report["tonic"]["hz"] if report["tonic"] else None
    if tonic and report["expressive_notes"]:
        _event_track(midi, "Vocal melody estimate", _melody_events(
            report["expressive_notes"], tonic, clock, 0, evidence["pitch"] if bends else None))
    if tonic and report["accompaniment_notes"]:
        _event_track(midi, "Melodic accompaniment estimate", _melody_events(
            report["accompaniment_notes"], tonic, clock, 1,
            evidence["accompaniment_pitch"] if bends else None))
    if drone and tonic:
        _event_track(midi, "Sa drone (synthetic)", _melody_events(
            [{"start_s": 0, "end_s": report["duration_s"], "step": 0}], tonic, clock, 2))
    midi.save(path)


def notation_table(report):
    cols = ["Start (s)", "End (s)", "Swara", "Cycle", "Matra", "Within matra", "Marker"]
    lines = ["# Singable notation", "", "| " + " | ".join(cols) + " |",
             "|" + "|".join("---" for _ in cols) + "|"]
    rows = report["swaras"]
    if not rows:
        return "# Singable notation\n\nNo swaras could be transcribed.\n"
    seen = set()
    for row in rows:
        index = row["beat_index"]
        markers = "/".join(row["markers"]) if index not in seen else ""
        seen.add(index)
        values = [row["start_s"], row["end_s"], row["swar"].replace("'", "′"),
                  row["cycle"], row["matra"], row["matra_fraction"], markers]
        lines.append("| " + " | ".join("" if x is None else str(x) for x in values) + " |")
    return "\n".join(lines) + "\n"


def write_package(output: Path, report, evidence, *, stems=None, original=None,
                  bends=False, drone=False):
    if (stems is None) == (original is None):
        raise ValueError("Provide either fresh stems or an existing export package.")
    if output.exists():
        raise ValueError(f"Output already exists: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="swar-package-", dir=output.parent) as tmp:
        folder = Path(tmp)
        midi = folder / "arrangement.mid"
        _write_midi(midi, report, evidence, bends=bends, drone=drone)
        result = folder / "result.zip"
        with ZipFile(result, "w", compression=ZIP_DEFLATED, compresslevel=4) as package:
            package.write(midi, midi.name)
            package.writestr("notation.md", notation_table(report))
            if stems is not None:
                peak = max(float(np.max(np.abs(stem))) for stem in stems.values())
                gain = min(1., .999 / peak) if peak else 1.
                report["stem_gain"] = gain
                for key, stem in stems.items():
                    wav = folder / (key + ".wav")
                    sf.write(wav, stem * gain, evidence["sample_rate"], subtype="PCM_24")
                    package.write(wav, "stems/" + wav.name)
                    wav.unlink()
            else:
                with ZipFile(original) as incoming:
                    previous = json.loads(incoming.read("analysis.json"))
                    report["stem_gain"] = previous.get("stem_gain", 1.)
                    for info in incoming.infolist():
                        path = Path(info.filename)
                        if path.parent == Path("stems") and path.suffix == ".wav":
                            with incoming.open(info) as source, package.open(
                                    f"stems/{path.name}", "w", force_zip64=True) as target:
                                shutil.copyfileobj(source, target)
            for filename, content in [("analysis.json", report), ("evidence.json", evidence)]:
                package.writestr(filename, json.dumps(content, ensure_ascii=True, allow_nan=False))
            package.writestr("IMPORT.txt", (Path(__file__).parent / "import_instructions.txt").read_text())
        # A same-filesystem link publishes the completed ZIP without overwriting another export.
        output.hardlink_to(result)
