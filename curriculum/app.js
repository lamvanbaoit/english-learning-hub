(function () {
  const TOPICS = (window.CURRICULUM_TOPICS || []).slice().sort((a, b) => a.num - b.num);
  const PILLARS = window.CURRICULUM_PILLARS || [];
  const INTRO_MD = window.CURRICULUM_INTRO || "";
  const $ = (id) => document.getElementById(id);
  const content = $("content");

  if (!TOPICS.length) {
    content.innerHTML = `<div class="doc"><h2>Chưa có dữ liệu giáo trình</h2><p>Hãy chạy: <code>python3 curriculum/build.py</code></p></div>`;
    return;
  }

  // ---------- Helpers ----------
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  const esc = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const stripMd = (s) =>
    String(s || "")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/~~([^~]+)~~/g, "$1")
      .trim();

  const TOTAL_SITS = TOPICS.reduce((acc, t) => acc + t.situations.length, 0);
  TOPICS.forEach((t) => {
    t.search = norm(
      t.title + " " + t.enTitle + " " + t.situations.map((s) => s.title).join(" ") + " " + t.md
    );
  });

  // ---------- LocalStorage (đồng bộ qua shared/sync.js prefix curriculum_) ----------
  const LS_DONE = "curriculum_done_sits";
  const LS_FAV = "curriculum_favs";
  const LS_CUR = "curriculum_current";
  const LS_ACCENT = "curriculum_accent";

  const loadSet = (k) => {
    try {
      const a = JSON.parse(localStorage.getItem(k) || "[]");
      return new Set(Array.isArray(a) ? a : []);
    } catch {
      return new Set();
    }
  };
  const saveSet = (k, s) => {
    try { localStorage.setItem(k, JSON.stringify([...s])); } catch {}
  };

  let doneSits = loadSet(LS_DONE);
  let favs = loadSet(LS_FAV);
  let accent = localStorage.getItem(LS_ACCENT) || "en-US";
  let curPillar = "all";
  let curFilter = "all";
  let query = "";
  let currentId = localStorage.getItem(LS_CUR) || "roadmap";
  let hideEn = false;

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1900);
  }

  // ---------- Speech (TTS) & Full Dialogue Player ----------
  let activePlayBtn = null;
  let playCancelled = false;

  function stopPlayback() {
    playCancelled = true;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    if (activePlayBtn) {
      activePlayBtn.textContent = "▶️ Nghe cả đoạn hội thoại";
      activePlayBtn.classList.remove("on");
      activePlayBtn = null;
    }
    document.querySelectorAll(".dialogue-list li.speaking").forEach((el) => el.classList.remove("speaking"));
  }

  function pickVoice(slot) {
    if (!("speechSynthesis" in window)) return null;
    const all = speechSynthesis.getVoices() || [];
    const target = accent.toLowerCase();
    const matched = all.filter((v) => (v.lang || "").toLowerCase().replace("_", "-").startsWith(target));
    if (!matched.length) return null;
    return matched[slot % matched.length];
  }

  function say(text, voiceSlot) {
    if (!("speechSynthesis" in window)) {
      toast("Trình duyệt không hỗ trợ đọc giọng nói.");
      return;
    }
    stopPlayback();
    const clean = stripMd(text).replace(/\s*\/\s*/g, ", ").replace(/\[[^\]]+\]/g, "").trim();
    if (!clean) return;
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = accent;
    u.rate = 0.94;
    if (typeof voiceSlot === "number") {
      const v = pickVoice(voiceSlot);
      if (v) u.voice = v;
    }
    speechSynthesis.speak(u);
  }

  function playDialogue(btn) {
    if (!("speechSynthesis" in window)) {
      toast("Trình duyệt không hỗ trợ đọc giọng nói.");
      return;
    }
    if (activePlayBtn === btn) {
      stopPlayback();
      return;
    }
    stopPlayback();
    const box = btn.closest(".dialogue-block");
    if (!box) return;
    const rows = [...box.querySelectorAll("li")].map((li, idx) => {
      const b = li.querySelector("[data-say]");
      return b ? { li, text: b.dataset.say, slot: idx % 2 } : null;
    }).filter(Boolean);
    if (!rows.length) return;

    playCancelled = false;
    activePlayBtn = btn;
    btn.textContent = "⏹️ Dừng nghe";
    btn.classList.add("on");

    let idx = 0;
    function next() {
      if (playCancelled || idx >= rows.length) {
        stopPlayback();
        return;
      }
      const item = rows[idx++];
      document.querySelectorAll(".dialogue-list li.speaking").forEach((el) => el.classList.remove("speaking"));
      item.li.classList.add("speaking");
      item.li.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const u = new SpeechSynthesisUtterance(item.text);
      u.lang = accent;
      u.rate = 0.94;
      const v = pickVoice(item.slot);
      if (v) u.voice = v;
      u.onend = () => {
        if (!playCancelled) setTimeout(next, 500);
      };
      u.onerror = () => stopPlayback();
      speechSynthesis.speak(u);
    }
    next();
  }

  function updateAccentBtn() {
    $("accentBtn").textContent = accent === "en-GB" ? "🇬🇧 UK" : "🇺🇸 US";
  }

  // ---------- Markdown Renderer ----------
  function inline(s) {
    s = esc(s);
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (_, c) => {
      codes.push(c);
      return `\u0000${codes.length - 1}\u0000`;
    });
    s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/~~(.+?)~~/g, "<del>$1</del>");
    s = s.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
    return s;
  }

  const VN_CHAR_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

  function extractDialogueEnglish(raw) {
    // Bỏ tên người nói: **A (vai):**
    let s = raw.replace(/^\*\*[^*]+:\*\*\s*/, "");
    // Bỏ toàn bộ đoạn chú thích / bản dịch tiếng Việt nằm trong *(...)* (kể cả có ngoặc đơn lồng nhau bên trong)
    let out = "";
    let i = 0;
    while (i < s.length) {
      if (s[i] === "*" && s[i + 1] === "(") {
        let depth = 1;
        let j = i + 2;
        while (j < s.length && depth > 0) {
          if (s[j] === "(") depth++;
          else if (s[j] === ")") depth--;
          j++;
        }
        const closeStar = s[j] === "*" ? j + 1 : j;
        const inner = s.slice(i + 2, j - 1);
        // Nếu là chú thích diễn xuất hoặc bản dịch tiếng Việt -> lược bỏ khỏi lời đọc tiếng Anh
        if (VN_CHAR_RE.test(inner) || closeStar >= s.trimEnd().length) {
          i = closeStar;
          continue;
        }
      }
      out += s[i++];
    }
    // Dọn dấu gạch ngang thừa nếu trước đó có chú thích giữa câu (VD: "— *(tiếng rè)* ...")
    out = out.replace(/\s+[—–-]\s+\.\.\./g, " ").replace(/\s{2,}/g, " ").trim();
    return stripMd(out);
  }

  function renderDrillItem(raw) {
    const idx = raw.indexOf("→");
    if (idx === -1) return inline(raw);
    const vi = raw.slice(0, idx).trim();
    const en = raw.slice(idx + 1).trim();
    const enClean = stripMd(en);
    return `<span class="q">${inline(vi)}</span><span class="arrow">→</span><span class="answer" title="Bấm để hiện/ẩn">${inline(en)}</span><button class="say-btn" type="button" data-say="${esc(enClean)}" title="Nghe câu mẫu">🔊</button>`;
  }

  function renderDialogueItem(raw) {
    const enClean = extractDialogueEnglish(raw);
    const btn = enClean && /[A-Za-z]{2,}/.test(enClean)
      ? `<button class="say-btn" type="button" data-say="${esc(enClean)}" title="Nghe lượt thoại">🔊</button>`
      : "";
    return inline(raw) + btn;
  }

  const isTopItem = (l, ordered) => (ordered ? /^\d+\.\s/.test(l) : /^[-*]\s/.test(l));
  const isSubItem = (l) => /^\s+(?:[-*]|\d+\.)\s/.test(l);

  function parseList(lines, i, mode) {
    const ordered = /^\d+\./.test(lines[i]);
    const start = ordered ? parseInt(lines[i], 10) : 1;
    const items = [];
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim()) {
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && (isTopItem(lines[j], ordered) || isSubItem(lines[j]))) {
          i = j;
          continue;
        }
        break;
      }
      let m;
      if (isTopItem(l, ordered)) {
        m = l.match(/^(?:\d+\.|[-*])\s+(.*)$/);
        items.push({ h: m[1], subs: [] });
        i++;
        continue;
      }
      if (isSubItem(l) && items.length) {
        m = l.match(/^\s+(?:[-*]|\d+\.)\s+(.*)$/);
        items[items.length - 1].subs.push(m[1]);
        i++;
        continue;
      }
      if (/^\s+\S/.test(l) && items.length) {
        const last = items[items.length - 1];
        if (last.subs.length) last.subs[last.subs.length - 1] += " " + l.trim();
        else last.h += " " + l.trim();
        i++;
        continue;
      }
      break;
    }
    const tag = ordered ? "ol" : "ul";
    let html = `<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}>`;
    items.forEach((it) => {
      let inner;
      if (mode === "drill") inner = renderDrillItem(it.h);
      else if (mode === "dialogue") inner = renderDialogueItem(it.h);
      else if (/^\[ \]\s+/.test(it.h)) inner = `<span class="chk-box">☐</span> ` + inline(it.h.slice(4));
      else if (/^\[x\]\s+/i.test(it.h)) inner = `<span class="chk-box">☑</span> ` + inline(it.h.slice(4));
      else inner = inline(it.h);
      html += "<li>" + inner;
      if (it.subs.length) {
        html += "<ul>" + it.subs.map((s) => {
          const phraseMatch = s.match(/^\*\*`([^`]+)`\*\*/);
          const speakBtn = phraseMatch
            ? `<button class="say-btn" type="button" data-say="${esc(phraseMatch[1])}" title="Nghe cụm từ">🔊</button>`
            : "";
          return `<li>${inline(s)}${speakBtn}</li>`;
        }).join("") + "</ul>";
      }
      html += "</li>";
    });
    html += `</${tag}>`;
    if (mode === "drill") html = `<div class="drill-section">${html}</div>`;
    else if (mode === "dialogue") {
      html = `<div class="dialogue-block"><div class="dialogue-bar"><button class="btn play-dlg-btn" type="button" data-play-dialogue="1">▶️ Nghe cả đoạn hội thoại</button></div><div class="dialogue-list">${html}</div></div>`;
    }
    return { html, i };
  }

  function splitRow(line) {
    return line
      .trim()
      .replace(/\\\|/g, "\u0001")
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.replace(/\u0001/g, "|").trim());
  }

  function renderMarkdown(src) {
    const lines = src.replace(/\r/g, "").split("\n");
    let html = "";
    let i = 0;
    let mode = "normal"; // normal | drill | dialogue

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      let m;
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
        const lvl = m[1].length;
        const text = m[2].trim();
        if (lvl <= 2) mode = "normal";
        else if (lvl === 3) {
          if (/Bảng nhẩm/.test(text)) mode = "drill";
          else if (/Hội thoại mẫu/.test(text)) mode = "dialogue";
          else mode = "normal";
        }

        const sitMatch = lvl === 2 && text.match(/^Tình huống\s+(\d+\.\d+):\s*(.+)$/);
        if (sitMatch) {
          const sitId = "sit-" + sitMatch[1].replace(".", "-");
          const isDone = doneSits.has(sitId);
          html += `<div class="sit-heading ${isDone ? "is-done" : ""}" id="${sitId}">
            <h2>${inline(text)}</h2>
            <button class="btn sit-done-btn ${isDone ? "on" : ""}" type="button" data-sit-done="${sitId}">${isDone ? "✅ Đã thuộc" : "⚪ Đánh dấu xong"}</button>
          </div>`;
        } else {
          html += `<h${lvl}>${inline(text)}</h${lvl}>`;
        }
        i++;
        continue;
      }

      if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
        html += "<hr>";
        i++;
        continue;
      }

      if (/^\s*>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, "").trim());
          i++;
        }
        html += `<blockquote>${buf.filter(Boolean).map(inline).join("<br>")}</blockquote>`;
        continue;
      }

      if (/^\s*\|/.test(line)) {
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          rows.push(lines[i]);
          i++;
        }
        let t = `<div class="table-wrap"><table>`;
        rows.forEach((r, idx) => {
          if (/^\s*\|?\s*:?-{2,}/.test(r)) return;
          const cells = splitRow(r);
          const tag = idx === 0 ? "th" : "td";
          t += "<tr>" + cells.map((c) => `<${tag}>${inline(c).replace(/&lt;br&gt;/g, "<br>")}</${tag}>`).join("") + "</tr>";
        });
        html += t + "</table></div>";
        continue;
      }

      if (/^\d+\.\s/.test(line) || /^[-*]\s/.test(line)) {
        const r = parseList(lines, i, mode);
        html += r.html;
        i = r.i;
        continue;
      }

      const buf = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,4}\s|\s*>|\s*\||\d+\.\s|[-*]\s|\s*-{3,}\s*$)/.test(lines[i])
      ) {
        buf.push(lines[i].trim());
        i++;
      }
      if (buf.length) html += `<p>${buf.map(inline).join("<br>")}</p>`;
      else i++;
    }
    return html;
  }

  // ---------- Progress & Filtering ----------
  function topicDoneCount(t) {
    return t.situations.filter((s) => doneSits.has(s.id)).length;
  }
  function isTopicDone(t) {
    return t.situations.length > 0 && topicDoneCount(t) === t.situations.length;
  }

  function updateProgress() {
    const doneCount = TOPICS.reduce((acc, t) => acc + topicDoneCount(t), 0);
    const pct = TOTAL_SITS ? Math.round((doneCount / TOTAL_SITS) * 100) : 0;
    $("progressFill").style.width = pct + "%";
    $("progressText").textContent = `${doneCount}/${TOTAL_SITS} tình huống (${pct}%)`;
    $("countBadge").textContent = `${TOPICS.length} chủ đề · ${TOTAL_SITS} tình huống`;
  }

  function filteredTopics() {
    const q = norm(query.trim());
    return TOPICS.filter((t) => {
      if (curPillar !== "all" && t.pillar !== curPillar) return false;
      if (curFilter === "done" && !isTopicDone(t)) return false;
      if (curFilter === "todo" && isTopicDone(t)) return false;
      if (curFilter === "fav" && !favs.has(t.id)) return false;
      if (q && !t.search.includes(q)) return false;
      return true;
    });
  }

  function renderSidebar() {
    const list = filteredTopics();
    const q = norm(query.trim());
    const byPillar = new Map();
    PILLARS.forEach((p) => byPillar.set(p.id, []));
    list.forEach((t) => {
      if (!byPillar.has(t.pillar)) byPillar.set(t.pillar, []);
      byPillar.get(t.pillar).push(t);
    });

    let html = "";
    PILLARS.forEach((p) => {
      const items = byPillar.get(p.id) || [];
      if (!items.length) return;
      html += `<div class="list-group-hdr">${p.icon} ${esc(p.label)}<span>${items.length}</span></div>`;
      items.forEach((t) => {
        const dc = topicDoneCount(t);
        const tot = t.situations.length;
        const active = currentId === t.id;
        const star = favs.has(t.id) ? "⭐ " : "";
        html += `<button class="item ${active ? "active" : ""}" type="button" data-topic="${t.id}">
          <span class="ico">${t.icon}</span>
          <span class="body">
            <div class="t">${star}${String(t.num).padStart(2, "0")}. ${esc(t.title)}</div>
            <div class="sub">${esc(t.enTitle)} · ${esc(t.level)}</div>
          </span>
          <span class="cnt ${dc === tot && tot > 0 ? "full" : ""}">${dc}/${tot}</span>
        </button>`;
        if (q.length >= 2) {
          const matchedSits = t.situations.filter((s) => norm(s.title).includes(q));
          if (matchedSits.length) {
            html += `<div class="sit-matches">${matchedSits.map((s) =>
              `<button class="sit-match" type="button" data-jump-topic="${t.id}" data-jump-sit="${s.id}">↳ ${esc(s.code)}: ${esc(s.title)}</button>`
            ).join("")}</div>`;
          }
        }
      });
    });

    $("list").innerHTML = html || `<div style="padding:18px;color:var(--muted);text-align:center;font-size:0.86rem">Không tìm thấy chủ đề phù hợp.</div>`;
    updateProgress();
  }

  function renderRoadmap() {
    stopPlayback();
    currentId = "roadmap";
    localStorage.setItem(LS_CUR, "roadmap");
    $("roadmapBtn").classList.add("active");
    $("tocSelect").hidden = true;
    $("hideEnBtn").hidden = true;
    $("favBtn").hidden = true;
    $("doneAllBtn").hidden = true;

    let cardsHtml = "";
    PILLARS.forEach((p) => {
      const items = TOPICS.filter((t) => t.pillar === p.id);
      cardsHtml += `<h2>${p.icon} ${esc(p.label)} (${items.length} chủ đề · ${items.reduce((a, t) => a + t.situations.length, 0)} tình huống)</h2>`;
      cardsHtml += `<p style="color:var(--muted);margin-bottom:8px">${esc(p.desc)}</p>`;
      cardsHtml += `<div class="roadmap-grid">${items.map((t) => {
        const dc = topicDoneCount(t);
        const tot = t.situations.length;
        return `<button class="topic-card" type="button" data-topic="${t.id}">
          <div class="head"><span style="font-size:1.25rem">${t.icon}</span><span class="pill ${dc === tot && tot ? "ok" : ""}">${dc}/${tot} tình huống</span></div>
          <div class="ttl">${String(t.num).padStart(2, "0")}. ${esc(t.title)}</div>
          <div class="en">${esc(t.enTitle)}</div>
          <div class="meta"><span class="pill">${esc(t.level)}</span><span class="pill">${t.drillCount} phản xạ</span></div>
        </button>`;
      }).join("")}</div>`;
    });

    content.innerHTML = `<div class="doc">${renderMarkdown(INTRO_MD)}<hr>${cardsHtml}</div>`;
    content.scrollTop = 0;
    renderSidebar();
  }

  function renderTopic(id, jumpSitId) {
    stopPlayback();
    const t = TOPICS.find((x) => x.id === id);
    if (!t) { renderRoadmap(); return; }
    currentId = t.id;
    localStorage.setItem(LS_CUR, t.id);
    if (location.hash !== "#" + t.id && !jumpSitId) {
      history.replaceState(null, "", "#" + t.id);
    }

    $("roadmapBtn").classList.remove("active");
    const toc = $("tocSelect");
    toc.hidden = false;
    toc.innerHTML = `<option value="">📑 Nhảy tới tình huống (${t.situations.length})…</option>` +
      t.situations.map((s) => `<option value="${s.id}">${doneSits.has(s.id) ? "✅ " : ""}${esc(s.code)} · ${esc(s.title)}</option>`).join("");

    $("hideEnBtn").hidden = false;
    $("hideEnBtn").classList.toggle("on", hideEn);
    $("favBtn").hidden = false;
    $("favBtn").textContent = favs.has(t.id) ? "★ Yêu thích" : "☆ Yêu thích";
    $("favBtn").classList.toggle("fav-on", favs.has(t.id));

    const allDone = isTopicDone(t);
    $("doneAllBtn").hidden = false;
    $("doneAllBtn").textContent = allDone ? "✅ Đã xong chủ đề" : "⚪ Xong cả 5 tình huống";
    $("doneAllBtn").classList.toggle("on", allDone);

    content.innerHTML = `<div class="doc">${renderMarkdown(t.md)}</div>`;
    renderSidebar();

    if (jumpSitId) {
      const target = document.getElementById(jumpSitId);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      content.scrollTop = 0;
    }
  }

  function stepTopic(delta) {
    const list = filteredTopics();
    if (!list.length) return;
    const idx = list.findIndex((t) => t.id === currentId);
    const next = idx < 0 ? (delta > 0 ? 0 : list.length - 1) : (idx + delta + list.length) % list.length;
    renderTopic(list[next].id);
  }

  // ---------- Theme ----------
  const root = document.documentElement;
  function applyTheme(t) { if (t) root.dataset.theme = t; else delete root.dataset.theme; }
  try {
    const savedTheme = JSON.parse(localStorage.getItem("hub:theme") || "null");
    applyTheme(savedTheme);
  } catch {}
  $("themeBtn").onclick = () => {
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    applyTheme(next);
    try { localStorage.setItem("hub:theme", JSON.stringify(next)); } catch {}
  };

  // ---------- Events ----------
  $("accentBtn").onclick = () => {
    accent = accent === "en-US" ? "en-GB" : "en-US";
    localStorage.setItem(LS_ACCENT, accent);
    updateAccentBtn();
    toast(accent === "en-GB" ? "Đã chuyển giọng Anh-Anh (UK)" : "Đã chuyển giọng Anh-Mỹ (US)");
  };

  $("menuBtn").onclick = () => document.body.classList.toggle("menu-open");
  $("sidebarBackdrop").onclick = () => document.body.classList.remove("menu-open");

  $("roadmapBtn").onclick = () => {
    document.body.classList.remove("menu-open");
    history.replaceState(null, "", "#roadmap");
    renderRoadmap();
  };
  $("prevBtn").onclick = () => stepTopic(-1);
  $("nextBtn").onclick = () => stepTopic(1);

  $("tocSelect").onchange = (e) => {
    const sid = e.target.value;
    if (!sid) return;
    const el = document.getElementById(sid);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    e.target.value = "";
  };

  $("hideEnBtn").onclick = () => {
    hideEn = !hideEn;
    document.body.classList.toggle("hide-en", hideEn);
    $("hideEnBtn").classList.toggle("on", hideEn);
    toast(hideEn ? "Đã ẩn đáp án EN — bấm vào câu để hé lộ" : "Đã hiện tất cả đáp án EN");
  };

  $("favBtn").onclick = () => {
    if (currentId === "roadmap") return;
    if (favs.has(currentId)) favs.delete(currentId);
    else favs.add(currentId);
    saveSet(LS_FAV, favs);
    renderTopic(currentId);
  };

  $("doneAllBtn").onclick = () => {
    const t = TOPICS.find((x) => x.id === currentId);
    if (!t) return;
    const mark = !isTopicDone(t);
    t.situations.forEach((s) => (mark ? doneSits.add(s.id) : doneSits.delete(s.id)));
    saveSet(LS_DONE, doneSits);
    toast(mark ? `Đã đánh dấu xong Chủ đề ${t.num}` : `Đã bỏ đánh dấu Chủ đề ${t.num}`);
    renderTopic(t.id);
  };

  $("pillarSwitch").onclick = (e) => {
    const btn = e.target.closest("[data-pillar]");
    if (!btn) return;
    curPillar = btn.dataset.pillar;
    $("pillarSwitch").querySelectorAll(".pillar-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderSidebar();
  };

  $("statusFilters").onclick = (e) => {
    const btn = e.target.closest("[data-filter]");
    if (!btn) return;
    curFilter = btn.dataset.filter;
    $("statusFilters").querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", b === btn));
    renderSidebar();
  };

  $("search").addEventListener("input", (e) => {
    query = e.target.value;
    renderSidebar();
  });

  document.addEventListener("click", (e) => {
    const playBtn = e.target.closest("[data-play-dialogue]");
    if (playBtn) { playDialogue(playBtn); return; }

    const sayBtn = e.target.closest("[data-say]");
    if (sayBtn) { say(sayBtn.dataset.say); return; }

    const sitDoneBtn = e.target.closest("[data-sit-done]");
    if (sitDoneBtn) {
      const sid = sitDoneBtn.dataset.sitDone;
      const nowDone = !doneSits.has(sid);
      if (nowDone) doneSits.add(sid);
      else doneSits.delete(sid);
      saveSet(LS_DONE, doneSits);
      const wrap = sitDoneBtn.closest(".sit-heading");
      if (wrap) wrap.classList.toggle("is-done", nowDone);
      sitDoneBtn.classList.toggle("on", nowDone);
      sitDoneBtn.textContent = nowDone ? "✅ Đã thuộc" : "⚪ Đánh dấu xong";
      const t = TOPICS.find((x) => x.id === currentId);
      if (t) {
        const allDone = isTopicDone(t);
        $("doneAllBtn").textContent = allDone ? "✅ Đã xong chủ đề" : "⚪ Xong cả 5 tình huống";
        $("doneAllBtn").classList.toggle("on", allDone);
      }
      renderSidebar();
      toast(nowDone ? "Đã hoàn thành tình huống!" : "Đã bỏ đánh dấu tình huống");
      return;
    }

    const ans = e.target.closest(".drill-section .answer");
    if (ans && hideEn) { ans.classList.toggle("revealed"); return; }

    const jumpBtn = e.target.closest("[data-jump-topic]");
    if (jumpBtn) {
      document.body.classList.remove("menu-open");
      renderTopic(jumpBtn.dataset.jumpTopic, jumpBtn.dataset.jumpSit);
      return;
    }

    const topicBtn = e.target.closest("[data-topic]");
    if (topicBtn) {
      document.body.classList.remove("menu-open");
      renderTopic(topicBtn.dataset.topic);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") {
      if (e.key === "Escape") { e.target.value = ""; query = ""; e.target.blur(); renderSidebar(); }
      return;
    }
    if (e.key === "/") { e.preventDefault(); $("search").focus(); }
    else if (e.key === "ArrowLeft") stepTopic(-1);
    else if (e.key === "ArrowRight") stepTopic(1);
  });

  window.addEventListener("sync:applied", () => {
    doneSits = loadSet(LS_DONE);
    favs = loadSet(LS_FAV);
    if (currentId === "roadmap") renderRoadmap();
    else renderTopic(currentId);
  });

  // ---------- Init ----------
  updateAccentBtn();
  const hash = (location.hash || "").slice(1);
  if (hash && hash !== "roadmap" && TOPICS.some((t) => t.id === hash)) {
    renderTopic(hash);
  } else if (hash === "roadmap") {
    renderRoadmap();
  } else if (currentId && currentId !== "roadmap" && TOPICS.some((t) => t.id === currentId)) {
    renderTopic(currentId);
  } else {
    renderRoadmap();
  }
})();
