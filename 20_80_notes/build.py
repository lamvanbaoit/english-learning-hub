#!/usr/bin/env python3
"""
Gom toàn bộ tài liệu không đánh số trong 20_80_notes/ (tài liệu tổng hợp +
bản đồ 98 động từ *_verbs_reference.md) thành data.js cho trang web 20_80_notes/index.html.
Chạy lại khi thêm / sửa file .md:  python3 20_80_notes/build.py
"""
import json
import re
from pathlib import Path

BASE = Path(__file__).resolve().parent
OUT = BASE / "data.js"

NUMBERED_RE = re.compile(r"^\d+\s*-\s*.+\.md$")
VERB_FILE_RE = re.compile(r"^([a-z]+)_verbs_reference\.md$")

CORE_META = {}

# 3 tầng học trọng tâm 20/80
TIER1_VERBS = {
    # Nhóm 1: 10 động từ vạn năng
    "get", "go", "come", "take", "make", "give", "put", "keep", "let", "set",
    # Nhóm 2: 8 động từ tư duy & cảm xúc lõi
    "know", "think", "feel", "want", "need", "like", "mean", "understand",
    # Nhóm 3: 6 động từ giao tiếp siêu tần suất
    "say", "tell", "ask", "speak", "talk", "call",
    # Nhóm 4–7: 6 động từ hành động & công việc lõi
    "run", "work", "find", "use", "try", "help",
}

TIER3_VERBS = {
    # Dự án & kỹ thuật (3)
    "fix", "build", "create",
    # Quan điểm công việc (3)
    "plan", "agree", "disagree",
    # Xã giao công sở (2)
    "celebrate", "apologize",
    # Nhóm 10: Công nghệ & đời sống số (10)
    "search", "send", "type", "click", "post", "upload", "download", "save", "delete", "reply",
}

TIERS = [
    {
        "id": "t1",
        "num": 1,
        "icon": "🔥",
        "label": "Tầng 1: Siêu lõi",
        "short": "T1 · Siêu lõi",
        "coverage": "~60–70% hội thoại",
        "desc": "Ưu tiên học trước tiên: 30 động từ xương sống (10 động từ vạn năng Nhóm 1 + lõi tư duy, giao tiếp & hành động).",
        "missingCore": [
            {"v": "be", "vi": "thì, là, ở — xương sống mọi câu"},
            {"v": "have", "vi": "có; ăn/họp/xem (have lunch, have a look, have a meeting)"},
            {"v": "do", "vi": "làm (do a favor, do my best)"},
            {"v": "see", "vi": "thấy, hiểu (see what I mean)"},
            {"v": "look", "vi": "nhìn, trông (look for / up / after / over)"},
        ],
    },
    {
        "id": "t2",
        "num": 2,
        "icon": "💬",
        "label": "Tầng 2: Hội thoại 20/80",
        "short": "T2 · Hội thoại",
        "coverage": "~80–85% hội thoại",
        "desc": "Mở rộng sang 50 động từ đời sống, di chuyển, sinh hoạt & tương tác hằng ngày.",
        "missingCore": [
            {"v": "hear", "vi": "nghe thấy (giác quan)"},
            {"v": "listen", "vi": "lắng nghe (listen to)"},
            {"v": "watch", "vi": "xem (watch out)"},
            {"v": "turn", "vi": "bật/tắt, rẽ (turn on / off / out / down)"},
            {"v": "bring", "vi": "mang lại (bring up / back)"},
            {"v": "leave", "vi": "rời đi, để lại (leave out)"},
            {"v": "pick", "vi": "chọn, đón (pick up)"},
            {"v": "check", "vi": "kiểm tra (check in / out)"},
            {"v": "hold", "vi": "giữ, chờ (hold on)"},
            {"v": "stay", "vi": "ở lại (stay up / in)"},
            {"v": "spend", "vi": "dành, tiêu (spend time / money)"},
            {"v": "play", "vi": "chơi, đóng vai (play a role)"},
            {"v": "happen", "vi": "xảy ra (what happened?)"},
            {"v": "become", "vi": "trở nên (biến đổi trạng thái)"},
            {"v": "wear", "vi": "mặc, đeo (wear out)"},
        ],
    },
    {
        "id": "t3",
        "num": 3,
        "icon": "💼",
        "label": "Tầng 3: Công sở & IT",
        "short": "T3 · Công sở & IT",
        "coverage": "~90–95% công việc",
        "desc": "Chuyên sâu cho môi trường đi làm & IT: 18 động từ dự án, quan điểm công việc & công nghệ số.",
        "missingCore": [],
    },
]


def load_verb_meta(meta_path: Path):
    """Đọc 10 nhóm và metadata 98 động từ từ verbs_meta.json."""
    if not meta_path.is_file():
        return [], {}
    raw = json.loads(meta_path.read_text(encoding="utf-8"))
    return list(raw.get("groups", [])), dict(raw.get("verbs", {}))


