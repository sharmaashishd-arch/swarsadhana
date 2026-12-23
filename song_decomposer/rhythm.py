from itertools import accumulate

import librosa
import numpy as np
from scipy import signal

from .audio import ANALYSIS_RATE, mono, resample


def beat_evidence(audio, percussion):
    rate, hop = ANALYSIS_RATE, 256
    wave = resample(mono(percussion), audio.sample_rate, rate)
    mix = resample(mono(audio.samples), audio.sample_rate, rate)
    if (len(wave) < rate * 2 or np.std(wave) < max(.0005, np.std(mix) * .045)):
        return {"beats": [], "onsets": []}
    onset = librosa.onset.onset_strength(y=wave, sr=rate, hop_length=hop)
    _, frames = librosa.beat.beat_track(onset_envelope=onset, sr=rate, hop_length=hop)
    peaks = signal.find_peaks(onset, distance=round(.075 * rate / hop),
                              prominence=max(.025, np.percentile(onset, 95) * .12))[0]
    onsets = (peaks * hop / rate).round(5).tolist()
    if len(frames) < 5:
        return {"beats": [], "onsets": onsets}
    low = signal.sosfilt(signal.butter(2, 330, fs=rate, output="sos"), wave)
    beats = []
    for frame in frames:
        nearby = peaks[abs(peaks - frame) <= round(.065 * rate / hop)]
        if len(nearby):
            frame = nearby[np.argmax(onset[nearby])]
        at = int(frame * hop)
        left, right = max(0, at - 1100), min(len(wave), at + 1100)
        power = float(np.mean(np.square(wave[left:right])))
        bass = float(np.mean(np.square(low[left:right]))) / max(1e-7, power)
        beats.append([round(at / rate, 5), float(onset[frame]), bass])
    spacing = np.diff(np.asarray(beats)[:, 0])
    consistent = np.mean(abs(spacing / np.median(spacing) - 1) < .28)
    return {"beats": beats if consistent >= .65 else [], "onsets": onsets}


def _correlation(a, b):
    a, b = a - a.mean(), b - b.mean()
    norm = np.linalg.norm(a) * np.linalg.norm(b)
    return float(np.dot(a, b) / norm) if norm > 1e-8 else 0.0


def rank_taals(beats, taals):
    if not beats:
        return []
    _, accent, bass = np.asarray(beats).T
    if np.std(accent) < max(.05, .065 * np.mean(accent)):
        return []
    ranked = []
    for key, taal in taals.items():
        n = taal["beats"]
        if len(beats) < 2 * n:
            continue
        accent_template = np.full(n, .0)
        bass_template = np.full(n, .5)
        for boundary in accumulate([0, *taal["vibhag"][:-1]]):
            accent_template[boundary] = .4
        for matra in taal["tali_beats"]:
            accent_template[matra - 1] = .75
            bass_template[matra - 1] = .7
        for matra in taal["khali_beats"]:
            bass_template[matra - 1] = .05
        accent_template[taal["sam_beat"] - 1] = 1.0
        repeat = max(0, _correlation(accent[:-n], accent[n:]))
        best = (-1.0, 0)
        for sam_index in range(n):
            positions = (np.arange(len(beats)) - sam_index + taal["sam_beat"] - 1) % n
            score = (.6 * _correlation(accent, accent_template[positions])
                     + .15 * max(0, _correlation(bass, bass_template[positions]))
                     + .25 * repeat)
            best = max(best, (score, -sam_index))
        if best[0] >= .22:
            ranked.append({"id": key, "name": taal["name"],
                           "score": round(best[0], 3), "sam_s": beats[-best[1]][0]})
    return sorted(ranked, key=lambda c: -c["score"])[:3]


def _periodic_grid(tempo, anchor, start, end):
    period = 60 / tempo
    before = int(np.floor((anchor - start) / period + 1e-7))
    after = int(np.floor((end - anchor) / period + 1e-7))
    return [round(anchor + i * period, 7) for i in range(-before, after + 1)]


def make_rhythm(evidence, catalog, duration, *, bpm=None, taal_id=None, sam=None):
    if bpm is not None and not 20 <= bpm <= 350:
        raise ValueError("BPM must be between 20 and 350.")
    if sam is not None and not 0 <= sam < duration:
        raise ValueError("Sam timestamp must be inside the recording.")
    taals = catalog["taals"]
    if taal_id is not None:
        names = {item["name"].casefold(): key for key, item in taals.items()}
        taal_id = names.get(taal_id.casefold(), taal_id.upper())
        if taal_id not in taals:
            raise ValueError("Unknown taal. Use a name or one of: " + ", ".join(taals))
    measured = evidence["beats"]
    candidates = rank_taals(measured, taals)
    times = [b[0] for b in measured]
    confident = candidates and candidates[0]["score"] >= .47 and (
        len(candidates) == 1 or candidates[0]["score"] - candidates[1]["score"] >= .08)
    selected = taal_id or (candidates[0]["id"] if confident else None)
    match = next((item for item in candidates if item["id"] == selected), None)
    anchor = sam if sam is not None else match["sam_s"] if match else None
    if bpm is not None:
        origin = anchor if anchor is not None else times[0] if times else 0
        start = min(times[0], origin) if times else 0
        end = max(times[-1], origin) if times else duration
        end = min(duration, end + (60 / bpm) * .45) if times else duration
        times = _periodic_grid(bpm, origin, start, end)
    elif sam is not None:
        if not times:
            raise ValueError("Supply --bpm with --sam when no beat grid is detected.")
        nearest = min(times, key=lambda value: abs(value - sam))
        delta = sam - nearest
        times = [t + delta for t in times if 0 <= t + delta < duration]
    tempos = [float(60 / d) for d in np.diff(times) if d > 0]
    tempo = bpm if bpm is not None else float(np.median(tempos)) if tempos else None
    taal = taals.get(selected, {})
    if taal and anchor is None and times and bpm is not None:
        anchor = times[0]
    sam_index = min(range(len(times)), key=lambda i: abs(times[i] - anchor)) if times and anchor is not None else None
    grid = []
    for i, time in enumerate(times):
        matra = None
        markers = []
        cycle = None
        if taal and sam_index is not None:
            cycle, offset = divmod(i - sam_index + taal["sam_beat"] - 1, taal["beats"])
            matra = offset + 1
            if matra == taal["sam_beat"]:
                markers.append("X")
            elif matra in taal["tali_beats"]:
                markers.append(str(1 + taal["tali_beats"].index(matra)))
            if matra in taal["khali_beats"]:
                markers.append("0")
        elif i == sam_index:
            markers.append("X")
        grid.append({"time_s": round(time, 6), "matra": matra, "cycle": cycle,
                     "markers": markers})
    slow, fast = catalog["laya_cutoffs_bpm"]
    laya = ("Vilambit" if tempo < slow else "Madhya" if tempo < fast else "Drut") if tempo is not None else None
    return {"taal_id": selected, "taal": taal.get("name"), "vibhag": taal.get("vibhag"),
            "meter_midi": [taal["beats"], 4] if taal else None,
            "bpm": round(tempo, 3) if tempo is not None else None, "laya": laya,
            "sam_s": round(times[sam_index], 6) if sam_index is not None else None,
            "candidates": candidates, "grid": grid, "sam_source": (
                "manual" if sam is not None else "estimated" if match else "grid-start"
                if sam_index is not None else None),
            "bpm_source": "manual" if bpm is not None else "estimated" if tempos else None}
