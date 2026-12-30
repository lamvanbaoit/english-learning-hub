#!/usr/bin/env python3
"""
Biên dịch toàn bộ giáo trình giao tiếp bản xứ (README.md + topics/*.md)
thành curriculum/data.js cho web viewer.
Chạy lại khi thêm / sửa file .md:  python3 curriculum/build.py
"""
import json
import re
from pathlib import Path

BASE = Path(__file__).resolve().parent
TOPICS_DIR = BASE / "topics"
README_PATH = BASE / "README.md"
OUT = BASE / "data.js"

TOPIC_FILE_RE = re.compile(r"^(\d{2})_(.+)\.md$")
H1_RE = re.compile(r"^#\s+Chủ đề\s+\d+:\s*(.+)$", re.M)
SIT_RE = re.compile(r"^##\s+Tình huống\s+(\d+\.\d+):\s*(.+)$", re.M)
DRILL_LINE_RE = re.compile(r"^\d+\.\s*(.+?)\s*→\s*(.+)$")
META_RE = re.compile(r"^>\s*\*\*Mức độ:\*\*\s*([^·\n]+)·\s*\*\*Tần suất:\*\*\s*([^·\n]+)·\s*\*\*Tư duy bản xứ:\*\*\s*(.+)$", re.M)

PILLARS = [
    {
        "id": "p1",
        "icon": "🤝",
        "label": "Kết nối & Đời sống cá nhân",
        "short": "Kết nối",
        "topics": [1, 2, 3, 10, 16],
        "desc": "Chào hỏi, gia đình, sinh hoạt hằng ngày, sở thích và hẹn hò xã giao tự nhiên.",
    },
    {
        "id": "p2",
        "icon": "🛍️",
        "label": "Dịch vụ & Thường nhật",
        "short": "Dịch vụ",
        "topics": [5, 6, 11, 12, 14],
        "desc": "Ăn uống nhà hàng, mua sắm, thời tiết, nhà ở và tài chính ngân hàng.",
    },
    {
        "id": "p3",
        "icon": "✈️",
        "label": "Di chuyển, Du lịch & Khẩn cấp",
        "short": "Di chuyển",
        "topics": [7, 8, 9, 17],
        "desc": "Du lịch lưu trú, giao thông chỉ đường, sức khỏe y tế và xử lý tình huống khẩn cấp.",
    },
    {
        "id": "p4",
        "icon": "💼",
        "label": "Công sở, Học tập & Tư duy",
        "short": "Công sở",
        "topics": [4, 13, 15, 18],
        "desc": "Công việc văn phòng/IT, học tập, điện thoại/họp online và thảo luận phản biện.",
    },
]

TOPIC_ICONS = {
    1: "👋", 2: "👨‍👩‍👧‍👦", 3: "⏰", 4: "💼", 5: "🍽️", 6: "🛒",
    7: "✈️", 8: "🗺️", 9: "🩺", 10: "🎬", 11: "🌦️", 12: "🏠",
    13: "🎓", 14: "💳", 15: "📞", 16: "💬", 17: "🚨", 18: "💡",
}


def pillar_for(num: int) -> str:
    for p in PILLARS:
        if num in p["topics"]:
            return p["id"]
    return "p1"


def split_title(raw: str):
    """Tách 'Tên tiếng Việt (English Title)' -> (vi, en)."""
    m = re.match(r"^(.+?)\s*\(([^()]+)\)\s*$", raw.strip())
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return raw.strip(), ""


def parse_situations(md: str):
    matches = list(SIT_RE.finditer(md))
    situations = []
    # Tìm ranh giới phần Tổng kết ở cuối file
    summary_m = re.search(r"^##\s+Tổng kết\b", md, re.M)
    end_limit = summary_m.start() if summary_m else len(md)

    for idx, m in enumerate(matches):
        code = m.group(1).strip()
        title = m.group(2).strip()
        start = m.start()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else end_limit
        block = md[start:end].strip()

        drills = []
        in_drill = False
        for line in block.splitlines():
            if line.startswith("### "):
                in_drill = "Bảng nhẩm" in line
                continue
            if in_drill:
                dm = DRILL_LINE_RE.match(line.strip())
                if dm:
                    drills.append({"vi": dm.group(1).strip(), "en": dm.group(2).strip()})

        situations.append({
            "code": code,
            "id": "sit-" + code.replace(".", "-"),
            "title": title,
            "drills": drills,
        })
    return situations


def main():
    intro_md = README_PATH.read_text(encoding="utf-8") if README_PATH.is_file() else ""
    topics = []

    for f in sorted(TOPICS_DIR.glob("*.md")):
        fm = TOPIC_FILE_RE.match(f.name)
        if not fm:
            continue
        num = int(fm.group(1))
        slug = fm.group(2)
        md = f.read_text(encoding="utf-8")

        h1 = H1_RE.search(md)
        raw_title = h1.group(1).strip() if h1 else slug
        vi_title, en_title = split_title(raw_title)

        mm = META_RE.search(md)
        level = mm.group(1).strip() if mm else "A1–B2"
        freq = mm.group(2).strip() if mm else "Cao"
        mindset = mm.group(3).strip() if mm else ""

        situations = parse_situations(md)
        total_drills = sum(len(s["drills"]) for s in situations)

        topics.append({
            "id": f"topic-{num:02d}",
            "num": num,
            "slug": slug,
            "file": f"topics/{f.name}",
            "icon": TOPIC_ICONS.get(num, "📘"),
            "pillar": pillar_for(num),
            "title": vi_title,
            "enTitle": en_title,
            "level": level,
            "freq": freq,
            "mindset": mindset,
            "situations": situations,
            "drillCount": total_drills,
            "md": md,
        })

    topics.sort(key=lambda x: x["num"])
    total_sits = sum(len(t["situations"]) for t in topics)
    total_drills = sum(t["drillCount"] for t in topics)

    payload = (
        "window.CURRICULUM_PILLARS = " + json.dumps(PILLARS, ensure_ascii=False) + ";\n"
        "window.CURRICULUM_INTRO = " + json.dumps(intro_md, ensure_ascii=False) + ";\n"
        "window.CURRICULUM_TOPICS = " + json.dumps(topics, ensure_ascii=False) + ";\n"
    )
    OUT.write_text(payload, encoding="utf-8")
    print(
        f"Đã biên dịch {len(topics)} chủ đề, {total_sits} tình huống, "
        f"{total_drills} câu phản xạ -> {OUT.name}"
    )


if __name__ == "__main__":
    main()
