# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

"English Learning Hub": a personal, Vietnamese-language English study site. It is a static, dependency-free web app (vanilla HTML/CSS/JS, no bundler, no package.json, no tests/linter) plus a small Python stdlib server for login and progress sync. Learner-facing text is in Vietnamese; keep that convention.

## Running

```bash
./start.command                 # macOS: starts server.py on 127.0.0.1:8765 and opens the hub
python3 server.py --port 8765   # same, manually; add --data "<dir>" to override the progress dir
```

- Always use port 8765 (progress lives in the browser's localStorage per origin). Do not use `python3 -m http.server`: it has no `/api/*`, so login/sync return 501.
- The pages also work over `file://` because all content is pre-baked into `*.js` data files; only sync needs the server.
- `start.command` references `start.bat` for Windows (via README_SYNC.md), which is not in the repo.

## Build steps (generated files are committed)

Content is authored as files, then compiled into JS globals that the pages load via `<script>`. After changing content, re-run the matching generator and commit the output:

| Source | Command | Output |
|---|---|---|
| Folder & content stats | `python3 build_dashboard.py` | `dashboard_data.js` (`window.DASH_STATS`) |
| `20_80_notes/*_verbs_reference.md` + `verbs_meta.json` | `python3 20_80_notes/build.py` | `20_80_notes/data.js` (`window.NOTES_TIERS`, `window.NOTES_DATA`) |
| `20_80_notes/<N> - <slug>_20_80.md` (numbered) | `python3 patterns/build.py` | `patterns/data.js` (`window.PATTERNS`) |
| `dictation/lessons/*.json` | `python3 dictation/build_lessons.py` | `dictation/lessons_data.js` |

Never hand-edit the generated `*_data.js` files. `build_lessons.py` validates required fields (`id,title,start,end,lines,chunks`, plus `videoId` or `audioSrc`) and strips `pimsleurDrills`/`roleplayQuestions`/`step5Prompts`. `dictation/build_dialogue_audio.py` produces the `dictation/audio/lessons/*.mp3` files.

## Architecture

- `index.html` (root): dashboard/hub. Links to the sub-apps (`dictation/`, `patterns/`, `20_80_notes/`) and provides unified search across `patterns/data.js` and `20_80_notes/data.js`.
- `20_80_notes/`: single-page viewer (`index.html`, `style.css`, `app.js`, `build.py`, `data.js`, `verbs_meta.json`) for 160 detailed `*_verbs_reference.md` verb guides organized into 3 Pareto tiers (T1: 40, T2: 90, T3: 30).
- `patterns/`: viewer for the ~500 numbered pattern notes (`N - name_20_80.md`). The numbered-filename regex `^\d+\s*-\s*.+\.md$` is what distinguishes "patterns" (`patterns/build.py`) from "docs" (`20_80_notes/build.py`), so naming matters. `build.py` also parses `→` drill lines out of each note.
- `dictation/`: 90 dictation lessons driven by `lessons/*.json` + mp3 audio (or a YouTube `videoId`).
- `shared/`: code used by every page.
  - `sync.js` must be loaded in `<head>` *before* the app script. It pulls the latest progress synchronously from the server, then monkey-patches `Storage.prototype.setItem/removeItem` to track changes and push them ~1.5s later. Only localStorage keys with the prefixes in `PREFIXES` (`hub:`, `mau_cau_`, `btfl_`, `dtfl_`, `etfl_`, `speak_now_`, `video_int_`) are synced, so new apps must use one of these prefixes (or add one) for their progress to persist across machines. Merge is per-key, newest edit wins (timestamps in `sync:meta`).
  - `recorder.js`, `notebook.js`: recording and "listening notebook" helpers used by dictation.
  - `theme.css`: shared styling.
- `server.py`: `SimpleHTTPRequestHandler` serving the repo root plus `POST /api/register|login|sync`. Per-user progress is JSON under the data dir (`users/<name>.json`, `users.json`, `.secret` for token signing); passwords use PBKDF2, writes are atomic (temp file + `os.replace`) because the data dir may be on Google Drive. Binds to 127.0.0.1 only.
- Data dir resolution: `--data` flag, else `data_dir` in `hub_config.json`, else `./progress`. `hub_config.json` and `progress/` are gitignored (machine-specific / contain secrets). See `README_SYNC.md` (Vietnamese) for the multi-machine setup.

## Content conventions

20/80 notes follow a fixed format: title `# Mẫu Câu \`<pattern>\` — Ứng Dụng Thực Tế Quy Tắc 20/80`, then a blockquote of core formulas, then numbered sections of examples with Vietnamese translations in italics. `patterns/build.py` extracts the title with the regex `^#\s*Mẫu Câu\s*(.+?)\s*—`, so keep that heading shape when adding patterns.
