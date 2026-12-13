(function () {
  const DATA = (window.PATTERNS || []).slice().sort((a, b) => a.id - b.id);
  const $ = (id) => document.getElementById(id);
  const content = $("content");

  if (!DATA.length) {
    content.innerHTML = `<div class="doc"><h2>Chưa có dữ liệu</h2><p>Hãy chạy: <code>python3 build.py</code> trong thư mục <code>mau_cau_98</code>.</p></div>`;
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

  DATA.forEach((p) => (p.search = norm(p.title + " " + p.md)));

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }

  // ---------- Mini Markdown renderer ----------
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

  const isTopItem = (l, ordered) => (ordered ? /^\d+\.\s/.test(l) : /^[-*]\s/.test(l));
  const isSubItem = (l) => /^\s+(?:[-*]|\d+\.)\s/.test(l);

  function renderDrillItem(raw) {
    const idx = raw.indexOf("→");
    if (idx === -1) return inline(raw);
    const vi = raw.slice(0, idx).trim();
    const en = raw.slice(idx + 1).trim();
    return `<span class="q">${inline(vi)}</span> → <span class="answer">${inline(en)}</span>`;
  }

  function parseList(lines, i, drill) {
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
      html += "<li>" + (drill ? renderDrillItem(it.h) : inline(it.h));
      if (it.subs.length) html += "<ul>" + it.subs.map((s) => `<li>${inline(s)}</li>`).join("") + "</ul>";
      html += "</li>";
    });
    html += `</${tag}>`;
    if (drill) html = `<div class="drill-section">${html}</div>`;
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
    let inDrill = false;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      let m;
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
        const n = m[1].length;
        if (n <= 2) inDrill = /Bảng nhẩm/.test(m[2]);
        html += `<h${n}>${inline(m[2])}</h${n}>`;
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
        let t = "<table>";
        rows.forEach((r, idx) => {
          if (/^\s*\|?\s*:?-{2,}/.test(r)) return;
          const cells = splitRow(r);
          const tag = idx === 0 ? "th" : "td";
          t += "<tr>" + cells.map((c) => `<${tag}>${inline(c).replace(/&lt;br&gt;/g, "<br>")}</${tag}>`).join("") + "</tr>";
        });
        html += t + "</table>";
        continue;
      }
      if (/^\d+\.\s/.test(line) || /^[-*]\s/.test(line)) {
        const r = parseList(lines, i, inDrill);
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

  // ---------- State ----------
  const LS_DONE = "mau_cau_98_done";
  const LS_CUR = "mau_cau_98_current";
  const LS_GROUP = "mau_cau_group";
  const getGroup = (id) => {
    if (id <= 8) return "1";
    if (id <= 20) return "2";
    if (id <= 33) return "3";
    if (id <= 39) return "4";
    if (id <= 61) return "5";
    if (id <= 77) return "6";
    if (id <= 98) return "7";
    if (id <= 120) return "8";
    if (id <= 160) return "9";
    if (id <= 195) return "10";
    if (id <= 230) return "11";
    if (id <= 265) return "12";
    if (id <= 300) return "13";
    if (id <= 370) return "14";
    if (id <= 435) return "15";
    return "16";
  };
  const matchGroup = (id, g) => {
    if (g === "all") return true;
    if (g === "s1") return id <= 120;
    if (g === "s2") return id >= 121 && id <= 300;
    if (g === "s3") return id >= 301;
    return getGroup(id) === g;
  };

  const state = {
    filter: "all",
    group: localStorage.getItem(LS_GROUP) || "all",
    query: "",
    current: DATA[0].id,
    done: new Set(JSON.parse(localStorage.getItem(LS_DONE) || "[]")),
    theme: localStorage.getItem("mau_cau_98_theme") || "light",
  };
  const hashId = parseInt(location.hash.replace("#", ""), 10);
  const savedId = parseInt(localStorage.getItem(LS_CUR), 10);
  if (DATA.some((p) => p.id === hashId)) state.current = hashId;
  else if (DATA.some((p) => p.id === savedId)) state.current = savedId;

  const getPat = (id) => DATA.find((p) => p.id === id);
  const saveDone = () => localStorage.setItem(LS_DONE, JSON.stringify([...state.done]));
  const groupPats = () => DATA.filter((p) => matchGroup(p.id, state.group));
  const groupLabel = () => {
    const sel = $("groupFilter");
    return sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent.trim() : "Tất cả";
  };

  function filtered() {
    const q = norm(state.query.trim());
    return DATA.filter((p) => {
      if (!matchGroup(p.id, state.group)) return false;
      if (state.filter === "done" && !state.done.has(p.id)) return false;
      if (state.filter === "todo" && state.done.has(p.id)) return false;
      if (!q) return true;
      return String(p.id) === q || p.search.includes(q);
    });
  }

  // ---------- Sidebar ----------
  function renderList() {
    const list = filtered();
    const inGroup = groupPats();
    $("countBadge").textContent = state.group === "all" ? `${DATA.length} mẫu` : `${inGroup.length}/${DATA.length} mẫu`;
    const doneCount = inGroup.filter((p) => state.done.has(p.id)).length;
    const totalCount = inGroup.length || 1;
    $("progressText").textContent =
      state.group === "all"
        ? `${doneCount}/${DATA.length} đã thuộc`
        : `${doneCount}/${inGroup.length} nhóm này`;
    $("progressFill").style.width = `${(doneCount / totalCount) * 100}%`;

    if (!list.length) {
      $("list").innerHTML = `<div class="empty">Không tìm thấy mẫu câu phù hợp.</div>`;
      return;
    }
    $("list").innerHTML = list
      .map(
        (p) => `<button class="item ${p.id === state.current ? "active" : ""}" data-id="${p.id}" title="${esc(p.title)}">
          <span class="num">${p.id}</span>
          <span class="t">${esc(p.title)}</span>
          <span class="ok">${state.done.has(p.id) ? "✅" : ""}</span>
        </button>`
      )
      .join("");
    const act = $("list").querySelector(".item.active");
    if (act) act.scrollIntoView({ block: "nearest" });
  }

  // ---------- Read view ----------
  function renderDoc() {
    const p = getPat(state.current);
    location.hash = String(p.id);
    localStorage.setItem(LS_CUR, p.id);

    content.innerHTML = `<div class="doc">${renderMarkdown(p.md)}</div>`;
    content.scrollTop = 0;

    const doneBtn = $("doneBtn");
    const isDone = state.done.has(p.id);
    doneBtn.textContent = isDone ? "✅ Đã thuộc" : "⚪ Đánh dấu đã thuộc";
    doneBtn.classList.toggle("on", isDone);
  }

  // ---------- Navigation ----------
  function selectPattern(id) {
    state.current = id;
  }

  function go(step) {
    const list = filtered().length ? filtered() : DATA;
    let idx = list.findIndex((p) => p.id === state.current);
    idx = idx === -1 ? 0 : (idx + step + list.length) % list.length;
    selectPattern(list[idx].id);
    renderDoc();
    renderList();
  }

  // ---------- Events ----------
  $("list").addEventListener("click", (e) => {
    const b = e.target.closest(".item");
    if (!b) return;
    selectPattern(Number(b.dataset.id));
    $("sidebar").classList.remove("open");
    renderDoc();
    renderList();
  });

  $("search").addEventListener("input", (e) => {
    state.query = e.target.value;
    renderList();
  });

  $("groupFilter")?.addEventListener("change", (e) => {
    state.group = e.target.value;
    localStorage.setItem(LS_GROUP, state.group);
    renderList();
  });

  document.querySelectorAll(".chip").forEach((c) =>
    c.addEventListener("click", () => {
      state.filter = c.dataset.filter;
      document.querySelectorAll(".chip").forEach((x) => x.classList.toggle("active", x === c));
      renderList();
    })
  );

  $("prevBtn").addEventListener("click", () => go(-1));
  $("nextBtn").addEventListener("click", () => go(1));
  $("menuBtn").addEventListener("click", () => $("sidebar").classList.toggle("open"));

  $("doneBtn").addEventListener("click", () => {
    const id = state.current;
    if (state.done.has(id)) state.done.delete(id);
    else {
      state.done.add(id);
      toast(`Đã đánh dấu thuộc mẫu #${id} ✅`);
    }
    saveDone();
    renderDoc();
    renderList();
  });

  function applyTheme() {
    document.documentElement.toggleAttribute("data-theme", state.theme === "dark");
    if (state.theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
    $("themeBtn").textContent = state.theme === "dark" ? "☀️" : "🌙";
  }
  $("themeBtn").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    localStorage.setItem("mau_cau_98_theme", state.theme);
    applyTheme();
  });

  window.addEventListener("keydown", (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  });

  // ---------- Init ----------
  if ($("groupFilter")) $("groupFilter").value = state.group;
  applyTheme();
  renderDoc();
  renderList();
})();
