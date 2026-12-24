# Song Decomposer

## Web version

Select the **Song Decomposer** tab next to **Ear Practice** in the Exercise Library. The browser decodes the
selected audio file and tracks pitch in a worker. Recordings are not uploaded.
Choose how much of the opening to analyze (up to six minutes, with a 40 MiB
file limit). Results include time-stamped swaras and editable Sa. Set a taal,
BPM and Sam to annotate matras; the browser does not guess the rhythm. Click a
note's timestamp to check it against the original recording, or download the
draft as Markdown.

The browser version is geared toward a single prominent melodic line. It
does not separate instruments, classify sections, or accept YouTube links.
For those workflows, use the Python version below.

## Python version

The local Python engine prepares a draft transcription and GarageBand import
package from a local WAV, FLAC, MP3 or M4A recording, or a single YouTube video.
It currently runs as a CLI,
independent of the web app and Flutter.

## Run locally

Use Python 3.11 or later and install the baseline requirements in an isolated
environment. M4A support uses `afconvert` on macOS or an installed `ffmpeg`
when libsndfile cannot decode the input. Local files are processed offline
without model downloads.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r song_decomposer/requirements.txt
.venv/bin/python -m song_decomposer analyze recording.m4a --voice-only -o recording.zip
```

Leave off `--voice-only` for a mix. Use `--duration 20` to try the first
20 seconds. For annotated practice material or known reference points, pass
`--sa-hz 277.18 --taal Teentaal --bpm 90 --sam 5.25`. Sam is an absolute
recording timestamp and can fall after the first sung note. Matras before it
belong to the preceding cycle.

```sh
.venv/bin/python -m song_decomposer revise recording.zip --sa-hz 277.18 \
  --taal Teentaal --bpm 90 --sam 5.25 -o corrected.zip
```

`revise` reuses the aligned audio layers, sampled pitch contour and beat
evidence. It regenerates the notation and MIDI without decoding, separating or
tracking the audio again. It retains overrides that were not changed.

## YouTube input

Install the optional [yt-dlp](https://github.com/yt-dlp/yt-dlp) integration
and have [Node.js or Deno](https://github.com/yt-dlp/yt-dlp/wiki/EJS)
available on your PATH. Install FFmpeg for formats the local decoder
does not support.

```sh
.venv/bin/python -m pip install -U -r song_decomposer/requirements-youtube.txt
.venv/bin/python -m song_decomposer analyze 'https://youtu.be/I4FTKvoVWl8' -o sakhi-mori.zip
.venv/bin/python -m song_decomposer fetch-youtube 'https://youtu.be/I4FTKvoVWl8' -o sakhi-mori.wav
```

Use recordings you are authorized to download and analyze. Each command takes
one video, not a playlist or live broadcast. The engine prefers an available
audio-only track and decodes it locally; the download is discarded after
decoding. The analysis ZIP retains the canonical source URL, video ID, and
available title and channel. `--duration` limits analysis but not the download.
If YouTube does not provide a downloadable rendition to the client, use a
local audio copy. The downloader does not use account credentials.

## Package

| File | Contents |
| --- | --- |
| `stems/*.wav` | Sample-aligned 44.1 kHz, 24-bit audio layers |
| `arrangement.mid` | Estimated melody, accompaniment when detected, tempo map, cycle length and section/Sam markers |
| `notation.md` | Singable swaras with recording times and matra annotations where known |
| `analysis.json` | Sa candidates, taal candidates, beat grid, sections, detailed notes and ornament candidates |
| `evidence.json` | Original pitch contour and confidence, beat evidence and data for revision |
| `IMPORT.txt` | GarageBand import steps and alignment checks |

`--pitch-bends` adds an optional two-semitone MIDI bend range. Larger
excursions remain in the stored pitch contour. `--drone-midi` adds a synthetic
Sa track. The archive intentionally does not contain a native `.band` file.
See [Apple's WAV and MIDI import guide](https://support.apple.com/guide/garageband-iphone/chsab9d208e/ios)
for GarageBand on iPhone.

## Interpretation

- The baseline exposes harmonic, percussive, vocal-emphasis and residual
  accompaniment layers. It cannot reliably separate individual instruments or
  isolate the lead vocal in a dense mix. For non-overlapping layers, use
  harmonic + percussive, or vocal-emphasis + accompaniment + percussive.
- pYIN is a monophonic estimator. Swaras use a 12-semitone reference relative
  to Sa; actual microtonal pitch is kept separately. A relative candidate score
  is a ranking, not a calibrated probability.
- Beat and cycle recognition are separate: the engine can report BPM without
  assigning a taal or Sam. Laya thresholds are baseline heuristics, not a
  universal classification. Section and ornament labels require listening
  review, and the engine can leave sections unclassified.
- Raga suggestions compare pitch coverage and directional transitions against
  the existing exercise catalog. They do not distinguish all ragas that share
  notes, and they are never treated as confirmed identities.

## Integration and tests

`StemSeparator` and `PitchTracker` are injectable interfaces. The baseline
does not require or bundle a neural separator, CREPE runtime, or model weights.

```sh
.venv/bin/python -m pip install pytest
.venv/bin/python -m pytest test/song_decomposer
```
