#!/usr/bin/env python3
"""Prepare both tabla asset sets from pinned CC0 one-shot recordings.

Offline build dependency: numpy, soundfile. No runtime dependency.
Run: python scripts/prepare_recorded_tabla.py
"""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlretrieve

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets/audio/tabla"
WEB = ROOT / "web/assets/audio/tabla"
RATE = 44100


def limit_peak(audio, peak):
    return audio * (peak / np.max(np.abs(audio)))


def prepare_stroke(path, peak):
    audio, rate = sf.read(path, always_2d=True)
    if rate != RATE:
        raise ValueError(f"Unexpected sample rate: {path}: {rate}")
    audio = audio.mean(axis=1)
    audio -= np.mean(audio)
    amplitude = np.abs(audio)
    onset = np.flatnonzero(amplitude > amplitude.max() * 0.015)[0]
    start = max(0, onset - 44)
    audio = audio[start:]
    # Preserve the decay until the recorded tail is effectively silent.
    end = np.flatnonzero(np.abs(audio) > amplitude.max() * 0.003)[-1] + 1
    audio = audio[:min(len(audio), end + 882)].copy()
    fade = min(441, len(audio) // 4)
    audio[-fade:] *= np.linspace(1, 0, fade)
    audio[:min(22, fade)] *= np.linspace(0, 1, min(22, fade))
    return limit_peak(audio, peak)


def generate(source_dir):
    config = json.loads((ASSETS / "recorded_sources.json").read_text())
    recipes = config["bols"]
    rendered = {}
    provenance = {}
    samples = []
    for bol, recipe in recipes.items():
        for i in range(2):
            key = (bol, i)
            if "sources" in recipe:
                filename = recipe["sources"][i] + ".flac"
                url = config["source_base"] + filename
                path = source_dir / filename
                if not path.exists():
                    urlretrieve(url, path)
                audio = prepare_stroke(path, recipe["peak"])
                provenance[key] = [{
                    "url": url,
                    "original_url": f"https://freesound.org/s/{recipe['ids'][i]}/",
                    "gain": 1.0,
                }]
            else:
                layers = [(rendered[(part, i)], gain) for part, gain in recipe["mix"].items()]
                audio = np.zeros(max(len(layer) for layer, _ in layers))
                for layer, gain in layers:
                    audio[:len(layer)] += layer * gain
                audio = limit_peak(audio, recipe["peak"])
                provenance[key] = [
                    {**source, "gain": gain}
                    for part, gain in recipe["mix"].items()
                    for source in provenance[(part, i)]
                ]
            rendered[key] = audio
            variant = f"v{i + 1}"
            filename = f"oneshots/{bol}/{variant}.wav"
            path = ASSETS / filename
            path.parent.mkdir(parents=True, exist_ok=True)
            sf.write(path, audio, RATE, subtype="PCM_16")
            destination = WEB / filename
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(path.read_bytes())
            samples.append({
                "filename": filename,
                "bol": bol,
                "variant": variant,
                "source_url": provenance[key][0]["url"],
                "sources": provenance[key],
                "license": config["license"],
                "attribution_required": False,
            })
            print(f"{filename}: {len(audio) / RATE:.2f}s")
    manifest = {
        "description": "Recorded tabla one-shots and layered two-hand strokes",
        "generated_by": "scripts/prepare_recorded_tabla.py",
        "format": "WAV 44100Hz 16-bit mono",
        "credit": config["credit"],
        "license_url": config["license_url"],
        "samples": samples,
    }
    (ASSETS / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        generate(Path(directory))
