#!/usr/bin/env python3
"""
Gom toàn bộ bài học trong lessons/*.json thành lessons_data.js
để mở web được trên cả http://127.0.0.1:8765 lẫn file:// (không cần API key).

Chạy lại mỗi khi thêm/sửa bài:
  python3 build_lessons.py
"""
import json
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
LESSONS_DIR = BASE / "lessons"
OUT_FILE = BASE / "lessons_data.js"

REQUIRED_FIELDS = ("id", "title", "start", "end", "lines", "chunks")
STRIP_FIELDS = ("pimsleurDrills", "roleplayQuestions", "step5Prompts")


def validate_lesson(data: dict, path: Path) -> None:
    missing = [k for k in REQUIRED_FIELDS if k not in data]
    if missing:
        raise ValueError(f"{path.name}: thiếu trường bắt buộc {missing}")
    if not data.get("videoId") and not data.get("audioSrc"):
        raise ValueError(f"{path.name}: phải có 'videoId' (YouTube) hoặc 'audioSrc' (file audio)")
    if not isinstance(data["lines"], list) or not data["lines"]:
        raise ValueError(f"{path.name}: 'lines' phải là mảng không rỗng")
    if not isinstance(data["chunks"], list) or not data["chunks"]:
        raise ValueError(f"{path.name}: 'chunks' phải là mảng không rỗng")
    if data["end"] <= data["start"]:
        raise ValueError(f"{path.name}: 'end' ({data['end']}) phải lớn hơn 'start' ({data['start']})")
    if data.get("vocab") is None:
        data["vocab"] = []
    if data.get("phrases") is None:
        data["phrases"] = []
    if data.get("troubleSpots") is None:
        data["troubleSpots"] = []
    for k in STRIP_FIELDS:
        data.pop(k, None)


def main() -> int:
    if not LESSONS_DIR.is_dir():
        print(f"Không tìm thấy thư mục {LESSONS_DIR}", file=sys.stderr)
        return 1

    lessons = []
    seen_ids = set()
    for path in sorted(LESSONS_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        validate_lesson(data, path)
        lid = data["id"]
        if lid in seen_ids:
            raise ValueError(f"Trùng id bài học '{lid}' ở {path.name}")
        seen_ids.add(lid)
        lessons.append((data.get("order", 9999), path.name, data))

    lessons.sort(key=lambda item: (item[0], item[1]))
    payload = [item[2] for item in lessons]

    OUT_FILE.write_text(
        "// Tự động sinh bởi build_lessons.py — đừng sửa tay file này.\n"
        "window.VIDEO_LESSONS = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUT_FILE.name}: {len(payload)} lessons")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
