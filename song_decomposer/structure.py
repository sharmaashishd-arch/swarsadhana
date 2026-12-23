from collections import defaultdict

import librosa
import numpy as np
from scipy import ndimage, signal

from .audio import mono, resample


def spectral_boundaries(audio):
    rate, hop = 8000, 512
    data = resample(mono(audio.samples), audio.sample_rate, rate)
    if len(data) < 2 * rate or np.std(data) < 1e-4:
        return []
    mel = librosa.feature.melspectrogram(y=data, sr=rate, n_fft=1024,
                                         hop_length=hop, n_mels=32, fmax=3800)
    profile = ndimage.gaussian_filter1d(librosa.power_to_db(mel, ref=np.max), 3, axis=1)
    novelty = np.linalg.norm(profile[:, 8:] - profile[:, :-8], axis=0)
    threshold = max(8., np.percentile(novelty, 75))
    peaks = signal.find_peaks(novelty, distance=round(rate / hop),
                              height=threshold, prominence=threshold * .35)[0]
    return ((peaks + 4) * hop / rate).round(5).tolist()


def _motif_starts(notes):
    motifs = defaultdict(list)
    for i in range(len(notes) - 5):
        phrase = notes[i:i + 6]
        if any(b["start_s"] - a["end_s"] > .65 for a, b in zip(phrase, phrase[1:])):
            continue
        motifs[tuple(note["step"] for note in phrase)].append(phrase[0]["start_s"])
    return sorted(t for starts in motifs.values()
                  if starts[-1] - starts[0] >= 6 for t in starts)


def segment(duration, notes, pitch, evidence, rhythm, novelty=()):
    grid = rhythm["grid"]
    beats = np.array([beat["time_s"] for beat in grid])
    onsets = np.asarray(evidence["onsets"])
    phrases = _motif_starts(notes)
    voiced = np.isfinite(pitch.hz) & (pitch.hz > 0)
    pace = 60 / rhythm["bpm"] if rhythm["bpm"] else .6
    width = min(5, max(2.4, pace * 4))
    regions = []
    starts = np.array([note["start_s"] for note in notes])
    first_metric = float(beats[0]) if len(beats) else duration
    if first_metric < width / 2:
        first_metric = 0
    cuts = [0., duration, first_metric]
    for cut in np.arange(width, duration, width):
        nearby = [peak for peak in novelty if abs(peak - cut) <= .35 * width]
        proposed = min(nearby, key=lambda peak: abs(peak - cut)) if nearby else float(cut)
        if min(abs(other - proposed) for other in cuts) >= .24 * width:
            cuts.append(proposed)
    cuts = sorted(set(cuts))
    for start, end in zip(cuts, cuts[1:]):
        window = end - start
        if window <= 0:
            continue
        a, b = round(start / pitch.step), round(end / pitch.step)
        density = float(np.mean(voiced[a:b])) if b > a and a < len(voiced) else 0
        selected = notes[np.searchsorted(starts, start):np.searchsorted(starts, end)]
        attacks = np.searchsorted(onsets, end) - np.searchsorted(onsets, start)
        metered = bool(len(beats) and beats[0] - pace * .5 <= (start + end) / 2 <= beats[-1] + pace * .7)
        repeats = sum(start <= point < end for point in phrases)
        upper = np.mean([note["step"] >= 10 for note in selected]) if selected else 0
        if density >= .45 and start < first_metric and not metered and attacks / window < 2:
            label = "Alaap / Vistaar"
        elif density < .12 and attacks / window >= 1.2 and metered:
            label = "Instrumental interlude candidate"
        elif density >= .40 and len(selected) / window >= max(4.5, 2.2 / pace):
            label = "Taan / Sargam candidate"
        elif repeats >= 2 and density >= .35:
            label = "Sthayi / Mukhda candidate"
        elif upper >= .50 and density >= .50 and any(r["label"].startswith("Sthayi") for r in regions):
            label = "Antara candidate"
        else:
            label = "Unclassified"
        if regions and regions[-1]["label"] == label and regions[-1]["metered"] == metered:
            regions[-1]["end_s"] = round(end, 5)
        else:
            regions.append({"start_s": round(start, 5), "end_s": round(end, 5),
                            "label": label, "metered": metered, "source": "heuristic"})
    return regions


def raga_suggestions(notes, catalog):
    if len(notes) < 8 or len({note["swar"] for note in notes}) < 4:
        return {"thaats": [], "ragas": []}
    spans = defaultdict(float)
    for note in notes:
        spans[note["swar"]] += note["end_s"] - note["start_s"]
    total = sum(spans.values())
    if total <= 0:
        return {"thaats": [], "ragas": []}

    def coverage(allowed):
        return sum(duration for note, duration in spans.items() if note in allowed) / total

    thaats = [{"name": name, "score": round(coverage(set(swars)), 3)}
              for name, swars in catalog["thaats"].items()]
    transitions = {(a["swar"], b["swar"], 1 if b["step"] > a["step"] else -1)
                   for a, b in zip(notes, notes[1:])
                   if a["swar"] != b["swar"] and b["start_s"] - a["end_s"] < .4}
    ragas = []
    for raga in catalog["ragas"]:
        asc, desc = raga["aaroh"], raga["avroh"]
        allowed = {note for phrase in asc + desc for note in phrase}
        motion = {(a, b, direction) for phrases, direction in [(asc, 1), (desc, -1)]
                  for phrase in phrases for a, b in zip(phrase, phrase[1:])}
        score = .8 * coverage(allowed) + .2 * len(transitions & motion) / max(1, len(transitions))
        if score >= .62:
            ragas.append({"name": raga["name"], "thaat": raga["thaat"], "score": round(score, 3)})
    return {"thaats": sorted(thaats, key=lambda t: -t["score"])[:3],
            "ragas": sorted(ragas, key=lambda r: -r["score"])[:3]}
