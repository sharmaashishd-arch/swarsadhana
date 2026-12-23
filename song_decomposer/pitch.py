from dataclasses import dataclass
from typing import Protocol

import librosa
import numpy as np
from scipy import ndimage, signal

from .audio import ANALYSIS_RATE, mono, resample


@dataclass(frozen=True)
class PitchTrack:
    step: float
    hz: np.ndarray
    confidence: np.ndarray

    def to_data(self):
        return {
            "step_seconds": self.step,
            "hz": [round(float(hz), 4) if np.isfinite(hz) and hz > 0 else None for hz in self.hz],
            "confidence": self.confidence.round(4).tolist(),
        }

    @classmethod
    def from_data(cls, data):
        return cls(data["step_seconds"], np.asarray(data["hz"], dtype=float),
                   np.asarray(data["confidence"], dtype=float))


class PitchTracker(Protocol):
    name: str

    def track(self, samples: np.ndarray, sample_rate: int) -> PitchTrack: ...


class PyinTracker:
    name = "librosa-pyin"

    def track(self, samples, sample_rate):
        audio = resample(mono(samples), sample_rate, ANALYSIS_RATE)
        sample_rate = ANALYSIS_RATE
        hop, frame = 220, 2048
        n_frames = (len(audio) + hop - 1) // hop
        hz = np.full(n_frames, np.nan)
        confidence = np.zeros(n_frames)
        if np.max(np.abs(audio)) < 1e-5:
            return PitchTrack(hop / sample_rate, hz, confidence)
        block, context = 1600, 12
        for start in range(0, n_frames, block):
            end = min(n_frames, start + block)
            first, last = max(0, start - context), min(n_frames, end + context)
            chunk = audio[first * hop:last * hop]
            f0, voiced, prob = librosa.pyin(
                chunk, sr=sample_rate, fmin=65, fmax=1200, frame_length=frame,
                hop_length=hop, center=True, resolution=.1,
            )
            amplitude = librosa.feature.rms(y=chunk, frame_length=frame, hop_length=hop)[0]
            good = voiced & (amplitude >= max(1e-4, np.max(amplitude) * .025))
            selected = slice(start - first, end - first)
            hz[start:end] = np.where(good, f0, np.nan)[selected]
            confidence[start:end] = np.where(good, prob, 0)[selected]
        return PitchTrack(hop / sample_rate, hz, confidence)


def _midi(hz):
    return 69 + 12 * np.log2(hz / 440)


def _kde(midi, weights, sigma=16):
    bins = np.rint(midi * 100).astype(int) % 1200
    density = np.bincount(bins, weights=weights, minlength=1200)
    return ndimage.gaussian_filter1d(density, sigma, mode="wrap")


