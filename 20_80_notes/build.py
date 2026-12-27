#!/usr/bin/env python3
"""
Gom toàn bộ bản đồ động từ (*_verbs_reference.md) trong 20_80_notes/ theo đúng
3 Tầng học trọng tâm 20/80 (160 động từ: T1 40 · T2 90 · T3 30) thành data.js.
Chạy lại khi thêm / sửa file .md:  python3 20_80_notes/build.py
"""
import json
import re
from pathlib import Path

BASE = Path(__file__).resolve().parent
OUT = BASE / "data.js"
META_PATH = BASE / "verbs_meta.json"

VERB_FILE_RE = re.compile(r"^([a-z]+)_verbs_reference\.md$")
SEP_ROW_RE = re.compile(r"^\|\s*:?-{2,}")

TIERS = [
    {
        "id": "t1",
        "num": 1,
        "icon": "🔥",
        "label": "Tầng 1: Siêu lõi",
        "short": "T1 · Siêu lõi",
        "coverage": "~60–70% hội thoại",
        "desc": "40 động từ xương sống (be, have, do + 10 động từ vạn năng + lõi giác quan, tư duy & giao tiếp). Học kỹ tầng này trước tiên.",
    },
    {
        "id": "t2",
        "num": 2,
        "icon": "💬",
        "label": "Tầng 2: Hội thoại 20/80",
        "short": "T2 · Hội thoại",
        "coverage": "~80–85% hội thoại",
        "desc": "90 động từ đời sống, di chuyển, sinh hoạt, tương tác & phrasal verbs giao tiếp tự nhiên hằng ngày.",
    },
    {
        "id": "t3",
        "num": 3,
        "icon": "💼",
        "label": "Tầng 3: Công sở & IT",
        "short": "T3 · Công sở & IT",
        "coverage": "~90–95% công việc",
        "desc": "30 động từ xử lý công việc, cộng tác dự án & thao tác kỹ thuật/IT thực chiến.",
    },
]


def load_verb_meta(meta_path: Path):
    if not meta_path.is_file():
        raise FileNotFoundError(f"Thiếu {meta_path}")
    raw = json.loads(meta_path.read_text(encoding="utf-8"))
    return dict(raw.get("verbs", {}))


def extract_title(md: str, fallback: str) -> str:
    for line in md.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return fallback


def count_part1_rows(md: str) -> int:
    """Đếm số dòng động từ đơn trong Phần 1 (| 1 | ...)."""
    part1 = re.split(r"^##\s+Phần\s+2\b", md, maxsplit=1, flags=re.M)[0]
    m = re.search(r"^##\s+Phần\s+1\b", part1, flags=re.M)
    if not m:
        return 0
    return len(re.findall(r"^\|\s*\d+\s*\|", part1[m.start():], flags=re.M))


def count_part2_rows(md: str) -> int:
    """Đếm số dòng dữ liệu bảng trong Phần 2 (bỏ qua dòng header đứng ngay trước |---)."""
    m2 = re.search(r"^##\s+Phần\s+2\b", md, flags=re.M)
    if not m2:
        return 0
    rest = md[m2.end():]
    rest = re.split(r"^##\s+Phần\s+3\b|^##\s+Cách Học\b", rest, maxsplit=1, flags=re.M)[0]
    lines = [ln.strip() for ln in rest.splitlines()]
    rows = 0
    for i, s in enumerate(lines):
        if not s.startswith("|"):
            continue
        if SEP_ROW_RE.match(s):
            continue
        if i + 1 < len(lines) and SEP_ROW_RE.match(lines[i + 1]):
            continue  # dòng tiêu đề bảng
        rows += 1
    return rows


def main():
    verb_meta = load_verb_meta(META_PATH)

    verb_files = {}
    for p in sorted(BASE.glob("*_verbs_reference.md")):
        vm = VERB_FILE_RE.match(p.name)
        if vm:
            verb_files[vm.group(1)] = p

    file_set = set(verb_files.keys())
    meta_set = set(verb_meta.keys())
    assert file_set == meta_set, (
        f"Lệch giữa file và verbs_meta.json! "
        f"Chỉ có file: {sorted(file_set - meta_set)} | Chỉ có meta: {sorted(meta_set - file_set)}"
    )

    items = []
    for verb, p in verb_files.items():
        meta = verb_meta[verb]
        md = p.read_text(encoding="utf-8")
        tier = int(meta["tier"])
        order = int(meta["order"])
        single_cnt = count_part1_rows(md)
        phrase_cnt = count_part2_rows(md)
        items.append({
            "id": p.stem,
            "file": p.name,
            "kind": "verb",
            "tier": tier,
            "tierId": f"t{tier}",
            "tierOrder": order,
            "verb": verb,
            "forms": meta.get("forms", ""),
            "vi": meta.get("vi", ""),
            "phrasal": f"{phrase_cnt} cụm" if phrase_cnt else "",
            "singleCount": single_cnt,
            "phraseCount": phrase_cnt,
            "title": extract_title(md, p.stem),
            "shortTitle": verb,
            "md": md,
        })

    items.sort(key=lambda x: (x["tier"], x["tierOrder"], x["verb"]))
    for idx, item in enumerate(items, 1):
        item["stt"] = idx

    counts = {t["id"]: sum(1 for x in items if x["tierId"] == t["id"]) for t in TIERS}
    assert counts["t1"] == 40 and counts["t2"] == 90 and counts["t3"] == 30, (
        f"Số lượng 3 tầng không khớp kỳ vọng (40/90/30): {counts}"
    )

    OUT.write_text(
        "window.NOTES_TIERS = " + json.dumps(TIERS, ensure_ascii=False) + ";\n"
        "window.NOTES_DATA = " + json.dumps(items, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    print(
        f"Đã gom {len(items)} động từ | "
        f"T1: {counts['t1']}, T2: {counts['t2']}, T3: {counts['t3']} -> {OUT}"
    )


if __name__ == "__main__":
    main()
