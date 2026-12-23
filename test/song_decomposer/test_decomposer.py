from pathlib import Path
import json
from zipfile import ZipFile

import mido
import numpy as np
import pytest
import soundfile as sf

from song_decomposer.audio import Audio, HpssSeparator, checked_stems, read_audio
from song_decomposer.catalog import load_catalog
from song_decomposer.export import MidiClock, write_package
from song_decomposer.pipeline import annotate, extract
from song_decomposer.rhythm import beat_evidence, make_rhythm, rank_taals


def _track(segments, step=.01):
    hz = [freq for duration, freq in segments for _ in range(round(duration / step))]
    return {"hz": hz, "step_seconds": step,
            "confidence": [float(value is not None) for value in hz]}


def _evidence():
    return {
        "version": 1, "frames": 44100 * 8, "sample_rate": 44100, "channels": 1,
        "duration_s": 8., "pitch_tracker": "fixture", "stem_separator": "fixture",
        "pitch": _track([(1., None), (.45, 220), (.3, 220 * 2**(2 / 12)),
                         (.3, 220 * 2**(4 / 12)), (.4, 440), (5.55, None)]),
        "accompaniment_pitch": None,
        "drone_peaks": [[220, 1], [330, .6]],
        "voice_only": True, "beat_evidence": {"beats": [], "onsets": []},
    }


def test_sa_override_relabels_same_note_times_and_pickup():
    evidence = _evidence()
    original = annotate(evidence, sa_hz=220, bpm=120, taal_id="Teentaal", sam=4.5)
    updated = annotate(evidence, sa_hz=220 * 2**(2 / 12), bpm=120, taal_id="Teentaal", sam=4.5)
    assert original["tonic"]["western_pitch"] == "A3"
    assert [n["swar"] for n in original["swaras"]] == ["S", "R", "G", "S'"]
    assert [n["swar"] for n in updated["swaras"]] == [".n", "S", "R", "n"]
    assert [n["start_s"] for n in original["swaras"]] == [n["start_s"] for n in updated["swaras"]]
    assert original["swaras"][0]["matra"] == 10
    assert original["swaras"][0]["cycle"] == -1
    assert original["rhythm"]["grid"][1]["markers"] == ["0"]
    assert original["rhythm"]["sam_s"] == 4.5
    assert original["rhythm"]["grid"][9]["markers"] == ["X"]


def test_guesses_do_not_invent_meter_when_evidence_is_flat():
    catalog = load_catalog()
    assert len(catalog["ragas"]) == 5
    evidence = {"beats": [[i / 2, 1., .5] for i in range(64)], "onsets": []}
    report = make_rhythm(evidence, catalog, 32.)
    assert report["bpm"] == 120
    assert report["candidates"] == []
    assert report["taal"] is None
    assert report["grid"][1]["matra"] is None


def test_cycle_candidates_use_repeated_accent_and_keep_rupak_sam_khali():
    catalog = load_catalog()
    pattern = [9, 1, 1, 6, 1, 6, 1]
    beats = [[i * .5, pattern[i % 7], .05 if i % 7 == 0 else .6] for i in range(42)]
    assert rank_taals(beats, catalog["taals"])[0]["id"] == "RUPAK_7"
    rhythm = make_rhythm({"beats": beats, "onsets": []}, catalog, 21., taal_id="Rupak", sam=0.)
    assert rhythm["grid"][0]["markers"] == ["X", "0"]
    assert rhythm["grid"][3]["matra"] == 4
    assert rhythm["grid"][3]["markers"] == ["1"]


def test_click_track_detects_time_grid_after_silent_pickup():
    rate = 44100
    clicks = np.zeros((rate * 12, 1), dtype=np.float32)
    envelope = np.exp(-np.arange(1100) / 110)
    for start in np.arange(2, 11, .5):
        index = round(start * rate)
        clicks[index:index + len(envelope), 0] = envelope
    evidence = beat_evidence(Audio(clicks), clicks)
    rhythm = make_rhythm(evidence, load_catalog(), 12.)
    assert rhythm["bpm"] == pytest.approx(120, abs=3)
    assert rhythm["grid"][0]["time_s"] >= 1.9
    assert rhythm["taal"] is None


def test_glide_remains_in_evidence_and_is_flagged_in_detailed_notation():
    evidence = _evidence()
    f0 = [220.] * 50 + (220 * 2 ** (np.linspace(0, 2, 20) / 12)).tolist() + [247.] * 50
    evidence["pitch"] = {"hz": f0, "step_seconds": .01, "confidence": [1.] * len(f0)}
    report = annotate(evidence, sa_hz=220)
    assert [note["swar"] for note in report["swaras"]] == ["S", "R"]
    assert any(item["candidate"] == "meend" for item in report["ornaments"])
    assert len(evidence["pitch"]["hz"]) == 120


