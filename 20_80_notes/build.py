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

CORE_META = {
    "100_dong_tu_thong_dung_20_80": ("⚡", "~100 Động Từ & 323 Cụm Động Từ", 1),
    "100_phrasal_verbs_20_80": ("🔀", "100 Cụm Động Từ (Phrasal Verbs)", 2),
    "100_cum_danh_tu_20_80": ("📦", "100 Cụm Danh Từ (Noun Phrases)", 3),
    "150_collocations_20_80": ("🧩", "150 Cụm Kết Hợp Từ (Collocations)", 4),
    "50_chunks_phan_xa_20_80": ("💬", "50 Cụm Phản Xạ & Nối Ý (Chunks)", 5),
    "155_dong_tu_20_80": ("💼", "155 Động Từ Công Sở & IT", 6),
    "english_vocabulary": ("🗂️", "Từ Vựng Theo Chủ Đề (4.412 từ)", 7),
    "toeic_dailydictation_matches": ("🎯", "Bài TOEIC DailyDictation ⭐", 8),
}


def parse_verb_overview(overview_path: Path):
    """Đọc 10 nhóm và metadata 98 động từ từ 100_dong_tu_thong_dung_20_80.md."""
    groups = [{"id": "core", "label": "Tài liệu tổng hợp 20/80", "short": "Tài liệu tổng hợp", "icon": "📚"}]
    verb_meta = {}
    if not overview_path.is_file():
        return groups, verb_meta

    cur_group = None
    for line in overview_path.read_text(encoding="utf-8").splitlines():
        gm = re.match(r"^##\s+Nhóm\s+(\d+):\s+(.+?)\s*—", line)
        if gm:
            num = int(gm.group(1))
            full_label = gm.group(2).strip()
            short_name = re.sub(r"\s*\([^)]*\)\s*$", "", full_label).strip()
            cur_group = num
            groups.append({
                "id": f"g{num}",
                "num": num,
                "label": f"Nhóm {num}: {full_label}",
                "short": f"{num}. {short_name}",
            })
            continue
        if cur_group and line.startswith("|"):
            rm = re.match(
                r"^\|\s*(\d+)\s*\|\s*\*\*([a-z]+)\*\*(?:[^|]*)\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|",
                line,
            )
            if rm:
                verb = rm.group(2).strip()
                if verb in verb_meta:
                    continue
                forms = re.sub(r"\*\*|\*", "", rm.group(3)).strip()
                vi = re.sub(r"\*\*|\*", "", rm.group(4)).strip()
                phrasal = re.sub(r"\*\*|\*", "", rm.group(5)).strip()
                verb_meta[verb] = {
                    "stt": int(rm.group(1)),
                    "group": f"g{cur_group}",
                    "groupNum": cur_group,
                    "forms": forms,
                    "vi": vi,
                    "phrasal": phrasal,
                }
    return groups, verb_meta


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
    groups, verb_meta = parse_verb_overview(BASE / "100_dong_tu_thong_dung_20_80.md")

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
            verb_items.append({
                "id": doc_id,
                "file": p.name,
                "kind": "verb",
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
            icon, short_title, order = CORE_META.get(doc_id, ("📄", title.lstrip("~").strip(), 99))
            core_items.append({
                "id": doc_id,
                "file": p.name,
                "kind": "core",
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

    if any(v["group"] == "g0" for v in verb_items):
        groups.append({"id": "g0", "num": 0, "label": "Động từ khác", "short": "Động từ khác"})

    items = core_items + verb_items

    OUT.write_text(
        "window.NOTES_GROUPS = " + json.dumps(groups, ensure_ascii=False) + ";\n"
        "window.NOTES_DATA = " + json.dumps(items, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    print(f"Đã gom {len(items)} tài liệu ({len(core_items)} tổng hợp + {len(verb_items)} động từ) -> {OUT}")


if __name__ == "__main__":
    main()
