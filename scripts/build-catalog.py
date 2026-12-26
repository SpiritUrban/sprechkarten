#!/usr/bin/env python3
"""Зібрати catalog.json з тек NNN-тема. Запускати з будь-якого місця."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
versions = (
    ("попередня", "Попередня", "Українською, з короткими німецькими фразами"),
    ("німецька", "Німецька", "Повністю німецькою"),
)


def paragraphs(text):
    return [part.strip() for part in text.strip().split("\n\n") if part.strip()]


def heading_of(first):
    return first.split(". ", 1)[1] if ". " in first else first


sections = []
folders = sorted(
    path for path in root.iterdir()
    if path.is_dir() and len(path.name) > 4 and path.name[:3].isdigit() and path.name[3] == "-"
)
for folder in folders:
    meta_path = folder / "section.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    section = {
        "id": folder.name,
        "number": folder.name[:3],
        "title": meta.get("title") or folder.name[4:].replace("-", " "),
        "source": None,
        "versions": [],
    }
    quelle = folder / "quelle"
    if quelle.is_dir():
        pdfs = sorted(quelle.glob("*.pdf"))
        if pdfs:
            section["source"] = pdfs[0].relative_to(root).as_posix()
    for version_id, label, note in versions:
        version_dir = folder / version_id
        if not version_dir.is_dir():
            continue
        tracks = []
        for text_path in sorted(version_dir.glob("*.txt")):
            audio_path = text_path.with_suffix(".mp3")
            parts = paragraphs(text_path.read_text(encoding="utf-8"))
            first = parts[0] if parts else text_path.stem
            tracks.append({
                "id": text_path.stem,
                "heading": heading_of(first),
                "paragraphs": parts,
                "audio": audio_path.relative_to(root).as_posix() if audio_path.exists() else None,
            })
            if not audio_path.exists():
                print(f"немає аудіо: {audio_path.relative_to(root)}")
        if tracks:
            section["versions"].append({
                "id": version_id,
                "label": label,
                "note": note,
                "tracks": tracks,
            })
    if section["versions"]:
        sections.append(section)

out = root / "catalog.json"
out.write_text(json.dumps({"sections": sections}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
count = sum(len(version["tracks"]) for section in sections for version in section["versions"])
print(f"{out.relative_to(root)}: {len(sections)} розділів, {count} доріжок")
