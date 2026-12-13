#!/usr/bin/env python3
"""
Tạo file MP3 hội thoại 2 giọng bản xứ (Microsoft Edge Neural TTS + ffmpeg)
cho các bài dạng audio-only (không có video YouTube) và tự cập nhật chính xác
mốc start/end từng câu + start/end bài học + mốc thời gian của troubleSpots/vocab/chunks.

Chạy:
  python3 build_dialogue_audio.py lessons/04-at-home-1.json
"""
import asyncio
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import edge_tts

BASE = Path(__file__).resolve().parent

SPEAKER_VOICES = {
    "A": "en-US-AndrewNeural",
    "B": "en-US-JennyNeural",
    "Man": "en-US-AndrewNeural",
    "Woman": "en-US-JennyNeural",
    "Speaker A": "en-US-AndrewNeural",
    "Speaker B": "en-US-JennyNeural",
}


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def synth_say_fallback(text: str, voice: str, out_wav: Path) -> None:
    tmp_aiff = out_wav.with_suffix(".aiff")
    try:
        subprocess.run(["say", "-v", voice, "-o", str(tmp_aiff), text], check=True)
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(tmp_aiff), "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", str(out_wav)],
            check=True,
        )
    finally:
        tmp_aiff.unlink(missing_ok=True)


async def synth_line(text: str, speaker: str, out_wav: Path) -> None:
    voice = SPEAKER_VOICES.get(speaker, "en-US-AndrewNeural")
    raw_mp3 = out_wav.with_suffix(".raw.mp3")
    for attempt in range(2):
        try:
            comm = edge_tts.Communicate(text, voice, rate="-5%")
            await comm.save(str(raw_mp3))
            if raw_mp3.exists() and raw_mp3.stat().st_size > 200:
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-loglevel",
                        "error",
                        "-i",
                        str(raw_mp3),
                        "-ar",
                        "24000",
                        "-ac",
                        "1",
                        "-c:a",
                        "pcm_s16le",
                        str(out_wav),
                    ],
                    check=True,
                )
                raw_mp3.unlink(missing_ok=True)
                await asyncio.sleep(0.08)
                return
        except Exception as exc:
            raw_mp3.unlink(missing_ok=True)
            if attempt == 1:
                print(f"WARN fallback to say for {text!r}: {exc}")
            else:
                await asyncio.sleep(0.5)
    fallback_voice = "Samantha" if voice.endswith("JennyNeural") else "Alex"
    synth_say_fallback(text, fallback_voice, out_wav)


async def build_for_lesson(json_path: Path) -> None:
    data = json.loads(json_path.read_text(encoding="utf-8"))
    audio_rel = data.get("audioSrc")
    if not audio_rel:
        raise ValueError(f"{json_path.name} không có trường audioSrc")
    out_mp3 = BASE / audio_rel
    out_mp3.parent.mkdir(parents=True, exist_ok=True)

    lines = data.get("lines") or []
    if not lines:
        raise ValueError(f"{json_path.name} không có lines")

    gap_sec = 0.55
    with tempfile.TemporaryDirectory() as td:
        tdir = Path(td)
        gap_wav = tdir / "gap.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "anullsrc=r=24000:cl=mono",
                "-t",
                str(gap_sec),
                "-c:a",
                "pcm_s16le",
                str(gap_wav),
            ],
            check=True,
        )
        real_gap = probe_duration(gap_wav)

        concat_entries = []
        cursor = 0.0
        line_start_by_id = {}

        for idx, line in enumerate(lines):
            seg = tdir / f"line_{idx:03d}.wav"
            await synth_line(line["text"], line.get("speaker", "A"), seg)
            dur = probe_duration(seg)
            start = round(cursor, 2)
            end = round(cursor + dur, 2)
            line["start"] = start
            line["end"] = end
            line_start_by_id[line["id"]] = start
            concat_entries.append(seg)
            cursor += dur
            if idx < len(lines) - 1:
                concat_entries.append(gap_wav)
                cursor += real_gap

        list_file = tdir / "concat.txt"
        list_file.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in concat_entries) + "\n",
            encoding="utf-8",
        )
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                str(list_file),
                "-codec:a",
                "libmp3lame",
                "-b:a",
                "128k",
                str(out_mp3),
            ],
            check=True,
        )

        total_dur = round(probe_duration(out_mp3), 2)
        data["start"] = 0
        data["end"] = total_dur

        # Sync time field for troubleSpots / vocab / phrases / chunks that reference lineId
        for section in ("troubleSpots", "vocab", "phrases", "chunks"):
            for item in data.get(section) or []:
                lid = item.get("lineId")
                if lid and lid in line_start_by_id:
                    item["time"] = line_start_by_id[lid]

    json_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built {out_mp3.relative_to(BASE)} ({total_dur:.2f}s, {len(lines)} lines) and updated {json_path.name}")


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python3 build_dialogue_audio.py lessons/<file>.json", file=sys.stderr)
        return 1
    for arg in sys.argv[1:]:
        asyncio.run(build_for_lesson(Path(arg).resolve()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
