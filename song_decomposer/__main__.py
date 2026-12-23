import argparse
import json
from pathlib import Path
import sys
from zipfile import BadZipFile, ZipFile

from .audio import read_audio, write_wav
from .export import write_package
from .pipeline import annotate, extract
from .sources import open_recording


def cli():
    parser = argparse.ArgumentParser(description="Analyze a Hindustani recording.")
    sub = parser.add_subparsers(dest="command", required=True)
    analyze = sub.add_parser("analyze", help="Extract audio evidence and write a GarageBand ZIP")
    analyze.add_argument("input", help="Local audio file or single YouTube video URL")
    analyze.add_argument("--voice-only", action="store_true",
                         help="Use the original mix for pitch; skip accompaniment transcription")
    analyze.add_argument("--duration", type=float, help="Analyze the first N seconds")
    fetch = sub.add_parser("fetch-youtube", help="Download an available audio track as a WAV")
    fetch.add_argument("input", metavar="URL", help="Single YouTube video URL")
    fetch.add_argument("-o", "--output", required=True, type=Path)
    for command in (analyze, fetch):
        command.add_argument("--decoder", choices=("afconvert", "ffmpeg"),
                             help="Fallback for formats libsndfile cannot decode")
    revise = sub.add_parser("revise", help="Re-export using cached pitch, beats and stems")
    revise.add_argument("input", type=Path, help="ZIP created by analyze or revise")
    for command in (analyze, revise):
        command.add_argument("-o", "--output", required=True, type=Path)
        command.add_argument("--sa-hz", type=float, help="Override Sa in Hz")
        command.add_argument("--bpm", type=float, help="Override tempo in matras per minute")
        command.add_argument("--taal", help='Override taal, e.g. "Teentaal"')
        command.add_argument("--sam", type=float, help="Override Sam in seconds from recording start")
        command.add_argument("--pitch-bends", action="store_true",
                             help="Use tracked pitch as MIDI pitch bends within +/- 2 semitones")
        command.add_argument("--drone-midi", action="store_true", help="Add a synthetic Sa MIDI track")
    args = parser.parse_args()
    suffix = ".wav" if args.command == "fetch-youtube" else ".zip"
    if args.output.suffix.lower() != suffix:
        parser.error(f"Output must be a {suffix} file.")
    if args.output.exists():
        parser.error("Choose a new output file.")
    if getattr(args, "duration", None) is not None and not .25 <= args.duration <= 14400:
        parser.error("--duration must be between 0.25 and 14400 seconds.")
    try:
        if args.command == "fetch-youtube":
            with open_recording(args.input, youtube_only=True) as (path, _):
                audio = read_audio(path, decoder=args.decoder)
            args.output.parent.mkdir(parents=True, exist_ok=True)
            write_wav(args.output, audio)
            print(args.output.resolve())
            return

        options = {}
        midi = {"bends": args.pitch_bends, "drone": args.drone_midi}
        if args.command == "analyze":
            if "://" in args.input:
                print("Fetching YouTube audio", file=sys.stderr, flush=True)
            with open_recording(args.input) as (path, source):
                audio = read_audio(path, args.duration, args.decoder)
            stems, evidence = extract(audio, voice_only=args.voice_only,
                                      progress=lambda text: print(text, file=sys.stderr, flush=True))
            if source:
                evidence["source"] = source
            package = {"stems": stems}
        else:
            with ZipFile(args.input) as previous:
                evidence = json.loads(previous.read("evidence.json"))
                report = json.loads(previous.read("analysis.json"))
                options = report["overrides"]
                for flag, value in report.get("midi_options", {}).items():
                    midi[flag] = midi[flag] or value
            package = {"original": args.input}
        options.update({key: value for key, value in (
            ("sa_hz", args.sa_hz), ("bpm", args.bpm), ("taal_id", args.taal), ("sam", args.sam)
        ) if value is not None})
        report = annotate(evidence, **options)
        if "source" in evidence:
            report["source"] = evidence["source"]
        report["midi_options"] = midi
        write_package(args.output, report, evidence, **package, **midi)
    except (OSError, ValueError, BadZipFile, KeyError, TypeError) as error:
        parser.exit(1, f"song-decomposer: {error}\n")
    for warning in report["warnings"]:
        print(f"Note: {warning}", file=sys.stderr)
    print(args.output.resolve())


if __name__ == "__main__":
    cli()
