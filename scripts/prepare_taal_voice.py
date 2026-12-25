#!/usr/bin/env python3
"""Render isolated Hindi guide syllables with eSpeak NG (build-time only)."""
import json
import subprocess
import tempfile
import wave
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
CATALOG = WEB / "assets/exercises/taal_practice.json"
OUTPUT = WEB / "assets/audio/taal-voice"


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    strokes = json.loads(CATALOG.read_text())["strokes"]
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "voice.wav"
        for name, stroke in strokes.items():
            subprocess.run(["espeak-ng", "-v", "hi", "-s", "185", "-w", str(path), stroke["hi"]], check=True)
            with wave.open(str(path), "rb") as source:
                rate = source.getframerate()
                samples = array("h", source.readframes(source.getnframes()))
            peak = max(map(abs, samples))
            active = [i for i, x in enumerate(samples) if abs(x) > peak * 0.012]
            samples = samples[max(0, active[0] - rate // 500):active[-1] + rate // 100]
            fade = min(rate // 100, len(samples) // 4)
            for i in range(len(samples)):
                envelope = min(1, (i + 1) / max(1, rate // 500), (len(samples) - i) / fade)
                samples[i] = round(samples[i] * 23000 / peak * envelope)
            with wave.open(str(OUTPUT / (name + ".wav")), "wb") as out:
                out.setparams((1, 2, rate, 0, "NONE", "not compressed"))
                out.writeframes(samples.tobytes())


if __name__ == "__main__":
    main()
