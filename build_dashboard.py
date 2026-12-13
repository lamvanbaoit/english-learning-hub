#!/usr/bin/env python3
"""
Gom dữ liệu cho dashboard (index.html ở thư mục gốc).
- Nhúng các tài liệu 20/80 (file .md KHÔNG đánh số trong 20_80_notes/) vào dashboard_data.js
  để mở được trực tiếp bằng file:// (không cần server).
- Đếm số lượng thực tế: số mẫu câu, số file audio/video/pdf của từng khóa.
Chạy lại khi thêm / sửa file:  python3 build_dashboard.py
"""
import json
import re
from pathlib import Path

BASE = Path(__file__).resolve().parent
NOTES = BASE / "20_80_notes"
OUT = BASE / "dashboard_data.js"

NUMBERED = re.compile(r"^\d+\s*-\s*.+\.md$")


def count_files(folder: Path, exts) -> int:
    if not folder.is_dir():
        return 0
    return sum(1 for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in exts)


def main():
    docs = []
    for p in sorted(NOTES.glob("*.md")):
        if NUMBERED.match(p.name):
            continue
        md = p.read_text(encoding="utf-8")
        first = next((l for l in md.splitlines() if l.startswith("# ")), p.stem)
        docs.append({
            "id": p.stem,
            "file": p.name,
            "title": first.lstrip("# ").strip(),
            "md": md,
        })

    folders = [d.name for d in BASE.iterdir() if d.is_dir() and not d.name.startswith(".")]
    stats = {}
    for name in folders:
        d = BASE / name
        stats[name] = {
            "audio": count_files(d, {".mp3", ".m4a", ".wav"}),
            "video": count_files(d, {".mp4", ".webm", ".mov"}),
            "pdf": count_files(d, {".pdf"}),
            "apkg": count_files(d, {".apkg"}),
            "md": count_files(d, {".md"}),
        }
    stats["_patterns"] = sum(1 for p in NOTES.glob("*.md") if NUMBERED.match(p.name))

    OUT.write_text(
        "window.DASH_DOCS = " + json.dumps(docs, ensure_ascii=False) + ";\n"
        "window.DASH_STATS = " + json.dumps(stats, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUT.name}: {len(docs)} docs, {stats['_patterns']} patterns, folders={sorted(folders)}")


if __name__ == "__main__":
    main()
