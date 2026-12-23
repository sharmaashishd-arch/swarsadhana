import json
from pathlib import Path


HERE = Path(__file__).resolve().parent
LIBRARY = HERE.parent / "assets" / "exercises" / "hindustani_class1.json"
APP_SWARS = ("Sa", "re", "Re", "ga", "Ga", "Ma", "ma", "Pa", "dha", "Dha", "ni", "Ni")


def load_catalog(library_path=LIBRARY):
    music = json.loads((HERE / "music.json").read_text(encoding="utf-8"))
    library = json.loads(library_path.read_text(encoding="utf-8"))
    notation = dict(zip(APP_SWARS, music["swars"]))
    ragas = []
    for exercise in library["exercises"]:
        if not exercise.get("raga"):
            continue
        movements = {}
        for section in exercise.get("lesson_sections", []):
            if section["id"] in ("aaroh", "avroh"):
                movements[section["id"]] = [
                    [notation[note.strip(".")] for note in phrase if note.strip(".") in notation]
                    for phrase in section.get("phrases", [])
                ]
        if movements.get("aaroh") and movements.get("avroh"):
            ragas.append({**exercise["raga"], **movements})
    return {
        **music,
        "taals": {**library["taals"], **music["supplemental_taals"]},
        "ragas": ragas,
    }
