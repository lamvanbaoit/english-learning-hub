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
        "label": "Kết nối, Văn hóa & Cá nhân",
        "short": "Kết nối",
        "topics": [1, 2, 3, 10, 16, 21],
        "desc": "Chào hỏi, gia đình, sinh hoạt, sở thích, hẹn hò, văn hóa lễ hội, quà tặng và giới thiệu quê hương.",
    },
    {
        "id": "p2",
        "icon": "🛍️",
        "label": "Dịch vụ, Thường nhật & CSKH",
        "short": "Dịch vụ",
        "topics": [5, 6, 11, 12, 14, 20],
        "desc": "Ăn uống, mua sắm, thời tiết, nhà ở, ngân hàng, khiếu nại CSKH, thủ tục và sự cố công nghệ hằng ngày.",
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
        "icon": "🧠",
        "label": "Ngữ dụng Nền, Cảm xúc & Tư duy",
        "short": "Ngữ dụng",
        "topics": [19, 22, 18, 13],
        "desc": "Cứu nguy hội thoại khi bí từ, mô tả đồ vật, ranh giới lịch sự, sự cố vặt, phản biện và học tập.",
    },
    {
        "id": "p5",
        "icon": "💼",
        "label": "Công sở Toàn cầu & Sự nghiệp",
        "short": "Công sở",
        "topics": [4, 15, 23, 24],
        "desc": "Từ Junior/Mid đến Senior/Lead: Stand-up, họp online, 1-on-1, Feedback khó, Pushback, BLUF & Q&A.",
    },
]

TOPIC_ICONS = {
    1: "👋", 2: "👨‍👩‍👧‍👦", 3: "⏰", 4: "💼", 5: "🍽️", 6: "🛒",
    7: "✈️", 8: "🗺️", 9: "🩺", 10: "🎬", 11: "🌦️", 12: "🏠",
    13: "🎓", 14: "💳", 15: "📞", 16: "💬", 17: "🚨", 18: "💡",
    19: "🛟", 20: "🛠️", 21: "🎉", 22: "🎭", 23: "🚀", 24: "🎯",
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


def parse_qa_count(md: str) -> int:
    m = re.search(r"^##\s+Bộ Câu Hỏi[^\n]*\n(.*?)(?=^##\s+Tổng kết\b|\Z)", md, re.M | re.S)
    if not m:
        return 0
    return len(re.findall(r"^\d+\.\s*\*\*Q:\*\*", m.group(1), re.M))


def parse_situations(md: str):
    matches = list(SIT_RE.finditer(md))
    situations = []
    # Tìm ranh giới phần Q&A hoặc Tổng kết ở cuối file
    summary_m = re.search(r"^##\s+(?:Bộ Câu Hỏi|Tổng kết)\b", md, re.M)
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
        qa_count = parse_qa_count(md)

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
            "qaCount": qa_count,
            "md": md,
        })

    topics.sort(key=lambda x: x["num"])
    total_sits = sum(len(t["situations"]) for t in topics)
    total_drills = sum(t["drillCount"] for t in topics)
    total_qa = sum(t["qaCount"] for t in topics)

    payload = (
        "window.CURRICULUM_PILLARS = " + json.dumps(PILLARS, ensure_ascii=False) + ";\n"
        "window.CURRICULUM_INTRO = " + json.dumps(intro_md, ensure_ascii=False) + ";\n"
        "window.CURRICULUM_TOPICS = " + json.dumps(topics, ensure_ascii=False) + ";\n"
    )
    OUT.write_text(payload, encoding="utf-8")
    print(
        f"Đã biên dịch {len(topics)} chủ đề, {total_sits} tình huống, "
        f"{total_qa} câu hỏi Q&A, {total_drills} câu phản xạ -> {OUT.name}"
    )


if __name__ == "__main__":
    main()
