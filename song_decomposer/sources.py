from contextlib import contextmanager
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit


_YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}


def youtube_video_id(value):
    url = urlsplit(value)
    host = url.netloc.lower()
    parts = url.path.strip("/").split("/")
    video_id = None
    if url.scheme in ("http", "https"):
        if host == "youtu.be" and len(parts) == 1:
            video_id = parts[0]
        elif host in _YOUTUBE_HOSTS:
            if url.path == "/watch":
                ids = parse_qs(url.query).get("v", [])
                video_id = ids[0] if len(ids) == 1 else None
            elif len(parts) == 2 and parts[0] in ("shorts", "live", "embed"):
                video_id = parts[1]
    if not video_id or not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
        raise ValueError("Use a link to one YouTube video, not a playlist or channel.")
    return video_id


def _allowed_video(info, *, incomplete):
    if info.get("live_status") in ("is_live", "is_upcoming"):
        return "Live and upcoming streams are not supported."
    if info.get("availability") in ("private", "needs_auth", "premium_only", "subscriber_only"):
        return "This video requires restricted access."
    return None


def _download_youtube(video_id, directory):
    try:
        from yt_dlp import YoutubeDL
        from yt_dlp.utils import DownloadError
    except ImportError as error:
        raise ValueError("Install song_decomposer/requirements-youtube.txt to use YouTube links.") from error
    url = f"https://www.youtube.com/watch?v={video_id}"
    options = {
        "format": ("bestaudio[ext=m4a]/bestaudio/best" if shutil.which("ffmpeg")
                   else "bestaudio[ext=m4a]/best[ext=mp4]"),
        "noplaylist": True,
        "outtmpl": str(directory / "track.%(ext)s"),
        "quiet": True,
        "noprogress": True,
        "cachedir": False,
        "socket_timeout": 15,
        "retries": 1,
        "match_filter": _allowed_video,
    }
    if shutil.which("node"):
        options["js_runtimes"] = {"node": {}}
    try:
        with YoutubeDL(options) as downloader:
            info = downloader.extract_info(url, download=True)
            path = Path(downloader.prepare_filename(info)) if info else None
    except DownloadError as error:
        raise ValueError(f"YouTube audio could not be downloaded: {error}\n"
                         "Use a downloadable rendition or supply a local audio file.") from error
    if (not path or path.resolve().parent != directory.resolve()
            or not path.is_file() or path.stat().st_size == 0):
        reason = _allowed_video(info or {}, incomplete=False)
        raise ValueError(reason or "No downloadable audio track was available for this video.")
    return path, {"type": "youtube", "video_id": video_id, "url": url,
                  "title": info.get("title"), "channel": info.get("channel")}


@contextmanager
def open_recording(value, *, youtube_only=False):
    if youtube_only or "://" in value:
        video_id = youtube_video_id(value)
        with TemporaryDirectory(prefix="swar-youtube-") as folder:
            yield _download_youtube(video_id, Path(folder))
    else:
        path = Path(value)
        if not path.is_file():
            raise ValueError(f"Input does not exist: {path}")
        yield path, None