def test_export_has_exact_stem_lengths_and_time_locked_midi(tmp_path):
    evidence = _evidence()
    report = annotate(evidence, sa_hz=220, bpm=120, taal_id="Teentaal", sam=4.5)
    output = tmp_path / "score.zip"
    wave = np.zeros((evidence["frames"], 1), dtype=np.float32)
    wave[44100] = .5
    write_package(output, report, evidence, stems={"vocal_emphasis": wave, "percussive": wave}, drone=True)
    with ZipFile(output) as archive:
        assert archive.testzip() is None
        assert "notation.md" in archive.namelist()
        for name in ("vocal_emphasis", "percussive"):
            with archive.open(f"stems/{name}.wav") as wav:
                data, rate = sf.read(wav)
                assert rate == 44100 and len(data) == evidence["frames"]
                assert np.argmax(data) == 44100
        with archive.open("arrangement.mid") as file:
            midi = mido.MidiFile(file=file)
            assert [track.name for track in midi.tracks] == [
                "Tempo and markers", "Vocal melody estimate", "Sa drone (synthetic)"]
            assert any(message.type == "marker" and message.text == "Sam" for message in midi.tracks[0])
            assert next(m for m in midi.tracks[0] if m.type == "time_signature").numerator == 16
            time_s = 0
            for message in midi:
                time_s += message.time
                if message.type == "note_on" and message.channel == 0:
                    assert time_s == pytest.approx(1.0, abs=.001)
                    break
            else:
                pytest.fail("No melody note")
    revised = tmp_path / "revised.zip"
    write_package(revised, annotate(evidence, sa_hz=247), evidence, original=output)
    with ZipFile(output) as old, ZipFile(revised) as new:
        assert old.read("stems/vocal_emphasis.wav") == new.read("stems/vocal_emphasis.wav")
        assert old.read("evidence.json") == new.read("evidence.json")
        assert json.loads(new.read("analysis.json"))["tonic"]["hz"] == 247


def test_midi_clock_tracks_variable_beats_after_pickup():
    rhythm = {"bpm": 120, "grid": [{"time_s": t} for t in [.31, .89, 1.34, 1.98]]}
    clock = MidiClock(rhythm)
    ticks = [clock.tick_at(beat["time_s"]) for beat in rhythm["grid"]]
    assert np.diff(ticks).tolist() == [960, 960, 960]
    assert len(set(clock.tempos)) >= 3
    for source in (.15, .31, .50, .89, 1.7, 2.3):
        tick = clock.tick_at(source)
        elapsed = 0.0
        for i, tempo in enumerate(clock.tempos):
            right = min(tick, clock.ticks[i + 1]) if i + 1 < len(clock.ticks) else tick
            elapsed += max(0, right - clock.ticks[i]) * tempo / (960 * 1e6)
        assert elapsed == pytest.approx(source, abs=.0005)


def test_real_pitch_tracking_and_hpss_mix_alignment(tmp_path):
    rate = 22050
    time = np.arange(2 * rate) / rate
    wave = .2 * np.sin(2 * np.pi * 220 * time)
    wave[time < .22] = 0
    source = tmp_path / "tone.flac"
    sf.write(source, wave, rate)
    audio = read_audio(source)
    stems, evidence = extract(audio, voice_only=True)
    assert len(audio.samples) == 88200
    assert np.allclose(stems["harmonic"] + stems["percussive"], audio.samples, atol=1e-6)
    assert np.allclose(stems["vocal_emphasis"] + stems["accompaniment"], stems["harmonic"], atol=1e-6)
    report = annotate(evidence)
    assert report["tonic"]["hz"] == pytest.approx(220, abs=2)
    assert report["swaras"][0]["swar"] == "S"
    assert report["swaras"][0]["start_s"] == pytest.approx(.22, abs=.08)
    assert report["rhythm"]["grid"] == []


def test_silence_and_incompatible_stems_are_handled():
    audio = Audio(np.zeros((22050, 1), dtype=np.float32))
    _, evidence = extract(audio, voice_only=True)
    report = annotate(evidence)
    assert report["tonic"] is None and not report["swaras"]

    class Misaligned(HpssSeparator):
        def separate(self, audio):
            return {key: audio.samples[1:] for key in (
                self.melody_stem, self.percussion_stem, self.accompaniment_stem)}

    with pytest.raises(ValueError, match="not sample-aligned"):
        checked_stems(Misaligned(), audio)
