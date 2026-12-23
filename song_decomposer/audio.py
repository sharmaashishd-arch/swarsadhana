from dataclasses import dataclass
from math import gcd
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from typing import Protocol

import librosa
import numpy as np
from scipy import signal
import soundfile as sf


SAMPLE_RATE = 44100
ANALYSIS_RATE = 22050


@dataclass(frozen=True)
class Audio:
    samples: np.ndarray  # (sample, channel)
    sample_rate: int = SAMPLE_RATE

    @property
    def duration(self):
        return len(self.samples) / self.sample_rate


class StemSeparator(Protocol):
    name: str
    melody_stem: str
    percussion_stem: str
    accompaniment_stem: str | None

    def separate(self, audio: Audio) -> dict[str, np.ndarray]: ...


def mono(samples):
    average = samples.mean(axis=1)
    if samples.shape[1] > 1 and np.std(average) < .25 * np.std(samples):
        return samples[:, np.argmax(np.std(samples, axis=0))]
    return average


def resample(samples, source_rate, target_rate):
    if source_rate == target_rate:
        return samples
    divisor = gcd(source_rate, target_rate)
    return signal.resample_poly(samples, target_rate // divisor,
                                source_rate // divisor, axis=0)


def read_audio(path: Path, duration=None, decoder=None):
    def read(file):
        with sf.SoundFile(file) as source:
            frames = -1 if duration is None else round(duration * source.samplerate)
            return source.read(frames, dtype="float32", always_2d=True), source.samplerate

    try:
        samples, rate = read(path)
    except sf.LibsndfileError as err:
        backend = decoder or ("ffmpeg" if shutil.which("ffmpeg") else "afconvert")
        binary = shutil.which(backend)
        if not binary:
            raise ValueError("Audio could not be decoded. Install ffmpeg or use macOS afconvert for M4A.") from err
        with TemporaryDirectory(prefix="swar-audio-") as tmp:
            wav = Path(tmp) / "decoded.wav"
            if backend == "afconvert":
                args = ["-f", "WAVE", "-d", "LEI32", str(path.resolve()), str(wav)]
            elif backend == "ffmpeg":
                limit = [] if duration is None else ["-t", str(duration)]
                args = ["-nostdin", "-v", "error", "-i", str(path.resolve()),
                        "-vn", *limit, "-c:a", "pcm_f32le", str(wav)]
            else:
                raise ValueError(f"Unsupported decoder: {backend}")
            result = subprocess.run([binary, *args], capture_output=True, text=True)
            if result.returncode:
                raise ValueError(f"Audio could not be decoded with {backend}: {result.stderr.strip()}")
            samples, rate = read(wav)
    if not len(samples) or not np.isfinite(samples).all():
        raise ValueError("Input audio is empty or contains invalid samples.")
    if samples.shape[1] > 2:
        raise ValueError("Input must be mono or stereo.")
    samples = resample(samples, rate, SAMPLE_RATE)
    peak = float(np.max(np.abs(samples)))
    if peak > 1e-8:
        rms = float(np.sqrt(np.mean(np.square(samples, dtype=np.float64))))
        samples *= min(.94 / peak, 10 ** (-20 / 20) / rms, 20)
    return Audio(samples)


def write_wav(output: Path, audio: Audio):
    with TemporaryDirectory(prefix="swar-wav-", dir=output.parent) as folder:
        staged = Path(folder) / "recording.wav"
        sf.write(staged, audio.samples, audio.sample_rate, subtype="PCM_24")
        output.hardlink_to(staged)


class HpssSeparator:
    name = "hpss-baseline"
    melody_stem = "vocal_emphasis"
    percussion_stem = "percussive"
    accompaniment_stem = "accompaniment"

    def separate(self, audio):
        samples, rate = audio.samples, audio.sample_rate
        harmonic = np.empty_like(samples)
        pad, block = rate, 24 * rate
        for start in range(0, len(samples), block):
            end = min(len(samples), start + block)
            left, right = max(0, start - pad), min(len(samples), end + pad)
            chunk = samples[left:right]
            guide = librosa.stft(mono(chunk))
            mask, _ = librosa.decompose.hpss(np.abs(guide), mask=True)
            for ch in range(samples.shape[1]):
                spectrum = guide if samples.shape[1] == 1 else librosa.stft(chunk[:, ch])
                filtered = librosa.istft(spectrum * mask, length=len(chunk))
                harmonic[start:end, ch] = filtered[start-left:end-left]

        # Use zero-phase filtering so the vocal proxy does not shift onsets.
        band = signal.butter(3, [100, 4000], btype="bandpass", fs=rate, output="sos")
        center = harmonic.mean(axis=1, keepdims=True) if samples.shape[1] == 2 else harmonic
        if len(center) > 32:
            center = signal.sosfiltfilt(band, center, axis=0)
        vocal = np.broadcast_to(center, harmonic.shape).astype(samples.dtype, copy=True)
        return {
            "harmonic": harmonic,
            "percussive": samples - harmonic,
            "vocal_emphasis": vocal,
            "accompaniment": harmonic - vocal,
        }


def checked_stems(separator, audio):
    stems = separator.separate(audio)
    for key in (separator.melody_stem, separator.percussion_stem, separator.accompaniment_stem):
        if key is not None and key not in stems:
            raise ValueError(f"Separator did not return required stem: {key}")
    for key, samples in stems.items():
        if not key.isascii() or not key.replace("_", "").isalnum():
            raise ValueError(f"Invalid stem name: {key!r}")
        if samples.shape != audio.samples.shape or not np.isfinite(samples).all():
            raise ValueError(f"Stem {key} is invalid or not sample-aligned with the input.")
    return stems