def drone_evidence(samples, rate):
    audio = resample(mono(samples), rate, 4000)
    size = 4096
    if len(audio) < size:
        return []
    _, _, spectrum = signal.stft(audio, 4000, nperseg=size,
                                 noverlap=size // 2, boundary=None, padded=False)
    power = np.median(np.abs(spectrum), axis=1)
    peaks = signal.find_peaks(power)[0]
    peaks = peaks[(peaks * 4000 / size >= 55) & (peaks * 4000 / size <= 420)]
    best = sorted(peaks, key=lambda k: power[k], reverse=True)[:8]
    return [[float(k * 4000 / size), float(power[k])] for k in best if power[k] > 1e-5]


def describe_tonic(hz, western):
    midi = float(_midi(hz))
    nearest = round(midi)
    return {
        "hz": round(float(hz), 4),
        "western_pitch": f"{western[nearest % 12]}{nearest // 12 - 1}",
        "cents": round((midi - nearest) * 100, 1),
        "octave": nearest // 12 - 1,
    }


def tonic_candidates(track, drones, western):
    voiced = np.isfinite(track.hz) & (track.hz > 0)
    if not np.any(voiced):
        return []
    midi = _midi(track.hz[voiced])
    weights = np.maximum(track.confidence[voiced], .05)
    density = _kde(midi, weights)
    combined = density / density.max()
    # Weight the trailing frames of voiced phrases separated by >= 100 ms.
    indices = np.flatnonzero(voiced)
    cuts = np.flatnonzero(np.diff(indices) * track.step >= .10) + 1
    tails = [group[-max(1, round(.15 / track.step)):] for group in np.split(indices, cuts)
             if len(group) * track.step >= .25]
    if tails:
        tail_midi = _midi(track.hz[np.concatenate(tails)])
        rest = _kde(tail_midi, np.ones_like(tail_midi))
        combined += .35 * rest / rest.max()
    # A sustained Pa supports the tonic a fifth below it.
    combined += .22 * np.roll(combined, -700)
    if drones:
        peaks = np.asarray(drones)
        drone = _kde(_midi(peaks[:, 0]), peaks[:, 1], sigma=22)
        combined += .55 * (drone + .45 * np.roll(drone, -700)) / drone.max()
    middle = float(np.median(midi))
    remaining = combined.copy()
    best = float(combined.max())
    candidates = []
    for _ in range(3):
        index = int(np.argmax(remaining))
        if remaining[index] < .15 * best:
            break
        pitch_class = index / 100
        key = pitch_class + 12 * round((middle - pitch_class) / 12)
        hz = 440 * 2 ** ((key - 69) / 12)
        candidates.append({**describe_tonic(hz, western),
                           "relative_score": round(float(remaining[index] / best), 3)})
        remaining[(index + np.arange(-65, 66)) % 1200] = 0
    return candidates


def _runs(states):
    cuts = np.r_[0, np.flatnonzero(states[1:] != states[:-1]) + 1, len(states)]
    return [(int(left), int(right), int(states[left]))
            for left, right in zip(cuts[:-1], cuts[1:]) if right > left]


def transcribe(track, tonic, swars, duration):
    voiced = np.isfinite(track.hz) & (track.hz > 0)
    if not np.any(voiced):
        return [], []
    cents = np.full(len(track.hz), np.nan)
    cents[voiced] = 1200 * np.log2(track.hz[voiced] / tonic)
    missing = -1000
    states = np.full(len(cents), missing, dtype=int)
    states[voiced] = np.rint(cents[voiced] / 100).astype(int)
    ornaments = []
    clean = states.copy()

    def span(start, end):
        return {"start_s": round(start * track.step, 5),
                "end_s": round(min(duration, end * track.step), 5)}

    runs = _runs(states)
    for i, (start, end, key) in enumerate(runs):
        if key == missing or i == 0 or i == len(runs) - 1:
            continue
        left, right = runs[i - 1][2], runs[i + 1][2]
        if (end - start) * track.step <= .075 and left == right != missing:
            ornaments.append({**span(start, end), "candidate": "kan-swara",
                              "from_step": key, "to_step": right})
            clean[start:end] = right
    indices = np.flatnonzero(voiced)
    for group in np.split(indices, np.flatnonzero(np.diff(indices) > 1) + 1):
        if len(group) < 8:
            continue
        smoothed = ndimage.median_filter(cents[group], size=5, mode="nearest")
        slopes = np.diff(smoothed)
        for start, end, direction in _runs(np.where(abs(slopes) >= 4, np.sign(slopes), 0)):
            change = smoothed[end] - smoothed[start]
            if direction and (end - start) * track.step >= .07 and abs(change) >= 95:
                left, right = int(group[start]), int(group[end])
                ornaments.append({**span(left, right + 1), "candidate": "meend",
                                  "cents_change": round(float(change), 1)})
                if right - left > 2:
                    midpoint = (left + right) // 2
                    clean[left:midpoint] = states[left]
                    clean[midpoint:right] = states[right]
    notes = []
    for start, end, key in _runs(clean):
        if key == missing or (end - start) * track.step < .045 or start * track.step >= duration:
            continue
        swar = swars[key % 12]
        octave = key // 12
        token = "." * -octave + swar + "'" * max(0, octave)
        contour = cents[start:end] - 100 * key
        note = {**span(start, end), "swar": swar, "token": token, "step": key,
                "octave_shift": octave, "cents": round(float(np.median(contour)), 1),
                "confidence": round(float(np.mean(track.confidence[start:end])), 3)}
        notes.append(note)
        if note["end_s"] - note["start_s"] >= .45 and np.ptp(contour) >= 28:
            high = signal.find_peaks(contour, distance=max(1, round(.13 / track.step)), prominence=18)[0]
            low = signal.find_peaks(-contour, distance=max(1, round(.13 / track.step)), prominence=18)[0]
            if len(high) >= 2 and len(low) >= 2:
                ornaments.append({**span(start, end), "candidate": "andolan"})
    for i in range(len(notes) - 2):
        run = notes[i:i + 3]
        if (all(0 < n["end_s"] - n["start_s"] <= .17 for n in run)
                and all(b["start_s"] - a["end_s"] <= .04 for a, b in zip(run, run[1:]))
                and (run[1]["step"] - run[0]["step"]) * (run[2]["step"] - run[1]["step"]) < 0):
            ornaments.append({"start_s": run[0]["start_s"], "end_s": run[-1]["end_s"],
                              "candidate": "murki/khatka"})
    return notes, sorted(ornaments, key=lambda item: item["start_s"])
