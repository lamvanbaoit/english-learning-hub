#!/usr/bin/env python3
"""
Gom toàn bộ file mẫu câu trong ../20_80_notes (dạng "N - ten_20_80.md")
thành data.js cho web xem mẫu câu.
Chạy lại khi thêm / sửa file:  python3 build.py
"""
import json
import re
from pathlib import Path

BASE = Path(__file__).resolve().parent
NOTES_DIR = BASE.parent / "20_80_notes"
OUT = BASE / "data.js"

FILE_RE = re.compile(r"^(\d+)\s*-\s*(.+)\.md$")
TITLE_RE = re.compile(r"^#\s*Mẫu Câu\s*(.+?)\s*—", re.M)
DRILL_LINE_RE = re.compile(r"^\d+\.\s*(.+?)\s*→\s*(.+)$")


def parse_drills(md: str):
    drills = []
    in_drill = False
    for line in md.splitlines():
        if line.startswith("## "):
            in_drill = "Bảng nhẩm" in line
            continue
        if in_drill:
            m = DRILL_LINE_RE.match(line.strip())
            if m:
                drills.append({"vi": m.group(1).strip(), "en": m.group(2).strip()})
    return drills


def main():
    items = []
    for f in NOTES_DIR.glob("*.md"):
        m = FILE_RE.match(f.name)
        if not m:
            continue
        num = int(m.group(1))
        md = f.read_text(encoding="utf-8")
        t = TITLE_RE.search(md)
        title = t.group(1).strip() if t else m.group(2)
        title = title.strip("`").strip()
        items.append({
            "id": num,
            "file": f.name,
            "title": title,
            "md": md,
            "drills": parse_drills(md),
        })
    items.sort(key=lambda x: x["id"])
    OUT.write_text(
        "window.PATTERNS = " + json.dumps(items, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    total_drills = sum(len(i["drills"]) for i in items)
    print(f"Đã gom {len(items)} mẫu câu ({total_drills} câu nhẩm phản xạ) -> {OUT}")


if __name__ == "__main__":
    main()
