import json
from pathlib import Path
import sys
from types import ModuleType
from zipfile import ZipFile

import numpy as np
import pytest
import soundfile as sf

from song_decomposer.__main__ import cli
from song_decomposer import sources


VIDEO_ID = "I4FTKvoVWl8"
URL = f"https://youtu.be/{VIDEO_ID}?si=tracking&list=playlist"
CANONICAL = f"https://www.youtube.com/watch?v={VIDEO_ID}"


@pytest.mark.parametrize("url", [
    URL, CANONICAL, f"https://m.youtube.com/watch?v={VIDEO_ID}",
    f"https://www.youtube.com/shorts/{VIDEO_ID}",
])
def test_accepts_only_the_video_id(url):
    assert sources.youtube_video_id(url) == VIDEO_ID


@pytest.mark.parametrize("url", [
    "https://youtube.com/playlist?list=123",
    f"https://youtube.com.evil.example/watch?v={VIDEO_ID}",
    f"https://bad.example@youtube.com/watch?v={VIDEO_ID}",
    f"https://youtube.com/watch?v={VIDEO_ID}&v=another1234",
    "https://youtu.be/short",
])
def test_rejects_non_video_urls_and_host_spoofing(url):
    with pytest.raises(ValueError, match="one YouTube video"):
        sources.youtube_video_id(url)


def test_download_uses_one_video_and_cleans_up(monkeypatch):
    opts = {}
    youtube = ModuleType("yt_dlp")
    utils = ModuleType("yt_dlp.utils")
    utils.DownloadError = type("DownloadError", (Exception,), {})

    class Downloader:
        def __init__(self, options):
            opts.update(options)
            self.path = Path(options["outtmpl"].replace("%(ext)s", "m4a"))

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def extract_info(self, url, download):
            assert url == CANONICAL
            assert download and opts["noplaylist"]
            self.path.write_bytes(b"mock audio stream")
            return {"title": "Sakhi Mori", "channel": "Riyaz Daily"}

        def prepare_filename(self, info):
            return str(self.path)

    youtube.YoutubeDL = Downloader
    monkeypatch.setitem(sys.modules, "yt_dlp", youtube)
    monkeypatch.setitem(sys.modules, "yt_dlp.utils", utils)
    with sources.open_recording(URL) as (path, origin):
        assert path.read_bytes() == b"mock audio stream"
        assert origin == {"type": "youtube", "video_id": VIDEO_ID, "url": CANONICAL,
                          "title": "Sakhi Mori", "channel": "Riyaz Daily"}
    assert not path.exists()
    assert not path.parent.exists()


def test_cli_wav_and_analysis_keep_youtube_input_out_of_project(monkeypatch, tmp_path):
    rate = 22050
    wave = .1 * np.sin(2 * np.pi * 220 * np.arange(rate * 2) / rate)
    downloads = []

    def download(video_id, folder):
        assert video_id == VIDEO_ID
        path = folder / "mock.wav"
        sf.write(path, wave, rate)
        downloads.append(path)
        return path, {"type": "youtube", "url": CANONICAL, "video_id": VIDEO_ID}

    monkeypatch.setattr(sources, "_download_youtube", download)
    output = tmp_path / "recording.wav"
    monkeypatch.setattr(sys, "argv", ["song_decomposer", "fetch-youtube", URL, "-o", str(output)])
    cli()
    assert sf.info(output).samplerate == 44100

    archive = tmp_path / "analysis.zip"
    monkeypatch.setattr(sys, "argv", ["song_decomposer", "analyze", URL,
                                    "--voice-only", "--duration", "1.5", "-o", str(archive)])
    cli()
    with ZipFile(archive) as package:
        analysis = json.loads(package.read("analysis.json"))
        assert analysis["source"]["url"] == CANONICAL
        assert analysis["duration_s"] == 1.5
        assert analysis["swaras"][0]["swar"] == "S"
    revised = tmp_path / "revised.zip"
    monkeypatch.setattr(sys, "argv", ["song_decomposer", "revise", str(archive),
                                    "--sa-hz", "220", "-o", str(revised)])
    cli()
    with ZipFile(revised) as package:
        assert json.loads(package.read("analysis.json"))["source"] == analysis["source"]
    assert len(downloads) == 2 and all(not path.parent.exists() for path in downloads)
