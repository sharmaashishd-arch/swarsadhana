from bisect import bisect_right

import numpy as np

from .audio import HpssSeparator, checked_stems
from .catalog import load_catalog
from .pitch import PitchTrack, PyinTracker, describe_tonic, drone_evidence, tonic_candidates, transcribe
from .rhythm import beat_evidence, make_rhythm
from .structure import raga_suggestions, segment, spectral_boundaries


SCHEMA_VERSION = 1


def extract(audio, *, voice_only=False, separator=None, tracker=None, progress=lambda _: None):
    separator = separator or HpssSeparator()
    tracker = tracker or PyinTracker()
    progress("Separating audio")
    stems = checked_stems(separator, audio)
    progress("Tracking melody")
    pitch = tracker.track(audio.samples if voice_only else stems[separator.melody_stem],
                          audio.sample_rate)
    accompaniment = None
    if not voice_only and separator.accompaniment_stem is not None:
        residual = stems[separator.accompaniment_stem]
        if np.std(residual) > max(.001, np.std(audio.samples) * .07):
            progress("Tracking estimated accompaniment")
            accompaniment = tracker.track(residual, audio.sample_rate).to_data()
    progress("Analyzing rhythm")
    beats = beat_evidence(audio, stems[separator.percussion_stem])
    novelty = spectral_boundaries(audio)
    drones = [] if voice_only else drone_evidence(stems.get("harmonic", audio.samples),
                                                  audio.sample_rate)
    evidence = {
        "version": SCHEMA_VERSION, "duration_s": audio.duration, "frames": len(audio.samples),
        "sample_rate": audio.sample_rate, "channels": audio.samples.shape[1],
        "stem_separator": separator.name, "pitch_tracker": tracker.name,
        "voice_only": voice_only, "pitch": pitch.to_data(),
        "accompaniment_pitch": accompaniment, "drone_peaks": drones, "beat_evidence": beats,
        "structural_novelty_s": novelty,
    }
    return stems, evidence


def _aligned_notes(notes, rhythm):
    grid = rhythm["grid"]
    times = [beat["time_s"] for beat in grid]
    out = []
    for note in notes:
        timestamp = note["start_s"]
        index = bisect_right(times, timestamp + .015) - 1
        beat = grid[index] if index >= 0 else None
        previous = times[index - 1] if index > 0 else None
        following = times[index + 1] if 0 <= index < len(times) - 1 else None
        if beat and (following is not None or previous is not None or rhythm["bpm"]):
            step = (following - beat["time_s"] if following is not None
                    else beat["time_s"] - previous if previous is not None
                    else 60 / rhythm["bpm"])
            fraction = max(0, (timestamp - beat["time_s"]) / step)
            if fraction >= 1:
                beat = None
        else:
            beat = None
        out.append({"start_s": timestamp, "end_s": note["end_s"], "swar": note["token"],
                    "matra": beat["matra"] if beat else None, "beat_index": index if beat else None,
                    "cycle": beat["cycle"] if beat else None,
                    "matra_fraction": round(fraction, 3) if beat else None,
                    "markers": beat["markers"] if beat else []})
    return out


def annotate(evidence, *, sa_hz=None, bpm=None, taal_id=None, sam=None, catalog=None):
    if evidence["version"] != SCHEMA_VERSION:
        raise ValueError("Unsupported analysis version.")
    if sa_hz is not None and not 40 <= sa_hz <= 1000:
        raise ValueError("Sa must be between 40 and 1000 Hz.")
    catalog = catalog or load_catalog()
    pitch = PitchTrack.from_data(evidence["pitch"])
    duration = evidence["duration_s"]
    candidates = tonic_candidates(pitch, evidence["drone_peaks"], catalog["western"])
    tonic = {"source": "manual", **describe_tonic(sa_hz, catalog["western"])} if sa_hz else (
        {"source": "estimate", **candidates[0]} if candidates else None)
    warnings = []
    if evidence["stem_separator"] == HpssSeparator.name:
        warnings.append("HPSS layers are estimates; vocal emphasis is not an isolated vocal stem.")
    if not tonic:
        warnings.append("No reliable voiced pitch detected. Sa and swaras are unknown.")
    elif not sa_hz and len(candidates) > 1 and candidates[1]["relative_score"] >= .8:
        warnings.append("Sa estimates are close; verify the tonic before using the notation.")
    rhythm = make_rhythm(evidence["beat_evidence"], catalog, duration, bpm=bpm,
                         taal_id=taal_id, sam=sam)
    if not rhythm["taal_id"]:
        warnings.append("Taal is unconfirmed. No matra numbers are assigned.")
    if not rhythm["grid"]:
        warnings.append("No beat grid detected; note times are in seconds only.")
    if not rhythm["meter_midi"]:
        warnings.append("MIDI uses a default time signature where no taal was established.")
    notes, ornaments = transcribe(pitch, tonic["hz"], catalog["swars"], duration) if tonic else ([], [])
    accomp = []
    if tonic and evidence["accompaniment_pitch"] and not evidence["voice_only"]:
        accomp, _ = transcribe(PitchTrack.from_data(evidence["accompaniment_pitch"]),
                               tonic["hz"], catalog["swars"], duration)
    return {
        "version": SCHEMA_VERSION, "duration_s": duration, "sample_rate": evidence["sample_rate"],
        "frames": evidence["frames"], "stem_separator": evidence["stem_separator"],
        "pitch_tracker": evidence["pitch_tracker"], "tonic": tonic, "tonic_candidates": candidates,
        "rhythm": rhythm, "sections": segment(
            duration, notes, pitch, evidence["beat_evidence"], rhythm,
            evidence.get("structural_novelty_s", ())),
        "swaras": _aligned_notes(notes, rhythm), "expressive_notes": notes, "ornaments": ornaments,
        "accompaniment_notes": accomp, "suggestions": raga_suggestions(notes, catalog),
        "overrides": {"sa_hz": sa_hz, "bpm": bpm, "taal_id": taal_id, "sam": sam},
        "warnings": warnings,
    }