def extract_title(md: str, fallback: str) -> str:
    for line in md.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return fallback


def extract_summary(md: str) -> str:
    for raw in md.splitlines():
        line = re.sub(r"^>\s*", "", raw).strip()
        if not line or line.startswith("#") or line.startswith("|") or line == "---" or re.match(r"^[-*]\s", line):
            continue
        clean = re.sub(r"[*_`~]", "", line)
        return (clean[:137] + "…") if len(clean) > 140 else clean
    return ""


def main():
    groups, verb_meta = load_verb_meta(BASE / "verbs_meta.json")

    core_items = []
    verb_items = []

    for p in sorted(BASE.glob("*.md")):
        if NUMBERED_RE.match(p.name):
            continue
        md = p.read_text(encoding="utf-8")
        doc_id = p.stem
        title = extract_title(md, doc_id)
        summary = extract_summary(md)

        vm = VERB_FILE_RE.match(p.name)
        if vm:
            verb = vm.group(1)
            meta = verb_meta.get(verb, {})
            # Nếu file động từ mới chưa có trong bảng tổng, thử đọc số Nhóm từ nội dung file
            group_id = meta.get("group")
            group_num = meta.get("groupNum", 99)
            if not group_id:
                gm = re.search(r"Nhóm\s*(\d+)", md)
                if gm:
                    group_num = int(gm.group(1))
                    group_id = f"g{group_num}"
                else:
                    group_id = "g0"
            if verb in TIER1_VERBS:
                tier = 1
            elif verb in TIER3_VERBS:
                tier = 3
            else:
                tier = 2
            verb_items.append({
                "id": doc_id,
                "file": p.name,
                "kind": "verb",
                "tier": tier,
                "tierId": f"t{tier}",
                "group": group_id,
                "groupNum": group_num,
                "stt": meta.get("stt", 999),
                "verb": verb,
                "forms": meta.get("forms", ""),
                "vi": meta.get("vi", ""),
                "phrasal": meta.get("phrasal", ""),
                "title": title,
                "shortTitle": verb,
                "summary": summary,
                "md": md,
            })
        else:
            icon, short_title, order, tier = CORE_META.get(doc_id, ("📄", title.lstrip("~").strip(), 99, 2))
            core_items.append({
                "id": doc_id,
                "file": p.name,
                "kind": "core",
                "tier": tier,
                "tierId": f"t{tier}",
                "group": "core",
                "order": order,
                "icon": icon,
                "title": title,
                "shortTitle": short_title,
                "summary": summary,
                "md": md,
            })

    core_items.sort(key=lambda x: (x["order"], x["file"]))
    for idx, item in enumerate(core_items, 1):
        item["stt"] = idx
        item.pop("order", None)

    verb_items.sort(key=lambda x: (x["stt"], x["verb"]))
    for item in verb_items:
        item.pop("groupNum", None)

    # Sanity check: đảm bảo không gõ nhầm động từ trong TIER1_VERBS / TIER3_VERBS
    verb_set = {v["verb"] for v in verb_items}
    missing_t1 = sorted(TIER1_VERBS - verb_set)
    missing_t3 = sorted(TIER3_VERBS - verb_set)
    overlap_t1_t3 = sorted(TIER1_VERBS & TIER3_VERBS)
    assert not missing_t1, f"TIER1_VERBS không tồn tại: {missing_t1}"
    assert not missing_t3, f"TIER3_VERBS không tồn tại: {missing_t3}"
    assert not overlap_t1_t3, f"Trùng giữa TIER1_VERBS và TIER3_VERBS: {overlap_t1_t3}"

    if core_items:
        groups.insert(0, {"id": "core", "label": "Tài liệu tổng hợp 20/80", "short": "Tài liệu tổng hợp", "icon": "📚"})
    if any(v["group"] == "g0" for v in verb_items):
        groups.append({"id": "g0", "num": 0, "label": "Động từ khác", "short": "Động từ khác"})

    items = core_items + verb_items

    tier_stats = []
    for t in TIERS:
        tid = t["id"]
        tc = sum(1 for x in core_items if x["tierId"] == tid)
        tv = sum(1 for x in verb_items if x["tierId"] == tid)
        tier_stats.append(f"T{t['num']}: {tc + tv} ({tc}+{tv})")

    OUT.write_text(
        "window.NOTES_TIERS = " + json.dumps(TIERS, ensure_ascii=False) + ";\n"
        "window.NOTES_GROUPS = " + json.dumps(groups, ensure_ascii=False) + ";\n"
        "window.NOTES_DATA = " + json.dumps(items, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    print(
        f"Đã gom {len(items)} tài liệu ({len(core_items)} tổng hợp + {len(verb_items)} động từ) "
        f"| {', '.join(tier_stats)} -> {OUT}"
    )


if __name__ == "__main__":
    main()
