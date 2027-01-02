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

  const VN_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
  const SKIP_TOKENS = new Set([
    "US", "UK", "AU", "EU", "VN", "IT", "PM", "PMs", "HR", "AI", "UI", "UX", "QA", "PR", "QR",
    "SIM", "eSIM", "ID", "PIN", "OTP", "2FA", "SMS", "GPS", "ETA", "VIP", "CEO", "VP", "IC",
    "ROI", "KPI", "OKR", "SLA", "API", "APIs", "URL", "PDF", "FAQ", "DMV", "NHS", "GP", "ER",
    "ICU", "ATM", "IBAN", "SWIFT", "APR", "VAT", "GST", "BST", "GMT", "UTC", "EST", "PST",
    "NYC", "AFL", "NRL", "NBA", "NFL", "TV", "BBQ", "BYOB", "RSVP", "BLUF", "SBI", "STAR",
    "OK", "A1", "A2", "B1", "B2", "C1", "C2", "US/UK", "UK/US", "A1–B1", "A1–B2", "A2–B2",
    "A2–C1", "B1–B2", "B1–C1", "B2–C1", "1-on-1", "1-on-1s", "401(k)", "Q&A", "Wi-Fi", "Zoom",
    "Slack", "Teams", "LinkedIn", "Netflix", "YouTube", "Google", "Apple", "Uber", "Grab",
  ]);

  function isEnglishText(raw) {
    const s = String(raw || "").trim();
    if (!s || VN_RE.test(s)) return false;
    if (!/[A-Za-z]{2,}/.test(s)) return false;
    const stripped = s.replace(/^[("'“‘[\s]+|[)"'”’\].,!?;:\s]+$/g, "");
    if (!stripped || SKIP_TOKENS.has(stripped)) return false;
    // Bỏ qua chuỗi chỉ là mã ngắn kiểu 2–3 ký tự viết hoa (VD: "A/B", "US/AU")
    if (/^[A-Z0-9/–-]{1,6}$/.test(stripped)) return false;
    return true;
  }

  const wrapEn = (html, extraClass) =>
    `<span class="en-blur${extraClass ? " " + extraClass : ""}" title="Bấm để hiện/ẩn">${html}</span>`;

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
  const LS_HIDE_EN = "curriculum_hide_en";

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
  let curPillar = "all";
  let curFilter = "all";
  let query = "";
  let currentId = localStorage.getItem(LS_CUR) || "roadmap";
  let hideEn = localStorage.getItem(LS_HIDE_EN) === "1";

  function applyHideEn() {
    document.body.classList.toggle("hide-en", hideEn);
    const btn = $("hideEnBtn");
    if (btn) {
      btn.classList.toggle("on", hideEn);
      btn.textContent = hideEn ? "👁️ Hiện tiếng Anh" : "🙈 Ẩn tiếng Anh";
    }
  }

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1900);
  }

  // ---------- Markdown Renderer ----------
  // blurInlineEn = true -> tự động bọc mọi cụm tiếng Anh trong backtick, ngoặc kép, in nghiêng, in đậm thuần EN
  function inline(s, blurInlineEn = false) {
    const raw = String(s || "");
    const slots = [];
    const putSlot = (html) => {
      slots.push(html);
      return `\u0000${slots.length - 1}\u0000`;
    };

    // 1. Bảo vệ & bọc inline code (`...`)
    let tmp = raw.replace(/`([^`]+)`/g, (_, c) => {
      const codeHtml = `<code>${esc(c)}</code>`;
      return putSlot(blurInlineEn && isEnglishText(c) ? wrapEn(codeHtml) : codeHtml);
    });

    tmp = esc(tmp);

    // 2. Bold (**...**)
    tmp = tmp.replace(/\*\*(.+?)\*\*/g, (_, inner) => {
      const plain = inner.replace(/\u0000\d+\u0000/g, "");
      if (blurInlineEn && !inner.includes("\u0000")) {
        if (isEnglishText(plain)) {
          return putSlot(wrapEn(`<strong>${inner}</strong>`));
        }
        // Dạng: **This dish is very salty! (khi ý muốn khen đậm đà)**
        const pm = inner.match(/^(.+?)\s*(\([^()]*\))\s*$/);
        if (pm && VN_RE.test(pm[2]) && isEnglishText(pm[1])) {
          return putSlot(`${wrapEn(`<strong>${pm[1]}</strong>`)} <strong>${pm[2]}</strong>`);
        }
      }
      return `<strong>${inner}</strong>`;
    });

    // 3. Strikethrough
    tmp = tmp.replace(/~~(.+?)~~/g, "<del>$1</del>");

    // 4. Italic (*...*)
    tmp = tmp.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, (_, pre, inner) => {
      const plain = inner.replace(/<[^>]+>|\u0000\d+\u0000/g, "");
      if (blurInlineEn && !inner.includes("\u0000") && !inner.includes("en-blur") && isEnglishText(plain)) {
        return pre + putSlot(wrapEn(`<em>${inner}</em>`));
      }
      return `${pre}<em>${inner}</em>`;
    });

    // 5. Cụm tiếng Anh nằm trong dấu ngoặc kép ("...") chưa được bọc
    if (blurInlineEn) {
      tmp = tmp.replace(/&quot;([^&]{2,}?)&quot;/g, (full, inner) => {
        const plain = inner.replace(/<[^>]+>|\u0000\d+\u0000|\[[^\]]*\]/g, "");
        if (!inner.includes("\u0000") && !inner.includes("en-blur") && isEnglishText(plain)) {
          return putSlot(`&quot;${wrapEn(inner)}&quot;`);
        }
        return full;
      });
    }

    // 6. Khôi phục slots
    return tmp.replace(/\u0000(\d+)\u0000/g, (_, idx) => slots[idx]);
  }

  // Tách chuỗi có bản dịch tiếng Việt nằm trong *(...)* (hỗ trợ ngoặc đơn lồng nhau)
  function renderEnWithVnParens(raw, extraClass) {
    let html = "";
    let buf = "";
    const flushEn = () => {
      const lead = buf.match(/^\s*/)[0];
      const trail = buf.match(/\s*$/)[0];
      const core = buf.trim();
      if (core) {
        html += lead + (/[A-Za-z]{2,}/.test(core) ? wrapEn(inline(core, false), extraClass) : inline(core, true)) + trail;
      } else {
        html += buf;
      }
      buf = "";
    };

    let i = 0;
    while (i < raw.length) {
      if (raw[i] === "*" && raw[i + 1] === "(") {
        let depth = 1;
        let j = i + 2;
        while (j < raw.length && depth > 0) {
          if (raw[j] === "(") depth++;
          else if (raw[j] === ")") depth--;
          j++;
        }
        if (depth === 0) {
          const closeEnd = raw[j] === "*" ? j + 1 : j;
          const inner = raw.slice(i + 2, j - 1);
          if (VN_RE.test(inner) || closeEnd >= raw.trimEnd().length) {
            flushEn();
            html += `<em>(${inline(inner, true)})</em>`;
            i = closeEnd;
            continue;
          }
        }
      }
      buf += raw[i++];
    }
    flushEn();
    return html;
  }

  function renderCompareCell(cell) {
    // Tách ghi chú tiếng Việt ở cuối trong (...) nếu có, VD: "Long time no see. (dùng trong cuộc họp trang trọng)"
    const m = cell.match(/^(.+?)\s*(\([^()]*\))\s*$/);
    if (m && VN_RE.test(m[2]) && isEnglishText(m[1])) {
      return wrapEn(inline(m[1], false)) + " " + inline(m[2], true);
    }
    if (isEnglishText(cell)) {
      return wrapEn(inline(cell, false));
    }
    return inline(cell, true);
  }

  function renderDrillItem(raw) {
    const idx = raw.indexOf("→");
    if (idx === -1) return inline(raw, true);
    const vi = raw.slice(0, idx).trim();
    const en = raw.slice(idx + 1).trim();
    return `<span class="q">${inline(vi, true)}</span><span class="arrow">→</span>${wrapEn(inline(en, false), "answer")}`;
  }

  function renderDialogueItem(raw) {
    const m = raw.match(/^(\*\*[^*]+:\*\*)\s*(.+)$/);
    if (!m) return renderEnWithVnParens(raw);
    return `${inline(m[1], false)} ${renderEnWithVnParens(m[2])}`;
  }

  function renderPhoneticsItem(raw) {
    // Dạng: **`Phrase`** → nghe như **`/ipa/` ("respelling")** — *Giải thích*
    const m = raw.match(/^(\*\*`[^`]+`\*\*)\s*(→\s*nghe như\s*)(.+?)(\s+—\s+)(.+)$/);
    if (m) {
      return `${wrapEn(inline(m[1], false))} ${esc(m[2])}${wrapEn(inline(m[3], false))}${esc(m[4])}${inline(m[5], true)}`;
    }
    return inline(raw, true);
  }

  function renderPhraseSub(sub) {
    // Dạng: **`English phrase`** `[Tag]` — *Nghĩa Việt* *(Ghi chú)*
    const m = sub.match(/^(\*\*`[^`]+`\*\*)(.*)$/);
    if (m) {
      return `${wrapEn(inline(m[1], false))}${inline(m[2], true)}`;
    }
    return inline(sub, true);
  }

  function renderQaTop(raw) {
    const m = raw.match(/^(\*\*Q:\*\*)\s*(.+)$/);
    if (!m) return inline(raw, true);
    return `${inline(m[1], false)} ${renderEnWithVnParens(m[2])}`;
  }

  function renderQaSub(sub) {
    const m = sub.match(/^(\*\*A\d?:\*\*)\s*(.+)$/);
    if (m) {
      return `${inline(m[1], false)} ${renderEnWithVnParens(m[2], "qa-answer")}`;
    }
    return inline(sub, true);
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
      else if (mode === "phonetics") inner = renderPhoneticsItem(it.h);
      else if (mode === "qa") inner = renderQaTop(it.h);
      else if (/^\[ \]\s+/.test(it.h)) inner = `<span class="chk-box">☐</span> ` + inline(it.h.slice(4), true);
      else if (/^\[x\]\s+/i.test(it.h)) inner = `<span class="chk-box">☑</span> ` + inline(it.h.slice(4), true);
      else inner = inline(it.h, true);
      html += "<li>" + inner;
      if (it.subs.length) {
        html += "<ul>" + it.subs.map((s) => {
          if (mode === "qa") return `<li>${renderQaSub(s)}</li>`;
          if (mode === "phrases") return `<li>${renderPhraseSub(s)}</li>`;
          if (mode === "dialogue") return `<li>${renderDialogueItem(s)}</li>`;
          if (/^\[ \]\s+/.test(s)) return `<li><span class="chk-box">☐</span> ${inline(s.slice(4), true)}</li>`;
          return `<li>${inline(s, true)}</li>`;
        }).join("") + "</ul>";
      }
      html += "</li>";
    });
    html += `</${tag}>`;
    if (mode === "drill") html = `<div class="drill-section">${html}</div>`;
    else if (mode === "qa") html = `<div class="qa-section">${html}</div>`;
    else if (mode === "dialogue") html = `<div class="dialogue-block"><div class="dialogue-list">${html}</div></div>`;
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

  function renderMarkdown(src, enableHideEn = true) {
    const lines = src.replace(/\r/g, "").split("\n");
    let html = "";
    let i = 0;
    let mode = "normal"; // normal | compare | phrases | dialogue | phonetics | traps | drill | qa

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      let m;
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
        const lvl = m[1].length;
        const text = m[2].trim();
        if (lvl === 1) {
          mode = "normal";
          const tm = enableHideEn && text.match(/^(.+?)\s*(\([^()]*\))\s*$/);
          if (tm && isEnglishText(tm[2])) {
            html += `<h1>${inline(tm[1], false)} ${wrapEn(inline(tm[2], false))}</h1>`;
          } else {
            html += `<h1>${inline(text, false)}</h1>`;
          }
          i++;
          continue;
        }
        if (lvl === 2) {
          if (/^Bộ Câu Hỏi/.test(text)) {
            mode = "qa";
            html += `<div class="qa-heading" id="qa-section"><h2>❓ ${inline(text, false)}</h2></div>`;
            i++;
            continue;
          }
          mode = "normal";
        } else if (lvl === 3) {
          if (/Sách giáo khoa/.test(text)) mode = "compare";
          else if (/Cụm câu bản xứ/.test(text)) mode = "phrases";
          else if (/Hội thoại mẫu/.test(text)) mode = "dialogue";
          else if (/Giải mã nối âm/.test(text)) mode = "phonetics";
          else if (/Bẫy thường gặp/.test(text)) mode = "traps";
          else if (/Bảng nhẩm/.test(text)) mode = "drill";
          else if (mode !== "qa") mode = "normal";
        }

        const sitMatch = lvl === 2 && text.match(/^Tình huống\s+(\d+\.\d+):\s*(.+)$/);
        if (sitMatch) {
          const sitId = "sit-" + sitMatch[1].replace(".", "-");
          const isDone = doneSits.has(sitId);
          html += `<div class="sit-heading ${isDone ? "is-done" : ""}" id="${sitId}">
            <h2>${inline(text, false)}</h2>
            <button class="btn sit-done-btn ${isDone ? "on" : ""}" type="button" data-sit-done="${sitId}">${isDone ? "✅ Đã thuộc" : "⚪ Đánh dấu xong"}</button>
          </div>`;
        } else {
          html += `<h${lvl}>${inline(text, false)}</h${lvl}>`;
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
        html += `<blockquote>${buf.filter(Boolean).map((l) => inline(l, enableHideEn)).join("<br>")}</blockquote>`;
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
          t += "<tr>" + cells.map((c, ci) => {
            let cellHtml;
            if (idx === 0 || !enableHideEn) cellHtml = inline(c, false);
            else if (mode === "compare" && ci < 2) cellHtml = renderCompareCell(c);
            else cellHtml = inline(c, true);
            return `<${tag}>${cellHtml.replace(/&lt;br&gt;/g, "<br>")}</${tag}>`;
          }).join("") + "</tr>";
        });
        html += t + "</table></div>";
        continue;
      }

      if (/^\d+\.\s/.test(line) || /^[-*]\s/.test(line)) {
        const r = parseList(lines, i, enableHideEn ? mode : "normal");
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
      if (buf.length) html += `<p>${buf.map((l) => inline(l, enableHideEn)).join("<br>")}</p>`;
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
    currentId = "roadmap";
    localStorage.setItem(LS_CUR, "roadmap");
    $("roadmapBtn").classList.add("active");
    $("qaBtn").hidden = true;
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
        const qaPill = t.qaCount ? `<span class="pill">${t.qaCount} Q&amp;A</span>` : "";
        return `<button class="topic-card" type="button" data-topic="${t.id}">
          <div class="head"><span style="font-size:1.25rem">${t.icon}</span><span class="pill ${dc === tot && tot ? "ok" : ""}">${dc}/${tot} tình huống</span></div>
          <div class="ttl">${String(t.num).padStart(2, "0")}. ${esc(t.title)}</div>
          <div class="en">${esc(t.enTitle)}</div>
          <div class="meta"><span class="pill">${esc(t.level)}</span>${qaPill}<span class="pill">${t.drillCount} phản xạ</span></div>
        </button>`;
      }).join("")}</div>`;
    });

    content.innerHTML = `<div class="doc">${renderMarkdown(INTRO_MD, false)}<hr>${cardsHtml}</div>`;
    content.scrollTop = 0;
    renderSidebar();
  }

  function renderTopic(id, jumpSitId) {
    const t = TOPICS.find((x) => x.id === id);
    if (!t) { renderRoadmap(); return; }
    currentId = t.id;
    localStorage.setItem(LS_CUR, t.id);
    if (location.hash !== "#" + t.id && !jumpSitId) {
      history.replaceState(null, "", "#" + t.id);
    }

    $("roadmapBtn").classList.remove("active");
    $("qaBtn").hidden = !t.qaCount;
    const toc = $("tocSelect");
    toc.hidden = false;
    toc.innerHTML = `<option value="">📑 Nhảy tới mục (${t.situations.length} tình huống)…</option>` +
      t.situations.map((s) => `<option value="${s.id}">${doneSits.has(s.id) ? "✅ " : ""}${esc(s.code)} · ${esc(s.title)}</option>`).join("") +
      (t.qaCount ? `<option value="qa-section">❓ Bộ Câu Hỏi Thường Hỏi (${t.qaCount} Q&amp;A)</option>` : "");

    $("hideEnBtn").hidden = false;
    applyHideEn();
    $("favBtn").hidden = false;
    $("favBtn").textContent = favs.has(t.id) ? "★ Yêu thích" : "☆ Yêu thích";
    $("favBtn").classList.toggle("fav-on", favs.has(t.id));

    const allDone = isTopicDone(t);
    $("doneAllBtn").hidden = false;
    $("doneAllBtn").textContent = allDone ? "✅ Đã xong chủ đề" : "⚪ Xong cả 5 tình huống";
    $("doneAllBtn").classList.toggle("on", allDone);

    content.innerHTML = `<div class="doc">${renderMarkdown(t.md, true)}</div>`;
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
  $("menuBtn").onclick = () => document.body.classList.toggle("menu-open");
  $("sidebarBackdrop").onclick = () => document.body.classList.remove("menu-open");

  $("roadmapBtn").onclick = () => {
    document.body.classList.remove("menu-open");
    history.replaceState(null, "", "#roadmap");
    renderRoadmap();
  };
  $("prevBtn").onclick = () => stepTopic(-1);
  $("nextBtn").onclick = () => stepTopic(1);
  $("qaBtn").onclick = () => {
    const el = document.getElementById("qa-section");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  $("tocSelect").onchange = (e) => {
    const sid = e.target.value;
    if (!sid) return;
    const el = document.getElementById(sid);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    e.target.value = "";
  };

  $("hideEnBtn").onclick = () => {
    hideEn = !hideEn;
    localStorage.setItem(LS_HIDE_EN, hideEn ? "1" : "0");
    if (!hideEn) {
      document.querySelectorAll(".en-blur.revealed").forEach((el) => el.classList.remove("revealed"));
    }
    applyHideEn();
    toast(hideEn ? "Đã ẩn toàn bộ tiếng Anh — bấm vào từng cụm để hé lộ" : "Đã hiện toàn bộ tiếng Anh");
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

    const blurEl = e.target.closest(".en-blur");
    if (blurEl && hideEn) { blurEl.classList.toggle("revealed"); return; }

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
    hideEn = localStorage.getItem(LS_HIDE_EN) === "1";
    applyHideEn();
    if (currentId === "roadmap") renderRoadmap();
    else renderTopic(currentId);
  });

  // ---------- Init ----------
  applyHideEn();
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
