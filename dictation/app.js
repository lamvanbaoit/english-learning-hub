/*
 * Video Dictation — Giao diện kiểu DailyDictation + Danh sách Từ vựng, Nối âm & Mẫu câu
 * Lưu tiến độ ở localStorage (prefix "video_int_"), đồng bộ qua shared/sync.js. Không cần API key.
 */
(function () {
  const LESSONS = [
    ...(Array.isArray(window.VIDEO_LESSONS) ? window.VIDEO_LESSONS : []),
    ...(Array.isArray(window.SHORT_STORIES) ? window.SHORT_STORIES : []),
  ];
  const lessonCat = (l) => (l && l.category) || "conversations";
  const OXFORD_AUDIO = (window.OXFORD_AUDIO && typeof window.OXFORD_AUDIO === "object") ? window.OXFORD_AUDIO : {};
  const wordAudio = new Audio();
  const STATE_KEY = "video_int_state";
  const DAYLOG_KEY = "video_int_daylog";
  const LAST_KEY = "video_int_last";

  // ---------- Helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
  const fmt = (sec) => {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const loadJSON = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  const NUM_WORDS = { "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine", "10": "ten" };
  function cleanToken(w) {
    const c = String(w || "").toLowerCase().replace(/^[^a-z0-9'%]+|[^a-z0-9'%]+$/g, "");
    return NUM_WORDS[c] || c;
  }
  function tokenize(text) {
    return String(text || "").trim().split(/\s+/).filter((t) => cleanToken(t).length > 0);
  }
  function formatFormulaHtml(formula) {
    return esc(formula).replace(/\[([^\]]+)\]/g, '<span class="slot-pill">[$1]</span>');
  }
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2300);
  }

  // ---------- Theme ----------
  const root = document.documentElement;
  function initTheme() {
    const saved = loadJSON("hub:theme", null) || loadJSON("video_int_theme", null);
    if (saved) root.dataset.theme = saved;
    const btn = document.getElementById("themeBtn");
    const syncIcon = () => {
      const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      btn.textContent = dark ? "☀️" : "🌙";
    };
    syncIcon();
    btn.addEventListener("click", () => {
      const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
      const next = dark ? "light" : "dark";
      root.dataset.theme = next;
      saveJSON("hub:theme", next);
      saveJSON("video_int_theme", next);
      syncIcon();
    });
  }

  // ---------- App State ----------
  let allState = loadJSON(STATE_KEY, {});
  const lastSaved = loadJSON(LAST_KEY, {});
  const VALID_TABS = new Set(["dictation", "transcript", "vocab", "linking", "patterns"]);
  let currentLessonId = (LESSONS.find((l) => l.id === lastSaved.lessonId) || LESSONS[0] || {}).id || "";
  let currentTab = VALID_TABS.has(lastSaved.tab) ? lastSaved.tab : "dictation";
  let courseMode = lessonCat(LESSONS.find((l) => l.id === currentLessonId) || LESSONS[0]);
  let searchQuery = "";
  let filterMode = "all";
  let levelMode = "all";
  const activeCourseLessons = () => LESSONS.filter((l) => lessonCat(l) === courseMode);

  // Pre-build normalized search index per lesson (title, topic, lines, vocab+meaning, phrases+meaning, chunks+meaning)
  const SEARCH_INDEX = new Map(LESSONS.map((l) => [
    l.id,
    norm([
      l.title, l.subtitle, l.topic, l.level,
      ...(l.lines || []).flatMap((ln) => [ln.text, ln.vi]),
      ...(l.vocab || []).flatMap((v) => [v.word, v.meaning]),
      ...(l.phrases || []).flatMap((p) => [p.phrase, p.meaning]),
      ...(l.troubleSpots || []).map((t) => t.phrase),
      ...(l.chunks || []).flatMap((c) => [c.chunk, c.meaning]),
    ].join(" ")),
  ]));

  // Dictation state (DailyDictation style)
  let lineIdx = 0;
  let typedVal = "";
  let checkStatus = "idle"; // idle | wrong | correct | skipped
  let matchedPrefix = 0;
  let showHintNow = true;
  let showFullAnswer = false;
  let showJumpMenu = false;
  let showSettings = false;
  let autoPlayOnMove = true;
  let repeatLine = false;
  let showVideoBox = false; // default compact audio-first like DailyDictation; user can toggle Video ON anytime!
  let maskVideo = true;

  // Transcript / Ref (Vocab, Linking, Patterns) state
  let ftShowVi = false;
  let ftAutoScroll = true;
  let ftRepeat = false;
  let refRepeat = false;
  let refLoopRange = null;
  const cefrFilterByTab = { vocab: "all", linking: "all", patterns: "all" };
  const scopeByTab = { vocab: "lesson", linking: "lesson", patterns: "lesson" };
  const sortByTab = { vocab: "order", linking: "order" };

  // YouTube + Local Audio Players
  const isAudioLesson = (l) => Boolean(l && l.audioSrc && !l.videoId);
  let ytPlayer = null;
  let ytReady = false;
  let loadedVideoId = null;
  const localAudio = new Audio();
  localAudio.preload = "auto";
  let loadedAudioSrc = null;
  let isPlaying = false;
  let audioPlaySeq = 0;
  let currentRate = 1;
  let playMode = "sentence"; // sentence | full
  let lastScrollId = null;

  localAudio.addEventListener("play", () => { isPlaying = true; syncPlayButtons(); });
  localAudio.addEventListener("pause", () => { isPlaying = false; syncPlayButtons(); });
  localAudio.addEventListener("ended", () => {
    const lesson = currentLesson();
    const isRefTab = currentTab === "vocab" || currentTab === "linking" || currentTab === "patterns";
    if (lesson && playMode === "sentence") {
      if (isRefTab && refRepeat && refLoopRange && refLoopRange.lessonId === lesson.id) {
        try { localAudio.currentTime = Math.max(0, refLoopRange.start); } catch {}
        localAudio.play().catch(() => {});
        return;
      }
      const line = currentLine(lesson);
      if (line && ((currentTab === "dictation" && repeatLine) || (currentTab === "transcript" && ftRepeat))) {
        try { localAudio.currentTime = Math.max(0, line.start); } catch {}
        localAudio.play().catch(() => {});
        return;
      }
    }
    isPlaying = false;
    syncPlayButtons();
  });

  // Beep Audio Helper
  let beepAudioCtx = null;

  function currentLesson() {
    return LESSONS.find((l) => l.id === currentLessonId) || LESSONS[0] || null;
  }

  function getLessonState(lesson) {
    if (!lesson) return null;
    if (!allState[lesson.id]) {
      allState[lesson.id] = {
        completed: false,
        dictationDone: {},
        dictationDrafts: {},
        masteredChunks: [],
      };
    }
    const st = allState[lesson.id];
    if (!st.dictationDone) st.dictationDone = {};
    if (!st.dictationDrafts) st.dictationDrafts = {};
    if (!Array.isArray(st.masteredChunks)) st.masteredChunks = [];
    return st;
  }

  function persistLast() {
    saveJSON(LAST_KEY, { lessonId: currentLessonId, tab: currentTab });
  }

  function persistState() {
    saveJSON(STATE_KEY, allState);
    persistLast();
  }

  function markTodayActive() {
    const log = loadJSON(DAYLOG_KEY, {});
    const k = dayKey();
    log[k] = (log[k] || 0) + 1;
    saveJSON(DAYLOG_KEY, log);
  }

  function currentLine(lesson) {
    if (!lesson || !lesson.lines.length) return null;
    if (lineIdx < 0) lineIdx = 0;
    if (lineIdx >= lesson.lines.length) lineIdx = lesson.lines.length - 1;
    return lesson.lines[lineIdx];
  }

  function playOxfordWord(term, acc, fallbackSec, fallbackLessonId) {
    const key = String(term || "").trim().toLowerCase();
    const entry = OXFORD_AUDIO[key];
    const url = entry && (entry[acc] || entry.us || entry.uk);
    if (url) {
      pauseClip();
      wordAudio.pause();
      wordAudio.src = url;
      wordAudio.playbackRate = 1;
      wordAudio.play().catch(() => showToast("Không phát được audio Oxford cho từ này."));
      return;
    }
    if (fallbackSec !== undefined && fallbackSec !== null && !Number.isNaN(Number(fallbackSec))) {
      if (fallbackLessonId && fallbackLessonId !== currentLessonId) selectLesson(fallbackLessonId);
      playAtSecond(Number(fallbackSec), false);
      return;
    }
    showToast("Từ/cụm này chưa có file audio lẻ Oxford — bấm Ox ↗ để mở từ điển.");
  }

  // ---------- Embedded YouGlish Mini-Player ----------
  let ygWidget = null;
  let ygPendingQuery = null;
  let ygFallbackQuery = "";
  let ygScriptLoading = false;

  function setYgStatus(html) {
    const stEl = document.getElementById("ygStatus");
    if (!stEl) return;
    if (!html) { stEl.style.display = "none"; stEl.innerHTML = ""; return; }
    stEl.style.display = "flex";
    stEl.innerHTML = html;
  }

  function initYgWidget() {
    if (ygWidget || !window.YG || typeof window.YG.Widget !== "function") return;
    const w = Math.min(440, Math.max(280, window.innerWidth - 48));
    ygWidget = new window.YG.Widget("ygWidgetContainer", {
      width: w,
      components: 8 + 64 + 16,
      autoStart: 1,
      videoQuality: "small",
      events: {
        onFetchDone: (e) => {
          if (e && e.totalResult === 0) {
            if (ygFallbackQuery && ygFallbackQuery !== ygPendingQuery) {
              const fb = ygFallbackQuery;
              ygFallbackQuery = "";
              ygPendingQuery = fb;
              const lbl = document.getElementById("ygQueryLbl");
              const ext = document.getElementById("ygExtLink");
              if (lbl) lbl.textContent = fb;
              if (ext) ext.href = `https://youglish.com/pronounce/${encodeURIComponent(fb)}/english`;
              setYgStatus(`<span>Không khớp nguyên câu → tự phát khung: <strong>${esc(fb)}</strong></span>`);
              if (ygWidget && typeof ygWidget.fetch === "function") ygWidget.fetch(fb, "english");
            } else {
              setYgStatus(`<span>Không có video khớp câu này trên YouGlish — bấm <strong>Mở tab ↗</strong>.</span>`);
            }
          } else {
            if (ygWidget && typeof ygWidget.setDelayStart === "function") {
              try { ygWidget.setDelayStart(0); } catch {}
            }
            setYgStatus("");
          }
        },
        onError: () => {
          setYgStatus(`<span>Không tải được trình phát YouGlish nhúng — hãy bấm <strong>Mở tab ↗</strong>.</span>`);
        },
      },
    });
  }

  function preloadYouGlish() {
    if (window.YG && typeof window.YG.Widget === "function") {
      initYgWidget();
      return;
    }
    if (ygScriptLoading) return;
    ygScriptLoading = true;
    window.onYouglishAPIReady = () => {
      initYgWidget();
      if (ygPendingQuery && ygWidget && typeof ygWidget.fetch === "function") {
        ygWidget.fetch(ygPendingQuery, "english");
      }
    };
    const sc = document.createElement("script");
    sc.src = "https://youglish.com/public/emb/widget.js";
    sc.async = true;
    sc.onerror = () => {
      ygScriptLoading = false;
      if (ygPendingQuery) setYgStatus(`<span>Không kết nối được YouGlish — bấm <strong>Mở tab ↗</strong>.</span>`);
    };
    document.head.appendChild(sc);
  }

  function smartYgQuery(example, formula) {
    const clean = (s) => String(s || "").replace(/\[.*?\]/g, " ").replace(/[?!.,;:"“”()]+/g, " ").replace(/\s+/g, " ").trim();
    const exClean = clean(example);
    const fmClean = clean(formula);
    const exWords = exClean ? exClean.split(" ") : [];
    const fmWords = fmClean ? fmClean.split(" ") : [];
    if (exWords.length <= 4) {
      return { q: exClean, fallback: fmWords.length >= 2 && fmClean.toLowerCase() !== exClean.toLowerCase() ? fmClean : "" };
    }
    if (fmWords.length >= 2) {
      return { q: fmClean, fallback: "" };
    }
    return { q: exWords.slice(0, 4).join(" "), fallback: fmClean };
  }

  function openYouGlish(query, fallback = "") {
    const q = String(query || "").trim();
    if (!q) return;
    pauseClip();
    wordAudio.pause();
    ygPendingQuery = q;
    ygFallbackQuery = String(fallback || "").trim();

    const modal = document.getElementById("ygModal");
    const lbl = document.getElementById("ygQueryLbl");
    const ext = document.getElementById("ygExtLink");
    if (lbl) lbl.textContent = q;
    if (ext) ext.href = `https://youglish.com/pronounce/${encodeURIComponent(q)}/english`;
    if (modal) modal.style.display = "block";
    setYgStatus("<span>Đang tải video YouGlish...</span>");

    if (window.YG && typeof window.YG.Widget === "function") {
      initYgWidget();
      if (ygWidget && typeof ygWidget.fetch === "function") {
        ygWidget.fetch(ygPendingQuery, "english");
      }
      return;
    }
    preloadYouGlish();
  }

  function closeYouGlish() {
    const modal = document.getElementById("ygModal");
    if (modal) modal.style.display = "none";
    if (ygWidget && typeof ygWidget.pause === "function") {
      try { ygWidget.pause(); } catch {}
    }
  }

  // ---------- Audio / Chime ----------
  function clearAudioTimers() {}

  function playBeep(freq = 660, dur = 0.15) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!beepAudioCtx) beepAudioCtx = new Ctx();
      if (beepAudioCtx.state === "suspended") beepAudioCtx.resume();
      const osc = beepAudioCtx.createOscillator();
      const gain = beepAudioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, beepAudioCtx.currentTime);
      gain.gain.setValueAtTime(0.06, beepAudioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, beepAudioCtx.currentTime + dur);
      osc.connect(gain);
      gain.connect(beepAudioCtx.destination);
      osc.start();
      osc.stop(beepAudioCtx.currentTime + dur + 0.01);
    } catch {}
  }

  // ---------- YouTube & Local Audio Players ----------
  function setupYouTubeAPI() {
    if (!LESSONS.some((l) => l.videoId)) return;
    if (window.YT && window.YT.Player) { createPlayer(); return; }
    window.onYouTubeIframeAPIReady = createPlayer;
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(tag);
  }

  function createPlayer() {
    const cur = currentLesson();
    const lesson = (cur && cur.videoId) ? cur : LESSONS.find((l) => l.videoId);
    if (!lesson || ytPlayer) return;
    loadedVideoId = lesson.videoId;
    ytPlayer = new YT.Player("ytPlayer", {
      videoId: lesson.videoId,
      playerVars: { start: Math.floor(lesson.start), cc_load_policy: 0, rel: 0, modestbranding: 1, playsinline: 1 },
      events: {
        onReady: () => {
          ytReady = true;
          ytPlayer.setPlaybackRate(currentRate);
        },
        onStateChange: (e) => {
          if (isAudioLesson(currentLesson())) return;
          isPlaying = e.data === YT.PlayerState.PLAYING;
          syncPlayButtons();
          if (e.data === YT.PlayerState.ENDED) pauseClip();
        },
      },
    });
  }

  function ensureAudioLoaded(lesson, autoPlay, sec) {
    if (!lesson || !lesson.audioSrc) return;
    const seq = ++audioPlaySeq;
    if (ytPlayer && ytReady && typeof ytPlayer.pauseVideo === "function") ytPlayer.pauseVideo();
    const seekAndPlay = () => {
      if (seq !== audioPlaySeq) return;
      try { localAudio.currentTime = Math.max(0, sec); } catch {}
      localAudio.playbackRate = currentRate;
      if (autoPlay) localAudio.play().catch(() => {});
    };
    if (loadedAudioSrc !== lesson.audioSrc) {
      loadedAudioSrc = lesson.audioSrc;
      localAudio.src = lesson.audioSrc;
      localAudio.load();
      const onMeta = () => {
        localAudio.removeEventListener("loadedmetadata", onMeta);
        seekAndPlay();
      };
      if (localAudio.readyState >= 1) seekAndPlay();
      else localAudio.addEventListener("loadedmetadata", onMeta);
    } else {
      seekAndPlay();
    }
  }

  function ensureLoaded(lesson, autoPlay, sec) {
    if (!lesson) return;
    if (isAudioLesson(lesson)) { ensureAudioLoaded(lesson, autoPlay, sec); return; }
    if (!localAudio.paused) localAudio.pause();
    if (!ytPlayer || !ytReady) return;
    if (loadedVideoId !== lesson.videoId) {
      loadedVideoId = lesson.videoId;
      if (autoPlay) ytPlayer.loadVideoById({ videoId: lesson.videoId, startSeconds: sec });
      else ytPlayer.cueVideoById({ videoId: lesson.videoId, startSeconds: sec });
    } else {
      ytPlayer.seekTo(sec, true);
      if (autoPlay) ytPlayer.playVideo();
    }
  }

  function playSentence(idx, mode = "sentence") {
    const lesson = currentLesson();
    if (!lesson || !lesson.lines[idx]) return;
    playMode = mode;
    clearAudioTimers();
    const line = lesson.lines[idx];
    if (isAudioLesson(lesson)) {
      ensureAudioLoaded(lesson, true, line.start);
      return;
    }
    if (!ytPlayer || !ytReady) { showToast("Đang tải luồng âm thanh YouTube..."); return; }
    ensureLoaded(lesson, true, line.start);
  }

  function findLineAtSec(lesson, sec) {
    if (!lesson || !lesson.lines || !lesson.lines.length) return null;
    return lesson.lines.find((l) => sec >= l.start - 0.2 && sec <= l.end + 0.2)
      || lesson.lines.reduce((best, l) => (!best || Math.abs(l.start - sec) < Math.abs(best.start - sec) ? l : best), null);
  }

  function playAtSecond(sec, forceRepeat = false) {
    const lesson = currentLesson();
    if (!lesson) return;
    const shouldRepeat = Boolean(forceRepeat || refRepeat);
    const ln = shouldRepeat ? findLineAtSec(lesson, sec) : null;
    if (shouldRepeat && ln) {
      playMode = "sentence";
      refLoopRange = { lessonId: lesson.id, start: ln.start, end: ln.end };
    } else {
      playMode = "full";
      refLoopRange = null;
    }
    const targetSec = shouldRepeat && ln ? ln.start : sec;
    clearAudioTimers();
    if (isAudioLesson(lesson)) {
      ensureAudioLoaded(lesson, true, Math.max(lesson.start, targetSec));
      return;
    }
    if (!ytPlayer || !ytReady) { showToast("Đang tải luồng âm thanh YouTube..."); return; }
    ensureLoaded(lesson, true, Math.max(lesson.start, targetSec));
  }

  function pauseClip() {
    audioPlaySeq++;
    if (!localAudio.paused) localAudio.pause();
    if (ytPlayer && ytReady && typeof ytPlayer.pauseVideo === "function") ytPlayer.pauseVideo();
    isPlaying = false;
    syncPlayButtons();
  }

  function setRate(rate) {
    currentRate = rate;
    localAudio.playbackRate = rate;
    if (ytPlayer && ytReady && typeof ytPlayer.setPlaybackRate === "function") ytPlayer.setPlaybackRate(rate);
  }

  function getMediaTime(lesson) {
    if (isAudioLesson(lesson)) return localAudio.currentTime || 0;
    if (ytPlayer && ytReady && typeof ytPlayer.getCurrentTime === "function") return ytPlayer.getCurrentTime() || 0;
    return null;
  }

  function seekMedia(lesson, sec) {
    if (isAudioLesson(lesson)) { try { localAudio.currentTime = Math.max(0, sec); } catch {} return; }
    if (ytPlayer && ytReady && typeof ytPlayer.seekTo === "function") ytPlayer.seekTo(sec, true);
  }

  function syncPlayButtons() {
    const b1 = document.getElementById("ddPlayBtn");
    if (b1) b1.textContent = isPlaying ? "⏸" : "▶";
    const b2 = document.getElementById("ftPlayBtn");
    if (b2) b2.textContent = isPlaying ? "⏸ Tạm dừng" : (ftRepeat ? "▶ Lặp câu đang chọn" : "▶ Nghe từ câu đang chọn");
    const b3 = document.getElementById("refStopBtn");
    if (b3) b3.style.display = isPlaying ? "" : "none";
  }

  function startTick() {
    setInterval(() => {
      const lesson = currentLesson();
      if (!lesson) return;
      const t = getMediaTime(lesson);
      if (t === null) return;
      const line = currentLine(lesson);

      // Update Dictation sentence progress bar
      if (currentTab === "dictation" && line) {
        const dur = Math.max(0.5, line.end - line.start);
        const rel = Math.max(0, Math.min(dur, t - line.start));
        const fill = document.getElementById("ddProgFill");
        const timeEl = document.getElementById("ddTimeLbl");
        if (fill) fill.style.width = `${(rel / dur) * 100}%`;
        if (timeEl) timeEl.textContent = `${fmt(rel)} / ${fmt(dur)}`;
      }

      if (!isPlaying) return;

      // Single-sentence boundary (Dictation, Full Transcript with Repeat ON, or Ref tabs with Repeat ON)
      const isRefTab = currentTab === "vocab" || currentTab === "linking" || currentTab === "patterns";
      const clipDur = (isAudioLesson(lesson) && Number.isFinite(localAudio.duration) && localAudio.duration > 0)
        ? Math.min(lesson.end, localAudio.duration)
        : lesson.end;
      if (isRefTab && refRepeat && playMode === "sentence" && refLoopRange && refLoopRange.lessonId === lesson.id) {
        const refStopAt = refLoopRange.end >= clipDur - 0.15 ? Math.max(refLoopRange.start + 0.1, clipDur - 0.05) : refLoopRange.end + 0.12;
        if (t >= refStopAt) {
          seekMedia(lesson, refLoopRange.start);
        }
        return;
      }
      if ((currentTab === "dictation" || (currentTab === "transcript" && ftRepeat)) && playMode === "sentence" && line) {
        const lineStopAt = line.end >= clipDur - 0.15 ? Math.max(line.start + 0.1, clipDur - 0.05) : line.end + 0.12;
        if (t >= lineStopAt) {
          if ((currentTab === "dictation" && repeatLine) || (currentTab === "transcript" && ftRepeat)) {
            seekMedia(lesson, line.start);
          } else {
            pauseClip();
          }
          return;
        }
      }

      // Full Transcript active line highlight
      if (currentTab === "transcript" && playMode === "full") {
        const hitIdx = lesson.lines.findIndex((l) => t >= l.start - 0.15 && t <= l.end + 0.15);
        if (hitIdx >= 0 && hitIdx !== lineIdx) {
          lineIdx = hitIdx;
          const hitId = lesson.lines[hitIdx].id;
          document.querySelectorAll(".ft-row").forEach((el) => {
            const on = el.dataset.ftId === hitId;
            el.classList.toggle("active", on);
            if (on && ftAutoScroll && lastScrollId !== hitId) {
              lastScrollId = hitId;
              el.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          });
        }
      }

      // Clip end boundary
      if (t >= lesson.end) {
        pauseClip();
        seekMedia(lesson, lesson.start);
      }
    }, 120);
  }

  // ---------- DailyDictation Progressive Check ----------
  function runDictationCheck() {
    const lesson = currentLesson();
    const line = currentLine(lesson);
    if (!lesson || !line) return;
    const st = getLessonState(lesson);
    const ta = document.getElementById("ddInput");
    if (ta) typedVal = ta.value;

    const target = tokenize(line.text);
    const typed = tokenize(typedVal);
    let k = 0;
    while (k < target.length && k < typed.length && cleanToken(target[k]) === cleanToken(typed[k])) {
      k++;
    }
    matchedPrefix = k;
    st.dictationDrafts[line.id] = typedVal;

    if (k === target.length && typed.length <= target.length + 1) {
      checkStatus = "correct";
      st.dictationDone[line.id] = true;
      if (lesson.lines.every((l) => st.dictationDone[l.id])) st.completed = true;
      markTodayActive();
      persistState();
      playBeep(880, 0.14);
      renderSidebar();
      renderTabs();
      renderTabBody();
    } else {
      checkStatus = "wrong";
      persistState();
      renderTabBody();
      const inputEl = document.getElementById("ddInput");
      if (inputEl) {
        inputEl.focus();
        inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
      }
    }
  }

  function skipDictationLine() {
    const lesson = currentLesson();
    const line = currentLine(lesson);
    if (!lesson || !line) return;
    const st = getLessonState(lesson);
    checkStatus = "skipped";
    st.dictationDone[line.id] = true;
    if (lesson.lines.every((l) => st.dictationDone[l.id])) st.completed = true;
    markTodayActive();
    persistState();
    renderSidebar();
    renderTabs();
    renderTabBody();
  }

  function moveToLine(newIdx, shouldAutoPlay = true) {
    const lesson = currentLesson();
    if (!lesson || !lesson.lines.length) return;
    lineIdx = Math.max(0, Math.min(lesson.lines.length - 1, newIdx));
    const line = lesson.lines[lineIdx];
    const st = getLessonState(lesson);
    typedVal = st.dictationDrafts[line.id] || "";
    checkStatus = st.dictationDone[line.id] && cleanToken(typedVal) ? "correct" : "idle";
    matchedPrefix = 0;
    showFullAnswer = false;
    showJumpMenu = false;
    renderTabBody();
    if (shouldAutoPlay && autoPlayOnMove && currentTab === "dictation") {
      playSentence(lineIdx, "sentence");
    }
    const ta = document.getElementById("ddInput");
    if (ta && currentTab === "dictation" && checkStatus === "idle") ta.focus();
  }

  function renderHintLine(line) {
    const target = tokenize(line.text);
    if (showFullAnswer) {
      return target.map((w) => `<span class="dd-w-next">${esc(w)}</span>`).join(" ");
    }
    if (!showHintNow) {
      return `<span class="dd-w-mask">${target.map((w) => "*".repeat(Math.min(w.length, 8))).join(" ")}</span>`;
    }
    return target.map((w, i) => {
      if (i < matchedPrefix) return `<span>${esc(w)}</span>`;
      if (i === matchedPrefix) return `<span class="dd-w-next">${esc(w)}</span>`;
      return `<span class="dd-w-mask">${"*".repeat(Math.min(w.length, 8))}</span>`;
    }).join(" ");
  }

  // ---------- Render UI ----------
  function renderSidebar() {
    const q = norm(searchQuery.trim());
    const convCount = LESSONS.filter((l) => lessonCat(l) === "conversations").length;
    const storyCount = LESSONS.filter((l) => lessonCat(l) === "short-stories").length;
    const cConv = document.getElementById("cntConv");
    const cSt = document.getElementById("cntStories");
    if (cConv) cConv.textContent = String(convCount);
    if (cSt) cSt.textContent = String(storyCount);
    document.querySelectorAll("#courseSwitch .cs-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.course === courseMode);
    });

    const pool = activeCourseLessons();
    const doneLessons = pool.filter((l) => getLessonState(l).completed).length;
    document.getElementById("lessonBadge").textContent = `${LESSONS.length} bài`;
    document.getElementById("overallFill").style.width = pool.length ? `${(doneLessons / pool.length) * 100}%` : "0%";

    const visible = pool.filter((l) => {
      const st = getLessonState(l);
      if (filterMode === "done" && !st.completed) return false;
      if (filterMode === "todo" && st.completed) return false;
      if (levelMode !== "all" && (l.level || "A1").toUpperCase() !== levelMode) return false;
      if (!q) return true;
      return (SEARCH_INDEX.get(l.id) || "").includes(q);
    });

    document.getElementById("overallText").textContent = (q || filterMode !== "all" || levelMode !== "all")
      ? `${visible.length}/${pool.length} khớp`
      : `${doneLessons}/${pool.length} xong`;

    const listEl = document.getElementById("lessonList");
    listEl.innerHTML = visible.length ? visible.map((l) => {
      const st = getLessonState(l);
      const doneLines = l.lines.filter((ln) => st.dictationDone[ln.id]).length;
      const isCur = l.id === currentLessonId;
      return `<button class="lesson-item ${isCur ? "active" : ""} ${st.completed ? "done" : ""}" type="button" data-lesson="${esc(l.id)}">
        <div class="li-top">
          <span class="li-title">${esc(l.title)}</span>
          <span>${st.completed ? "✅" : ""}</span>
        </div>
        <div class="li-sub">${esc(l.subtitle)}</div>
        <div class="li-meta">
          <span>✍️ ${doneLines}/${l.lines.length} câu</span>
          <span class="lvl-pill">${esc(l.level || "B2")}</span>
        </div>
      </button>`;
    }).join("") : `<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:13px;display:grid;gap:8px;justify-items:center">
      <span>Không tìm thấy bài nào.</span>
      <button class="btn sm" type="button" id="clearSearchBtn">↺ Xóa bộ lọc</button>
    </div>`;
  }

  function renderHeader() {
    const lesson = currentLesson();
    if (!lesson) return;
    const pool = activeCourseLessons();
    const idx = pool.findIndex((l) => l.id === lesson.id);
    const prevL = idx > 0 ? pool[idx - 1] : null;
    const nextL = idx >= 0 && idx < pool.length - 1 ? pool[idx + 1] : null;
    document.getElementById("topbar-breadcrumb").textContent = lesson.title;
    document.getElementById("lessonHeader").innerHTML = `
      <div>
        <h1>${esc(lesson.title)}</h1>
      </div>
      <div class="lh-meta">
        <span class="lh-pill">Level: ${esc(lesson.level || "B2")}</span>
        <span class="lh-pill">⏱️ ${fmt(lesson.start)} – ${fmt(lesson.end)}</span>
        <span class="lh-pill">🗣️ ${(lesson.accents || []).map(esc).join(" · ")}</span>
        ${lesson.videoUrl
          ? `<a class="lh-pill" href="${esc(lesson.videoUrl)}&t=${Math.floor(lesson.start)}s" target="_blank" rel="noopener" style="text-decoration:none">YouTube ↗</a>`
          : lesson.sourceUrl
            ? `<a class="lh-pill" href="${esc(lesson.sourceUrl)}" target="_blank" rel="noopener" style="text-decoration:none">🎧 Nguồn bài ↗</a>`
            : ""}
        <button class="btn sm" type="button" id="prevLessonBtn" ${prevL ? `data-nav-lesson="${esc(prevL.id)}"` : "disabled"} title="${prevL ? esc(prevL.title) : ""}">← Bài trước</button>
        <button class="btn sm" type="button" id="nextLessonBtn" ${nextL ? `data-nav-lesson="${esc(nextL.id)}"` : "disabled"} title="${nextL ? esc(nextL.title) : ""}">Bài tiếp →</button>
      </div>`;
  }

  function renderTabs() {
    const lesson = currentLesson();
    if (!lesson) return;
    const st = getLessonState(lesson);
    const doneLines = lesson.lines.filter((l) => st.dictationDone[l.id]).length;
    const vocabCount = (lesson.vocab || []).length + (lesson.phrases || []).length;
    const linkCount = (lesson.troubleSpots || []).length;
    const patCount = (lesson.chunks || []).length;

    const tabs = [
      { id: "dictation", label: "Dictation", cnt: `${doneLines}/${lesson.lines.length}` },
      { id: "transcript", label: "Full transcript", cnt: `${lesson.lines.length}` },
      { id: "vocab", label: "📖 Từ vựng & Cụm từ", cnt: `${vocabCount}` },
      { id: "linking", label: "🔗 Nối âm", cnt: `${linkCount}` },
      { id: "patterns", label: "⚡ Mẫu câu", cnt: `${patCount}` },
    ];
    document.getElementById("ddTabs").innerHTML = tabs.map((t) => `
      <button class="dd-tab ${currentTab === t.id ? "active" : ""}" type="button" data-tab="${t.id}" role="tab" aria-selected="${currentTab === t.id}">
        <span>${esc(t.label)}</span>
        ${t.cnt ? `<span class="cnt">${esc(t.cnt)}</span>` : ""}
      </button>
    `).join("");

    // Video bar visibility (kept mounted inside DOM when YouTube audio is needed, hidden for pure audio lessons!)
    const hasVideo = !isAudioLesson(lesson);
    const isRefTab = currentTab === "vocab" || currentTab === "linking" || currentTab === "patterns";
    const needsPlayer = hasVideo && (currentTab === "dictation" || currentTab === "transcript" || (isRefTab && showVideoBox));
    document.getElementById("videoArea").hidden = !needsPlayer;
    const box = document.getElementById("videoBox");
    const visibleVideo = hasVideo && ((currentTab === "dictation" && showVideoBox) || (currentTab === "transcript" && showVideoBox) || (isRefTab && showVideoBox));
    box.classList.toggle("audio-only", !visibleVideo);
    document.getElementById("blindMask").hidden = !(visibleVideo && currentTab === "dictation" && maskVideo);
  }

  function renderTabBody() {
    const lesson = currentLesson();
    const body = document.getElementById("tabBody");
    if (!lesson) { body.innerHTML = `<p>Chưa có bài học nào.</p>`; return; }
    const st = getLessonState(lesson);
    if (currentTab === "dictation") renderDictationTab(body, lesson, st);
    else if (currentTab === "transcript") renderTranscriptTab(body, lesson, st);
    else if (currentTab === "vocab") renderVocabOnlyTab(body, lesson);
    else if (currentTab === "linking") renderLinkingTab(body, lesson);
    else renderPatternsTab(body, lesson);
  }

  // ---------- Tab 1: DailyDictation Listen & Type ----------
  function renderDictationTab(body, lesson, st) {
    const line = currentLine(lesson);
    if (!line) return;
    const dur = Math.max(0.5, line.end - line.start);
    const done = checkStatus === "correct" || checkStatus === "skipped";
    const recState = window.Recorder ? window.Recorder.state : { status: "idle", seconds: 0 };
    const totalWords = tokenize(line.text).length;

    body.innerHTML = `
      <div style="display:grid;gap:14px">
        <div class="dd-top-row">
          <div class="dd-nav-group">
            <button class="btn sm" type="button" id="ddPrev" ${lineIdx <= 0 ? "disabled" : ""} title="Câu trước">←</button>
            <button class="dd-counter-btn" type="button" id="ddJumpToggle" title="Chọn nhanh câu">${lineIdx + 1} / ${lesson.lines.length} ▾</button>
            <button class="btn sm" type="button" id="ddNextNav" ${lineIdx >= lesson.lines.length - 1 ? "disabled" : ""} title="Câu tiếp">→</button>
            <div class="dd-jump-menu" id="ddJumpMenu" ${showJumpMenu ? "" : "hidden"}>
              ${lesson.lines.map((l, i) => `
                <button class="dd-jump-item ${i === lineIdx ? "active" : ""}" type="button" data-dd-jump="${i}">
                  <span>#${i + 1} · ${fmt(l.start)}–${fmt(l.end)} (${esc(l.speaker)})</span>
                  <span>${st.dictationDone[l.id] ? "✅" : "⚪"}</span>
                </button>
              `).join("")}
            </div>
          </div>

          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            ${!isAudioLesson(lesson) ? `<button class="btn sm ${showVideoBox ? "active" : ""}" type="button" id="ddToggleVideo">${showVideoBox ? "🙈 Ẩn video (Chỉ nghe)" : "📺 Hiện video"}</button>` : `<span class="lh-pill">🎧 Hội thoại Audio</span>`}
            <button class="btn sm ${showSettings ? "active" : ""}" type="button" id="ddSettingsBtn">⚙️ Cài đặt</button>
          </div>
        </div>

        <div class="dd-settings-box" ${showSettings ? "" : "hidden"}>
          <label class="pick-label"><input type="checkbox" id="setAutoPlay" ${autoPlayOnMove ? "checked" : ""} /> Tự phát âm thanh khi chuyển câu</label>
          <label class="pick-label"><input type="checkbox" id="setRepeat" ${repeatLine ? "checked" : ""} /> Tự lặp lại câu này liên tục</label>
          ${!isAudioLesson(lesson) ? `<label class="pick-label"><input type="checkbox" id="setMask" ${maskVideo ? "checked" : ""} /> Che đáy video (tránh lộ phụ đề)</label>` : ""}
        </div>

        <div class="dd-audio-strip">
          <button class="dd-play-circle" type="button" id="ddPlayBtn" title="Phát / Dừng câu này (Tab)">${isPlaying ? "⏸" : "▶"}</button>
          <span class="dd-time" id="ddTimeLbl">00:00 / ${fmt(dur)}</span>
          <div class="dd-prog-track"><div class="dd-prog-fill" id="ddProgFill"></div></div>
          <select class="dd-speed-sel" id="ddSpeedSel" title="Tốc độ phát">
            ${[0.75, 0.85, 1, 1.15].map((r) => `<option value="${r}" ${currentRate === r ? "selected" : ""}>${r === 1 ? "1x" : r + "x"}</option>`).join("")}
          </select>
          <button class="btn sm ${repeatLine ? "active" : ""}" type="button" id="ddRepeatBtn" title="Lặp câu này">🔁</button>
        </div>

        <div class="dd-input-wrap">
          <textarea class="dd-textarea ${checkStatus === "correct" ? "ok" : ""}" id="ddInput" placeholder="Type what you hear... (Gõ những gì bạn nghe được, nhấn Enter để Check)">${esc(typedVal)}</textarea>
          <button class="dd-mic-float ${recState.status === "recording" ? "on" : ""}" type="button" id="ddRecBtn" title="Ghi âm đọc to câu này">🎙️</button>
        </div>

        ${!done ? `
          <div class="dd-actions">
            <button class="btn primary" type="button" id="ddCheckBtn">Check</button>
            <button class="btn" type="button" id="ddSkipBtn">Skip</button>
            <button class="btn sm" type="button" id="ddReplayBtn" title="Nghe lại câu này (Tab)">↺ Nghe lại</button>
          </div>
        ` : ""}

        ${checkStatus === "wrong" ? `
          <div class="dd-feedback">
            <div class="dd-status-row">
              <span class="dd-status-bad">⚠️ Chưa đúng (${matchedPrefix}/${totalWords} từ đầu khớp)</span>
            </div>
            <div class="dd-hint-line">${renderHintLine(line)}</div>
            <div class="dd-checks">
              <label class="pick-label"><input type="checkbox" id="chkHintNow" ${showHintNow ? "checked" : ""} /> Hiện gợi ý từ tiếp theo ngay (Show answer immediately)</label>
              <label class="pick-label"><input type="checkbox" id="chkFullAns" ${showFullAnswer ? "checked" : ""} /> Hiện toàn bộ đáp án (Show full answer)</label>
            </div>
          </div>
        ` : ""}

        ${done ? `
          <div class="dd-feedback">
            <div class="dd-status-row">
              <span class="dd-status-ok">${checkStatus === "correct" ? "✅ Chính xác!" : "⏭️ Đã xem đáp án"}</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn sm" type="button" id="ddReplayBtn">↺ Nghe lại</button>
                <button class="btn primary" type="button" id="ddNextDoneBtn">${lineIdx < lesson.lines.length - 1 ? "Next →" : "🎉 Xong bài → Từ vựng & Cụm từ"}</button>
              </div>
            </div>
            <div style="font-size:12.5px;color:var(--text-muted)">Nhấn <strong>Enter</strong> để sang câu tiếp theo!</div>
            <div class="dd-done-box">
              <div class="dd-done-en">${esc(line.text)}</div>
              <div class="dd-done-vi">🇻🇳 ${esc(line.vi)}</div>
              ${(line.notes || []).map((n) => `
                <div class="dd-note-pill">${n.type === "speech" ? "🔗 Nối/nuốt âm" : "📖 Từ vựng"}: <strong>${esc(n.phrase)}</strong> — ${esc(n.detail)}</div>
              `).join("")}
              <div class="ss-controls">
                <button class="btn sm ${recState.status === "recording" ? "primary" : ""}" type="button" id="ddRecDoneBtn">
                  ${recState.status === "recording" ? `⏹ Dừng ghi (${fmt(recState.seconds)})` : "🎙️ Đọc to câu này & Ghi âm"}
                </button>
                ${recState.status === "ready" ? `<button class="btn sm" type="button" id="ddPlayRecBtn">▶ Nghe giọng tôi</button>` : ""}
              </div>
            </div>
          </div>
        ` : ""}
      </div>`;
  }

  // ---------- Tab 2: Full Transcript ----------
  function renderTranscriptTab(body, lesson, st) {
    const recState = window.Recorder ? window.Recorder.state : { status: "idle", seconds: 0 };
    body.innerHTML = `
      <div style="display:grid;gap:14px">
        <div class="ft-toolbar">
          <div class="ss-controls">
            <button class="btn primary sm" type="button" id="ftPlayBtn">${isPlaying ? "⏸ Tạm dừng" : (ftRepeat ? "▶ Lặp câu đang chọn" : "▶ Nghe từ câu đang chọn")}</button>
            <button class="btn sm ${ftRepeat ? "active" : ""}" type="button" id="ftRepeatBtn">🔁 Lặp 1 câu: ${ftRepeat ? "BẬT" : "TẮT"}</button>
            <select class="dd-speed-sel" id="ftSpeedSel">
              ${[0.75, 0.85, 1, 1.15].map((r) => `<option value="${r}" ${currentRate === r ? "selected" : ""}>${r === 1 ? "1x" : r + "x"}</option>`).join("")}
            </select>
            ${!isAudioLesson(lesson) ? `<button class="btn sm ${showVideoBox ? "active" : ""}" type="button" id="ddToggleVideo">${showVideoBox ? "🙈 Ẩn video" : "📺 Hiện video"}</button>` : ""}
          </div>
          <div class="ss-controls">
            <label class="pick-label"><input type="checkbox" id="ftShowViChk" ${ftShowVi ? "checked" : ""} /> Hiện nghĩa Việt</label>
            <label class="pick-label"><input type="checkbox" id="ftAutoScrollChk" ${ftAutoScroll ? "checked" : ""} /> Auto scroll</label>
            <button class="btn sm ${recState.status === "recording" ? "primary" : ""}" type="button" id="ftRecBtn">
              ${recState.status === "recording" ? `⏹ Dừng (${fmt(recState.seconds)})` : "🎙️ Shadowing"}
            </button>
            ${recState.status === "ready" ? `<button class="btn sm" type="button" id="ftPlayRecBtn">▶ Nghe lại</button>` : ""}
          </div>
        </div>

        <div class="ft-list">
          ${lesson.lines.map((l, i) => `
            <div class="ft-row ${i === lineIdx ? "active" : ""} ${st.dictationDone[l.id] ? "done" : ""}" data-ft-idx="${i}" data-ft-id="${esc(l.id)}">
              <div class="ft-top">
                <span>#${i + 1} · ${fmt(l.start)} · ${esc(l.speaker)}</span>
                <span style="display:flex;align-items:center;gap:8px">
                  <span>${st.dictationDone[l.id] ? "✅ Đã chép" : (ftRepeat && i === lineIdx ? "🔁 Đang lặp câu này" : "▶ Bấm để nghe")}</span>
                  <button class="btn sm ${ftRepeat && i === lineIdx ? "active" : ""}" type="button" data-ft-loop="${i}" title="Nghe lặp đúng câu này">🔁 Lặp câu này</button>
                </span>
              </div>
              <div class="ft-en">${esc(l.text)}</div>
              ${ftShowVi ? `<div class="ft-vi">${esc(l.vi)}</div>` : ""}
              ${(l.notes || []).map((n) => `
                <div class="dd-note-pill">${n.type === "speech" ? "🔗" : "📖"} <strong>${esc(n.phrase)}</strong> — ${esc(n.detail)}</div>
              `).join("")}
            </div>
          `).join("")}
        </div>
      </div>`;
  }

  // Shared CEFR filter, scope & dedupe helpers for Tabs 3, 4, 5
  const CEFR_LEVELS = ["A1", "A2", "B1", "B2"];
  const CEFR_RANK = { A1: 1, A2: 2, B1: 3, B2: 4 };
  const normRefKey = (s) => String(s || "").trim().toLowerCase().replace(/[?.!,…]+$/g, "").replace(/\s+/g, " ");

  function dedupeRefItems(items, textKey) {
    const map = new Map();
    items.forEach((it) => {
      const k = normRefKey(it[textKey]);
      if (!k) return;
      const shortTitle = (it._lessonTitle || "").split("—")[0].trim();
      const occ = { id: it._lessonId, short: shortTitle, time: it.time ?? 0, example: it.example || "" };
      if (!map.has(k)) {
        map.set(k, {
          ...it,
          _posList: it.pos ? [it.pos] : [],
          _lessons: [occ],
          _lessonIdSet: new Set([it._lessonId]),
        });
      } else {
        const cur = map.get(k);
        if ((CEFR_RANK[it.level] || 9) < (CEFR_RANK[cur.level] || 9)) cur.level = it.level;
        if (it.pos && !cur._posList.includes(it.pos)) cur._posList.push(it.pos);
        if (!cur._lessonIdSet.has(it._lessonId)) {
          cur._lessonIdSet.add(it._lessonId);
          cur._lessons.push(occ);
        }
      }
    });
    return [...map.values()].map((it) => ({
      ...it,
      pos: it._posList.join(" · "),
      _count: it._lessons.length,
    }));
  }

  function renderCefrBarHtml(tabKey, allItems, lesson) {
    const activeLvl = cefrFilterByTab[tabKey] || "all";
    const activeScope = scopeByTab[tabKey] || "lesson";
    const activeSort = sortByTab[tabKey];
    const countByLevel = { A1: 0, A2: 0, B1: 0, B2: 0 };
    allItems.forEach((it) => { if (countByLevel[it.level] !== undefined) countByLevel[it.level]++; });
    return `
      <div class="cefr-bar">
        <div class="filters">
          <button class="chip ${activeLvl === "all" ? "active" : ""}" type="button" data-cefr-filter="all">Tất cả (${allItems.length})</button>
          ${CEFR_LEVELS.map((lvl) => `
            <button class="chip ${activeLvl === lvl ? "active" : ""} ${countByLevel[lvl] === 0 ? "muted" : ""}" type="button" data-cefr-filter="${lvl}">
              ${lvl} (${countByLevel[lvl]})
            </button>
          `).join("")}
        </div>
        <div class="filters">
          <button class="chip ${activeScope === "lesson" ? "active" : ""}" type="button" data-ref-scope="lesson">Bài này</button>
          <button class="chip ${activeScope === "all" ? "active" : ""}" type="button" data-ref-scope="all">📚 Tất cả ${activeCourseLessons().length} bài</button>
          ${activeScope === "all" && activeSort !== undefined ? `
            <button class="chip ${activeSort === "freq" ? "active" : ""}" type="button" data-ref-sort="${activeSort === "freq" ? "order" : "freq"}" title="Sắp xếp theo số bài xuất hiện">
              ${activeSort === "freq" ? "🔥 Gặp nhiều nhất" : "↕️ Xếp theo tần suất"}
            </button>
          ` : ""}
          <button class="btn sm ${refRepeat ? "active" : ""}" type="button" id="refRepeatBtn" title="Khi BẬT, bấm ▶ hoặc 🔁 sẽ chỉ nghe lặp đúng 1 câu chứa từ đó trong file .mp3">🔁 Lặp 1 câu: ${refRepeat ? "BẬT" : "TẮT"}</button>
          <button class="btn sm" type="button" id="refStopBtn" style="display:${isPlaying ? "" : "none"}" title="Dừng phát audio">⏸ Dừng</button>
          ${!isAudioLesson(lesson) && activeScope === "lesson" ? `<button class="btn sm ${showVideoBox ? "active" : ""}" type="button" id="ddToggleVideo">${showVideoBox ? "🙈 Ẩn video" : "📺 Hiện video"}</button>` : ""}
        </div>
      </div>`;
  }

  function refAudioAttrs(item, lesson, activeScope) {
    const lid = item._lessonId || lesson.id;
    const sec = item.time ?? 0;
    const cross = activeScope === "all" && lid !== lesson.id;
    const playAttr = cross ? `data-jump-lesson="${esc(lid)}" data-jump-sec="${sec}"` : `data-jump-sec="${sec}"`;
    const loopAttr = cross ? `data-loop-lesson="${esc(lid)}" data-loop-sec="${sec}"` : `data-loop-sec="${sec}"`;
    const isThisLooping = Boolean(
      refRepeat && refLoopRange && refLoopRange.lessonId === lid
      && sec >= refLoopRange.start - 0.2 && sec <= refLoopRange.end + 0.2,
    );
    return { playAttr, loopAttr, isThisLooping };
  }

  // ---------- Tab 3: Từ vựng & Cụm từ (chia 2 bảng: Từ đơn & Cụm từ + nhãn & lọc CEFR + gộp trùng) ----------
  function renderVocabOnlyTab(body, lesson) {
    const activeLvl = cefrFilterByTab.vocab || "all";
    const activeScope = scopeByTab.vocab || "lesson";
    const activeSort = sortByTab.vocab || "order";
    const sourceLessons = activeScope === "all" ? activeCourseLessons() : [lesson];

    const rawVocab = [];
    const rawPhrases = [];
    sourceLessons.forEach((l) => {
      (l.vocab || []).forEach((v) => rawVocab.push({ ...v, level: v.level || l.level || "A1", _lessonId: l.id, _lessonTitle: l.title }));
      (l.phrases || []).forEach((p) => rawPhrases.push({ ...p, level: p.level || l.level || "A1", _lessonId: l.id, _lessonTitle: l.title }));
    });

    const allVocab = activeScope === "all" ? dedupeRefItems(rawVocab, "word") : rawVocab;
    const allPhrases = activeScope === "all" ? dedupeRefItems(rawPhrases, "phrase") : rawPhrases;

    const matchLvl = (it) => activeLvl === "all" || it.level === activeLvl;
    const sortList = (arr) => activeScope === "all" && activeSort === "freq"
      ? [...arr].sort((a, b) => (b._count || 1) - (a._count || 1))
      : arr;
    const vocabList = sortList(allVocab.filter(matchLvl));
    const phraseList = sortList(allPhrases.filter(matchLvl));

    const renderRows = (items, textKey) => items.map((v) => {
      const lvl = v.level || "A1";
      const cnt = v._count || 1;
      const moreOccs = activeScope === "all" && v._lessons && v._lessons.length > 1 ? v._lessons.slice(1) : [];
      const { playAttr, loopAttr, isThisLooping } = refAudioAttrs(v, lesson, activeScope);
      const oxEntry = OXFORD_AUDIO[String(v[textKey] || "").trim().toLowerCase()];
      const oxStem = (oxEntry && (oxEntry.uk || oxEntry.us || "").match(/\/([^/]+?)__(?:gb|us)_/))?.[1];
      const oxUrl = oxStem
        ? `https://www.oxfordlearnersdictionaries.com/definition/english/${encodeURIComponent(oxStem.replace(/_/g, "-"))}`
        : `https://www.oxfordlearnersdictionaries.com/search/english/?q=${encodeURIComponent(v[textKey])}`;
      return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
            <strong>${esc(v[textKey])}</strong>
            <span class="cefr-badge cefr-${esc(lvl)}">${esc(lvl)}</span>
            ${v.pos ? `<span class="pos-tag">${esc(v.pos)}</span>` : ""}
            ${activeScope === "all" && cnt > 1 ? `<span class="freq-badge" title="Xuất hiện trong ${cnt} bài">×${cnt} bài</span>` : ""}
          </div>
          <div class="ipa-pair">
            ${v.ipaUk ? `<button class="ipa-pill ipa-uk" type="button" data-ox-word="${esc(v[textKey])}" data-ox-acc="uk" ${v.time !== undefined ? `data-ox-sec="${v.time}"` : ""} ${activeScope === "all" && v._lessonId !== lesson.id ? `data-ox-lesson="${esc(v._lessonId)}"` : ""} title="Bấm để nghe ngay giọng Anh–Anh (Oxford UK)"><span class="acc">UK</span><span class="ipa">${esc(v.ipaUk)}</span></button>` : ""}
            ${v.ipa ? `<button class="ipa-pill ipa-us" type="button" data-ox-word="${esc(v[textKey])}" data-ox-acc="us" ${v.time !== undefined ? `data-ox-sec="${v.time}"` : ""} ${activeScope === "all" && v._lessonId !== lesson.id ? `data-ox-lesson="${esc(v._lessonId)}"` : ""} title="Bấm để nghe ngay giọng Anh–Mỹ (Oxford US)"><span class="acc">US</span><span class="ipa">${esc(v.ipa)}</span></button>` : ""}
          </div>
        </td>
        <td>${esc(v.meaning)}</td>
        <td style="color:var(--text-muted)">
          <div>${esc(v.example || "")}</div>
          ${activeScope === "all" ? `
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:3px">
              <span class="lesson-src-tag" style="margin-top:0">${esc(v._lessonTitle.split("—")[0].trim())}</span>
              ${moreOccs.length ? `
                <details class="occ-details">
                  <summary>+${moreOccs.length} bài khác</summary>
                  <div class="occ-list">
                    ${moreOccs.map((o) => `
                      <div class="occ-item">
                        <button class="lesson-src-tag occ-jump" type="button" data-jump-lesson="${esc(o.id)}" data-jump-sec="${o.time}" title="Nghe câu trong bài này">▶ ${esc(o.short)}</button>
                        <span>${esc(o.example)}</span>
                      </div>
                    `).join("")}
                  </div>
                </details>
              ` : ""}
            </div>
          ` : ""}
        </td>
        <td>
          <div style="display:flex;gap:5px">
            ${v.time !== undefined ? `<button class="btn sm" type="button" ${playAttr} title="${refRepeat ? "Nghe lặp câu này trong bài (.mp3)" : "Nghe từ câu này trong bài (.mp3)"}">▶</button>` : ""}
            ${v.time !== undefined ? `<button class="btn sm ${isThisLooping ? "active" : ""}" type="button" ${loopAttr} title="Nghe lặp đúng 1 câu này trong bài (.mp3)">🔁</button>` : ""}
            <a class="btn sm" href="${oxUrl}" target="_blank" rel="noopener noreferrer" title="Mở trên Oxford Learner's Dictionaries để nghe giọng chuẩn UK/US">Ox ↗</a>
          </div>
        </td>
      </tr>
    `;
    }).join("");

    body.innerHTML = `
      <div style="display:grid;gap:18px">
        ${renderCefrBarHtml("vocab", [...allVocab, ...allPhrases], lesson)}

        ${vocabList.length ? `
          <div class="ref-sec">
            <div class="ref-sec-title">📝 Từ đơn cốt lõi (${vocabList.length}${activeScope === "all" ? " từ duy nhất" : ""})</div>
            <div class="ref-table-wrap">
              <table class="ref-table">
                <thead>
                  <tr><th>Từ vựng, CEFR &amp; IPA (Oxford)</th><th>Nghĩa tiếng Việt</th><th>Câu trong bài</th><th>Nghe</th></tr>
                </thead>
                <tbody>${renderRows(vocabList, "word")}</tbody>
              </table>
            </div>
          </div>
        ` : ""}

        ${phraseList.length ? `
          <div class="ref-sec">
            <div class="ref-sec-title">🧩 Cụm từ tự nhiên (${phraseList.length}${activeScope === "all" ? " cụm duy nhất" : ""})</div>
            <div class="ref-table-wrap">
              <table class="ref-table">
                <thead>
                  <tr><th>Cụm từ, CEFR &amp; IPA (Oxford)</th><th>Nghĩa tiếng Việt</th><th>Câu trong bài</th><th>Nghe</th></tr>
                </thead>
                <tbody>${renderRows(phraseList, "phrase")}</tbody>
              </table>
            </div>
          </div>
        ` : ""}

        ${!vocabList.length && !phraseList.length ? `<p style="color:var(--text-muted)">Không có từ vựng hay cụm từ mức <strong>${esc(activeLvl)}</strong> trong phạm vi này. Thử chuyển sang <strong>📚 Tất cả ${LESSONS.length} bài</strong> hoặc chọn mức khác.</p>` : ""}
      </div>`;
  }

  // ---------- Tab 4: Nối âm & Nuốt âm (kèm nhãn & lọc CEFR + gộp trùng) ----------
  function renderLinkingTab(body, lesson) {
    const activeLvl = cefrFilterByTab.linking || "all";
    const activeScope = scopeByTab.linking || "lesson";
    const activeSort = sortByTab.linking || "order";
    const sourceLessons = activeScope === "all" ? activeCourseLessons() : [lesson];

    const rawLinking = [];
    sourceLessons.forEach((l) => {
      (l.troubleSpots || []).forEach((t) => rawLinking.push({ ...t, level: t.level || l.level || "A1", _lessonId: l.id, _lessonTitle: l.title }));
    });
    const allLinking = activeScope === "all" ? dedupeRefItems(rawLinking, "phrase") : rawLinking;
    const filtered = allLinking.filter((t) => activeLvl === "all" || t.level === activeLvl);
    const linkingList = activeScope === "all" && activeSort === "freq"
      ? [...filtered].sort((a, b) => (b._count || 1) - (a._count || 1))
      : filtered;

    body.innerHTML = `
      <div style="display:grid;gap:18px">
        ${renderCefrBarHtml("linking", allLinking, lesson)}

        <div class="ref-sec">
          <div class="ref-sec-title">🔗 Nối âm &amp; Nuốt âm (${linkingList.length}${activeScope === "all" ? " điểm duy nhất" : ""})</div>
          ${linkingList.length ? `
            <div class="ref-table-wrap">
              <table class="ref-table">
                <thead>
                  <tr><th>Cụm trong bài &amp; CEFR</th><th>Tai nghe thành</th><th>Giải thích</th><th>Nghe</th></tr>
                </thead>
                <tbody>
                  ${linkingList.map((t) => {
                    const lvl = t.level || "A1";
                    const cnt = t._count || 1;
                    const { playAttr, loopAttr, isThisLooping } = refAudioAttrs(t, lesson, activeScope);
                    return `
                    <tr>
                      <td>
                        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                          <strong>${esc(t.phrase)}</strong>
                          <span class="cefr-badge cefr-${esc(lvl)}">${esc(lvl)}</span>
                          ${activeScope === "all" && cnt > 1 ? `<span class="freq-badge" title="Xuất hiện trong ${cnt} bài">×${cnt} bài</span>` : ""}
                        </div>
                        ${activeScope === "all" ? `<span class="lesson-src-tag">${esc(t._lessonTitle.split("—")[0].trim())}</span>` : ""}
                      </td>
                      <td><span class="ipa">${esc(t.pronounced)}</span></td>
                      <td>${esc(t.explain)}</td>
                      <td>
                        <div style="display:flex;gap:5px">
                          <button class="btn sm" type="button" ${playAttr} title="${refRepeat ? "Nghe lặp câu này trong bài (.mp3)" : "Nghe từ câu này trong bài (.mp3)"}">▶ ${fmt(t.time)}</button>
                          <button class="btn sm ${isThisLooping ? "active" : ""}" type="button" ${loopAttr} title="Nghe lặp đúng 1 câu này trong bài (.mp3)">🔁</button>
                        </div>
                      </td>
                    </tr>`;
                  }).join("")}
                </tbody>
              </table>
            </div>
          ` : `<p style="color:var(--text-muted)">Không có điểm nối âm mức <strong>${esc(activeLvl)}</strong> trong phạm vi này. Thử chuyển sang <strong>📚 Tất cả ${LESSONS.length} bài</strong> hoặc chọn mức khác.</p>`}
        </div>
      </div>`;
  }

  // ---------- Tab 5: Mẫu câu áp dụng (kèm nhãn & lọc CEFR) ----------
  function renderPatternsTab(body, lesson) {
    preloadYouGlish();
    const activeLvl = cefrFilterByTab.patterns || "all";
    const activeScope = scopeByTab.patterns || "lesson";
    const sourceLessons = activeScope === "all" ? activeCourseLessons() : [lesson];

    const allChunks = [];
    sourceLessons.forEach((l) => {
      const lst = getLessonState(l);
      (l.chunks || []).forEach((c) => allChunks.push({
        ...c,
        level: c.level || l.level || "A1",
        _lessonId: l.id,
        _lessonTitle: l.title,
        _mastered: lst.masteredChunks.includes(c.id),
      }));
    });
    const chunksList = allChunks.filter((c) => activeLvl === "all" || c.level === activeLvl);
    const masteredCnt = chunksList.filter((c) => c._mastered).length;

    body.innerHTML = `
      <div style="display:grid;gap:18px">
        ${renderCefrBarHtml("patterns", allChunks, lesson)}

        <div class="ref-sec">
          <div class="ref-sec-title">⚡ Mẫu câu áp dụng — giữ khung xanh, thay phần vàng (${masteredCnt}/${chunksList.length} đã dùng được)</div>
          ${chunksList.length ? `
            <div class="patterns-grid">
              ${chunksList.map((c) => {
                const lvl = c.level || "A1";
                const mastered = c._mastered;
                const ygUrl = `https://youglish.com/pronounce/${encodeURIComponent(c.chunk.replace(/\[.*?\]/g, "").trim())}/english`;
                const { playAttr, loopAttr, isThisLooping } = refAudioAttrs(c, lesson, activeScope);
                return `<div class="pattern-card ${mastered ? "mastered" : ""}">
                  <div class="pat-head">
                    <div>
                      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                        <span class="pat-formula">${formatFormulaHtml(c.chunk)}</span>
                        <span class="cefr-badge cefr-${esc(lvl)}">${esc(lvl)}</span>
                        ${activeScope === "all" ? `<span class="lesson-src-tag" style="margin-top:0">${esc(c._lessonTitle.split("—")[0].trim())}</span>` : ""}
                      </div>
                      <div class="pat-meaning">${esc(c.meaning)}</div>
                    </div>
                    <label class="pick-label">
                      <input type="checkbox" data-master-chunk="${esc(c.id)}" data-master-lesson="${esc(c._lessonId)}" ${mastered ? "checked" : ""} />
                      ${mastered ? "Đã dùng được" : "Đánh dấu dùng được"}
                    </label>
                  </div>
                  ${c.nuance ? `<div class="pat-nuance">📌 ${esc(c.nuance)}</div>` : ""}
                  ${c.quote ? `<div class="pat-quote">
                    <span>🎬 <em>“${esc(c.quote)}”</em></span>
                    ${c.time !== undefined ? `
                      <div style="display:flex;gap:6px;flex-wrap:wrap">
                        <button class="btn sm" type="button" ${playAttr} title="${refRepeat ? "Nghe lặp câu này trong bài (.mp3)" : "Nghe từ câu này trong bài (.mp3)"}">▶ Nghe gốc (${fmt(c.time)})</button>
                        <button class="btn sm ${isThisLooping ? "active" : ""}" type="button" ${loopAttr} title="Nghe lặp đúng 1 câu này trong bài (.mp3)">🔁 Lặp câu</button>
                      </div>
                    ` : ""}
                  </div>` : ""}
                  ${(c.examples || []).map((ex) => {
                    const smart = smartYgQuery(ex, c.chunk);
                    return `
                    <div class="pat-ex-row">
                      <span>💼 ${esc(ex)}</span>
                      <button class="btn sm" type="button" data-yg-query="${esc(smart.q)}" data-yg-fallback="${esc(smart.fallback)}" title="Nghe người thật nói cụm '${esc(smart.q)}' ngay tại chỗ (YouGlish)">🎬 Nghe thật</button>
                    </div>`;
                  }).join("")}
                  <div style="display:flex;gap:8px;flex-wrap:wrap">
                    <button class="btn sm" type="button" data-yg-query="${esc(c.chunk.replace(/\[.*?\]/g, "").trim())}" title="Nghe nhiều người thật nói khung câu này ngay tại chỗ">🔍 YouGlish tại chỗ</button>
                    <a class="btn sm" href="${ygUrl}" target="_blank" rel="noopener">↗ Tab mới</a>
                  </div>
                </div>`;
              }).join("")}
            </div>
          ` : `<p style="color:var(--text-muted)">Không có mẫu câu mức <strong>${esc(activeLvl)}</strong> trong phạm vi này. Thử chuyển sang <strong>📚 Tất cả ${LESSONS.length} bài</strong> hoặc chọn mức khác.</p>`}
        </div>
      </div>`;
  }

  function renderAll() {
    renderSidebar();
    renderHeader();
    renderTabs();
    renderTabBody();
  }

  // ---------- Navigation & Events ----------
  function selectLesson(id) {
    if (!id || id === currentLessonId) return;
    pauseClip();
    clearAudioTimers();
    currentLessonId = id;
    const lesson = currentLesson();
    const st = getLessonState(lesson);
    const firstTodo = lesson ? lesson.lines.findIndex((l) => !st.dictationDone[l.id]) : 0;
    lineIdx = firstTodo >= 0 ? firstTodo : 0;
    const firstLine = lesson?.lines[lineIdx];
    typedVal = firstLine ? (st.dictationDrafts[firstLine.id] || "") : "";
    checkStatus = firstLine && st.dictationDone[firstLine.id] && cleanToken(typedVal) ? "correct" : "idle";
    matchedPrefix = 0;
    showFullAnswer = false;
    showJumpMenu = false;
    ["vocab", "linking", "patterns"].forEach((k) => {
      if (scopeByTab[k] === "lesson") cefrFilterByTab[k] = "all";
    });
    persistLast();
    ensureLoaded(lesson, false, lesson.start);
    closeMobileSidebar();
    renderAll();
  }

  function selectTab(tabId) {
    if (!VALID_TABS.has(tabId)) return;
    clearAudioTimers();
    currentTab = tabId;
    showJumpMenu = false;
    persistLast();
    renderTabs();
    renderTabBody();
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("show");
  }

  document.getElementById("menuBtn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
    document.getElementById("sidebarBackdrop").classList.toggle("show");
  });
  document.getElementById("sidebarBackdrop").addEventListener("click", closeMobileSidebar);
  document.getElementById("courseSwitch")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-course]");
    if (!btn || btn.dataset.course === courseMode) return;
    courseMode = btn.dataset.course;
    const pool = activeCourseLessons();
    if (pool.length && lessonCat(currentLesson()) !== courseMode) {
      selectLesson(pool[0].id);
    } else {
      renderAll();
    }
  });
  document.getElementById("searchInput").addEventListener("input", (e) => { searchQuery = e.target.value; renderSidebar(); });
  document.getElementById("filterChips").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    filterMode = btn.dataset.filter;
    document.querySelectorAll("#filterChips .chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderSidebar();
  });
  document.getElementById("levelChips").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-level]");
    if (!btn) return;
    levelMode = btn.dataset.level;
    document.querySelectorAll("#levelChips .chip").forEach((c) => c.classList.toggle("active", c === btn));
    renderSidebar();
  });
  document.getElementById("lessonList").addEventListener("click", (e) => {
    if (e.target.closest("#clearSearchBtn")) {
      searchQuery = ""; filterMode = "all"; levelMode = "all";
      document.getElementById("searchInput").value = "";
      document.querySelectorAll("#filterChips .chip").forEach((c) => c.classList.toggle("active", c.dataset.filter === "all"));
      document.querySelectorAll("#levelChips .chip").forEach((c) => c.classList.toggle("active", c.dataset.level === "all"));
      renderSidebar();
      return;
    }
    const btn = e.target.closest("[data-lesson]");
    if (btn) selectLesson(btn.dataset.lesson);
  });
  document.getElementById("lessonHeader").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-nav-lesson]");
    if (btn) selectLesson(btn.dataset.navLesson);
  });
  document.getElementById("ddTabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (btn) selectTab(btn.dataset.tab);
  });
  document.getElementById("ygCloseBtn")?.addEventListener("click", closeYouGlish);
  document.getElementById("ygStatus")?.addEventListener("click", (e) => {
    if (e.target.closest("#ygUseFallbackBtn") && ygFallbackQuery) {
      openYouGlish(ygFallbackQuery);
    }
  });

  document.getElementById("tabBody").addEventListener("click", (e) => {
    const lesson = currentLesson();
    if (!lesson) return;
    const st = getLessonState(lesson);

    // Common video toggle
    if (e.target.closest("#ddToggleVideo")) {
      showVideoBox = !showVideoBox;
      renderTabs();
      renderTabBody();
      return;
    }

    // Tab 1: Dictation
    if (e.target.closest("#ddPrev")) { moveToLine(lineIdx - 1, true); return; }
    if (e.target.closest("#ddNextNav")) { moveToLine(lineIdx + 1, true); return; }
    if (e.target.closest("#ddJumpToggle")) { showJumpMenu = !showJumpMenu; renderTabBody(); return; }
    const jumpItem = e.target.closest("[data-dd-jump]");
    if (jumpItem) { moveToLine(Number(jumpItem.dataset.ddJump), true); return; }
    if (e.target.closest("#ddSettingsBtn")) { showSettings = !showSettings; renderTabBody(); return; }
    if (e.target.closest("#ddPlayBtn")) {
      if (isPlaying) pauseClip();
      else playSentence(lineIdx, "sentence");
      return;
    }
    if (e.target.closest("#ddReplayBtn")) { playSentence(lineIdx, "sentence"); return; }
    if (e.target.closest("#ddRepeatBtn")) { repeatLine = !repeatLine; renderTabBody(); return; }
    if (e.target.closest("#ddCheckBtn")) { runDictationCheck(); return; }
    if (e.target.closest("#ddSkipBtn")) { skipDictationLine(); return; }
    if (e.target.closest("#ddNextDoneBtn")) {
      if (lineIdx < lesson.lines.length - 1) moveToLine(lineIdx + 1, true);
      else selectTab("vocab");
      return;
    }
    if (e.target.closest("#ddRecBtn") || e.target.closest("#ddRecDoneBtn") || e.target.closest("#ftRecBtn")) {
      pauseClip(); clearAudioTimers();
      if (window.Recorder) window.Recorder.toggle();
      return;
    }
    if (e.target.closest("#ddPlayRecBtn") || e.target.closest("#ftPlayRecBtn")) {
      pauseClip(); clearAudioTimers();
      if (window.Recorder) window.Recorder.play();
      return;
    }

    // Tab 2: Full Transcript
    if (e.target.closest("#ftPlayBtn")) {
      if (isPlaying) pauseClip();
      else playSentence(lineIdx, ftRepeat ? "sentence" : "full");
      return;
    }
    if (e.target.closest("#ftRepeatBtn")) {
      ftRepeat = !ftRepeat;
      playMode = ftRepeat ? "sentence" : "full";
      if (ftRepeat && isPlaying) {
        const curLine = currentLine(lesson);
        const t = getMediaTime(lesson);
        if (curLine && (t === null || t < curLine.start || t > curLine.end)) {
          seekMedia(lesson, curLine.start);
        }
      }
      renderTabBody();
      return;
    }
    const ftLoopBtn = e.target.closest("[data-ft-loop]");
    if (ftLoopBtn) {
      lineIdx = Number(ftLoopBtn.dataset.ftLoop);
      ftRepeat = true;
      playSentence(lineIdx, "sentence");
      renderTabBody();
      return;
    }
    const ftRow = e.target.closest("[data-ft-idx]");
    if (ftRow) {
      lineIdx = Number(ftRow.dataset.ftIdx);
      playSentence(lineIdx, ftRepeat ? "sentence" : "full");
      renderTabBody();
      return;
    }

    // Tabs 3-5: Vocab / Linking / Patterns
    const cf = e.target.closest("[data-cefr-filter]");
    if (cf && cefrFilterByTab[currentTab] !== undefined) {
      cefrFilterByTab[currentTab] = cf.dataset.cefrFilter;
      renderTabBody();
      return;
    }
    const rs = e.target.closest("[data-ref-scope]");
    if (rs && scopeByTab[currentTab] !== undefined) {
      scopeByTab[currentTab] = rs.dataset.refScope;
      renderTabBody();
      return;
    }
    const rsort = e.target.closest("[data-ref-sort]");
    if (rsort && sortByTab[currentTab] !== undefined) {
      sortByTab[currentTab] = rsort.dataset.refSort;
      renderTabBody();
      return;
    }
    if (e.target.closest("#refRepeatBtn")) {
      refRepeat = !refRepeat;
      if (refRepeat) {
        playMode = "sentence";
        const t = getMediaTime(lesson);
        const ln = findLineAtSec(lesson, t ?? 0);
        if (ln) refLoopRange = { lessonId: lesson.id, start: ln.start, end: ln.end };
      } else {
        playMode = "full";
        refLoopRange = null;
      }
      renderTabBody();
      return;
    }
    if (e.target.closest("#refStopBtn")) {
      pauseClip();
      return;
    }
    const oxBtn = e.target.closest("[data-ox-word]");
    if (oxBtn) {
      playOxfordWord(oxBtn.dataset.oxWord, oxBtn.dataset.oxAcc || "us", oxBtn.dataset.oxSec, oxBtn.dataset.oxLesson);
      return;
    }
    const ygBtn = e.target.closest("[data-yg-query]");
    if (ygBtn) {
      openYouGlish(ygBtn.dataset.ygQuery, ygBtn.dataset.ygFallback || "");
      return;
    }
    const loopSec = e.target.closest("[data-loop-sec]");
    if (loopSec) {
      const targetLessonId = loopSec.dataset.loopLesson || currentLessonId;
      const sec = Number(loopSec.dataset.loopSec);
      const sameLooping = isPlaying && refRepeat && refLoopRange && refLoopRange.lessonId === targetLessonId
        && sec >= refLoopRange.start - 0.2 && sec <= refLoopRange.end + 0.2;
      if (sameLooping) {
        pauseClip();
        return;
      }
      if (targetLessonId && targetLessonId !== currentLessonId) {
        selectLesson(targetLessonId);
      }
      refRepeat = true;
      const activeLesson = currentLesson();
      if (!isAudioLesson(activeLesson)) {
        showVideoBox = true;
        renderTabs();
      }
      playAtSecond(sec, true);
      renderTabBody();
      return;
    }
    const jumpSec = e.target.closest("[data-jump-sec]");
    if (jumpSec) {
      const targetLessonId = jumpSec.dataset.jumpLesson;
      const sec = Number(jumpSec.dataset.jumpSec);
      if (targetLessonId && targetLessonId !== currentLessonId) {
        selectLesson(targetLessonId);
      }
      const activeLesson = currentLesson();
      if (!isAudioLesson(activeLesson)) {
        showVideoBox = true;
        renderTabs();
      }
      playAtSecond(sec, false);
      if (refRepeat) renderTabBody();
      return;
    }
  });

  document.getElementById("tabBody").addEventListener("input", (e) => {
    if (e.target.id === "ddInput") {
      typedVal = e.target.value;
      const lesson = currentLesson();
      const line = currentLine(lesson);
      if (lesson && line) {
        getLessonState(lesson).dictationDrafts[line.id] = typedVal;
      }
    }
  });

  document.getElementById("tabBody").addEventListener("change", (e) => {
    const lesson = currentLesson();
    if (!lesson) return;
    const st = getLessonState(lesson);
    if (e.target.id === "ddSpeedSel" || e.target.id === "ftSpeedSel") setRate(Number(e.target.value));
    else if (e.target.id === "setAutoPlay") autoPlayOnMove = e.target.checked;
    else if (e.target.id === "setRepeat") { repeatLine = e.target.checked; renderTabBody(); }
    else if (e.target.id === "setMask") { maskVideo = e.target.checked; renderTabs(); }
    else if (e.target.id === "chkHintNow") { showHintNow = e.target.checked; renderTabBody(); }
    else if (e.target.id === "chkFullAns") { showFullAnswer = e.target.checked; renderTabBody(); }
    else if (e.target.id === "ftShowViChk") { ftShowVi = e.target.checked; renderTabBody(); }
    else if (e.target.id === "ftAutoScrollChk") ftAutoScroll = e.target.checked;
    else if (e.target.dataset.masterChunk) {
      const cid = e.target.dataset.masterChunk;
      const targetL = LESSONS.find((l) => l.id === e.target.dataset.masterLesson) || lesson;
      const targetSt = getLessonState(targetL);
      targetSt.masteredChunks = e.target.checked
        ? [...new Set([...targetSt.masteredChunks, cid])]
        : targetSt.masteredChunks.filter((x) => x !== cid);
      markTodayActive(); persistState(); renderTabBody();
    }
  });

  // DailyDictation-style fast keyboard controls!
  document.addEventListener("keydown", (e) => {
    const lesson = currentLesson();
    if (!lesson) return;
    const inTextarea = document.activeElement?.id === "ddInput";

    if (currentTab === "dictation") {
      if (e.key === "Tab" && inTextarea) {
        e.preventDefault();
        playSentence(lineIdx, "sentence");
        return;
      }
      if (e.key === "Control" && !e.shiftKey && !e.altKey && !e.metaKey) {
        playSentence(lineIdx, "sentence");
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && (inTextarea || checkStatus === "correct" || checkStatus === "skipped")) {
        e.preventDefault();
        if (checkStatus === "correct" || checkStatus === "skipped") {
          if (lineIdx < lesson.lines.length - 1) moveToLine(lineIdx + 1, true);
          else selectTab("vocab");
        } else {
          runDictationCheck();
        }
        return;
      }
    }

    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (e.key === "/") {
      e.preventDefault();
      const si = document.getElementById("searchInput");
      if (si) { si.focus(); si.select(); }
      return;
    }
    if (currentTab === "transcript") {
      if (e.code === "Space") {
        e.preventDefault();
        isPlaying ? pauseClip() : playSentence(lineIdx, ftRepeat ? "sentence" : "full");
      } else if (e.key === "ArrowDown" || e.key === "]") {
        e.preventDefault();
        moveToLine(lineIdx + 1, false);
        playSentence(lineIdx, ftRepeat ? "sentence" : "full");
      } else if (e.key === "ArrowUp" || e.key === "[") {
        e.preventDefault();
        moveToLine(lineIdx - 1, false);
        playSentence(lineIdx, ftRepeat ? "sentence" : "full");
      }
    } else if (currentTab === "vocab" || currentTab === "linking" || currentTab === "patterns") {
      if (e.code === "Space" && isPlaying) {
        e.preventDefault();
        pauseClip();
      }
    }
  });

  window.addEventListener("recorder:change", () => {
    if (currentTab === "dictation" || currentTab === "transcript") renderTabBody();
  });

  window.addEventListener("sync:applied", (e) => {
    const keys = e?.detail?.keys || [];
    if (!keys.includes(STATE_KEY) && !keys.includes(LAST_KEY)) return;
    allState = loadJSON(STATE_KEY, {});
    const lesson = currentLesson();
    if (lesson) {
      const st = getLessonState(lesson);
      const ln = currentLine(lesson);
      if (ln) {
        typedVal = st.dictationDrafts[ln.id] || "";
        checkStatus = st.dictationDone[ln.id] && cleanToken(typedVal) ? "correct" : "idle";
      }
    }
    renderAll();
  });

  // ---------- Boot ----------
  initTheme();
  if (location.protocol === "file:") document.getElementById("fileWarning").hidden = false;
  const firstLesson = currentLesson();
  if (firstLesson && firstLesson.lines.length) {
    const st = getLessonState(firstLesson);
    const firstTodo = firstLesson.lines.findIndex((l) => !st.dictationDone[l.id]);
    lineIdx = firstTodo >= 0 ? firstTodo : 0;
    const ln = firstLesson.lines[lineIdx];
    typedVal = st.dictationDrafts[ln.id] || "";
    checkStatus = st.dictationDone[ln.id] && cleanToken(typedVal) ? "correct" : "idle";
    if (isAudioLesson(firstLesson)) ensureAudioLoaded(firstLesson, false, ln.start);
  }
  renderAll();
  setupYouTubeAPI();
  startTick();
})();
