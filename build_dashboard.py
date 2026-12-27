#!/usr/bin/env python3
"""
Gom thống kê cho trang chủ (index.html ở thư mục gốc) vào dashboard_data.js.
Nội dung 160 bản đồ động từ 20/80 được đóng gói riêng trong 20_80_notes/data.js
bởi lệnh:  python3 20_80_notes/build.py
Chạy lại khi thêm / sửa file:  python3 build_dashboard.py
"""
import json
import re
from pathlib import Path

BASE = Path(__file__).resolve().parent
NOTES = BASE / "20_80_notes"
OUT = BASE / "dashboard_data.js"

NUMBERED = re.compile(r"^\d+\s*-\s*.+\.md$")
VERB_REF = re.compile(r"^[a-z]+_verbs_reference\.md$")


def count_files(folder: Path, exts) -> int:
    if not folder.is_dir():
        return 0
    return sum(1 for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in exts)


def main():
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

    all_md = list(NOTES.glob("*.md"))
    patterns_cnt = sum(1 for p in all_md if NUMBERED.match(p.name))
    unnumbered = [p for p in all_md if not NUMBERED.match(p.name)]
    verbs_cnt = sum(1 for p in unnumbered if VERB_REF.match(p.name))
    core_cnt = len(unnumbered) - verbs_cnt

    stats["_patterns"] = patterns_cnt
    stats["_notes_total"] = len(unnumbered)
    stats["_notes_core"] = core_cnt
    stats["_notes_verbs"] = verbs_cnt

    OUT.write_text(
        "window.DASH_STATS = " + json.dumps(stats, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    print(
        f"Wrote {OUT.name}: {len(unnumbered)} docs ({core_cnt} core + {verbs_cnt} verbs), "
        f"{patterns_cnt} patterns, folders={sorted(folders)}"
    )


if __name__ == "__main__":
    main()
