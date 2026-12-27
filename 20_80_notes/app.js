(function () {
  const DATA = window.NOTES_DATA || [];
  const GROUPS = window.NOTES_GROUPS || [];
  const TIERS = window.NOTES_TIERS || [];
  const ROADMAP_ID = "__roadmap__";
  const $ = (id) => document.getElementById(id);
  const content = $("content");

  if (!DATA.length) {
    content.innerHTML = `<div class="doc"><h2>Chưa có dữ liệu</h2><p>Hãy chạy: <code>python3 20_80_notes/build.py</code> để tạo <code>data.js</code>.</p></div>`;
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

  const byId = new Map(DATA.map((d) => [d.id, d]));
  const byFile = new Map(DATA.map((d) => [d.file.toLowerCase(), d]));
  const verbToDoc = new Map(DATA.filter((d) => d.kind === "verb" && d.verb).map((d) => [d.verb.toLowerCase(), d]));
  const groupById = new Map(GROUPS.map((g) => [g.id, g]));
  const tierById = new Map(TIERS.map((t) => [t.id, t]));

  DATA.forEach((d) => {
    d._searchTitle = norm([d.shortTitle, d.title, d.verb, d.vi, d.forms, d.file].filter(Boolean).join(" "));
    d._searchBody = norm(d.md);
  });

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
  }

  function say(text) {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/\s*\/\s*/g, ", "));
    u.lang = "en-US";
    u.rate = 0.9;
    speechSynthesis.speak(u);
  }

  // ---------- Persisted state (dùng prefix "hub:" để tự đồng bộ qua shared/sync.js) ----------
  const LS = {
    get(k, fallback) {
      try {
        const raw = localStorage.getItem("hub:" + k);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    },
    set(k, val) {
      try {
        localStorage.setItem("hub:" + k, JSON.stringify(val));
      } catch {}
    },
  };

  function loadPersisted() {
    return {
      done: new Set(LS.get("notes_done", [])),
      favs: new Set(LS.get("notes_favs", [])),
      cat: LS.get("notes_cat", "all"),
      tier: LS.get("notes_tier", "all"),
      group: LS.get("notes_group", "all"),
      cur: LS.get("notes_cur", ROADMAP_ID),
    };
  }

  const init = loadPersisted();
  const state = {
    cat: ["all", "core", "verb"].includes(init.cat) ? init.cat : "all",
    tier: ["all", "t1", "t2", "t3"].includes(init.tier) ? init.tier : "all",
    group: init.group || "all",
    filter: "all",
    query: "",
    current: init.cur === ROADMAP_ID || byId.has(init.cur) ? init.cur : ROADMAP_ID,
    done: init.done,
    favs: init.favs,
  };

  function applyHash() {
    const raw = decodeURIComponent(location.hash.replace(/^#/, "")).replace(/^doc:/, "");
    if (!raw) return false;
    if (raw === "roadmap" || raw === ROADMAP_ID) {
      state.current = ROADMAP_ID;
      return true;
    }
    if (["t1", "t2", "t3"].includes(raw)) {
      state.tier = raw;
      LS.set("notes_tier", raw);
      state.current = ROADMAP_ID;
      return true;
    }
    if (byId.has(raw)) {
      state.current = raw;
      return true;
    }
    if (verbToDoc.has(raw.toLowerCase())) {
      state.current = verbToDoc.get(raw.toLowerCase()).id;
      return true;
    }
    return false;
  }
  applyHash();

  const saveDone = () => LS.set("notes_done", [...state.done]);
  const saveFavs = () => LS.set("notes_favs", [...state.favs]);

  // ---------- Markdown renderer ----------
  function renderLink(label, href) {
    const cleanHref = href.trim();
    if (/^https?:\/\//i.test(cleanHref)) {
      return `<a href="${esc(cleanHref)}" target="_blank" rel="noopener">${inlineCore(label)}</a>`;
    }
    const base = cleanHref.split(/[?#]/)[0].split("/").pop().toLowerCase();
    const target = byFile.get(base) || byId.get(base.replace(/\.md$/i, ""));
    if (target) {
      const display = label.endsWith(".md") ? target.shortTitle : label;
      return `<a href="#${encodeURIComponent(target.id)}" class="doc-link" data-nav-doc="${esc(target.id)}">📄 ${esc(display)}</a>`;
    }
    if (base === "100_dong_tu_thong_dung_20_80.md") {
      return `<a href="#roadmap" class="doc-link" data-open-roadmap="1">🎯 Lộ trình 3 Tầng</a>`;
    }
    return `<span class="muted-ref">${esc(label)}</span>`;
  }

  function inlineCore(s) {
    s = esc(s);
    const codes = [];
    s = s.replace(/`([^`]+)`/g, (_, c) => {
      codes.push(c);
      return `\u0000${codes.length - 1}\u0000`;
    });
    // ***bold+italic*** trước, rồi **bold** (hỗ trợ cả *italic* lồng trong **bold** và tránh ăn nhầm ***Click** ...*), rồi *italic*
    s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
    s = s.replace(/\*\*(?!\*)((?:(?!\*\*).)+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/~~(.+?)~~/g, "<del>$1</del>");
    s = s.replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
    return s;
  }

  function inline(s) {
    const links = [];
    const masked = String(s || "").replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
      links.push(renderLink(label, href));
      return `\u0002${links.length - 1}\u0002`;
    });
    return inlineCore(masked).replace(/\u0002(\d+)\u0002/g, (_, i) => links[i]);
  }

  const isTopItem = (l, ordered) => (ordered ? /^\d+\.\s/.test(l) : /^[-*+]\s/.test(l));
  const isSubItem = (l) => /^\s+(?:[-*+]|\d+\.)\s/.test(l);

  function parseList(lines, i) {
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
      if (isTopItem(l, ordered)) {
        const m = l.match(/^(?:\d+\.|[-*+])\s+(.*)$/);
        items.push({ h: m[1], subs: [] });
        i++;
        continue;
      }
      if (isSubItem(l) && items.length) {
        const m = l.match(/^\s+(?:[-*+]|\d+\.)\s+(.*)$/);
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
      html += "<li>" + inline(it.h);
      if (it.subs.length) html += "<ul>" + it.subs.map((s) => `<li>${inline(s)}</li>`).join("") + "</ul>";
      html += "</li>";
    });
    html += `</${tag}>`;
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

  function renderMarkdown(src, headingsOut) {
    const lines = String(src || "").replace(/\r/g, "").split("\n");
    let html = "";
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }

      let m;
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
        const lvl = m[1].length;
        const raw = m[2].trim();
        let attr = "";
        if (lvl === 2 && headingsOut) {
          const hid = `sec-${headingsOut.length + 1}`;
          const plain = raw.replace(/[*_`~]/g, "").trim();
          headingsOut.push({ id: hid, text: plain });
          attr = ` id="${hid}"`;
        }
        html += `<h${lvl}${attr}>${inline(raw)}</h${lvl}>`;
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
          buf.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        html += `<blockquote>${renderMarkdown(buf.join("\n"), null)}</blockquote>`;
        continue;
      }

      if (/^\s*\|/.test(line) && lines[i + 1] && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
        const headerCells = splitRow(line);
        i += 2;
        const bodyRows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) {
          bodyRows.push(splitRow(lines[i++]));
        }
        html += `<div class="tbl-wrap"><table><thead><tr>${headerCells
          .map((c) => `<th>${inline(c)}</th>`)
          .join("")}</tr></thead><tbody>${bodyRows
          .map(
            (r) =>
              `<tr>${r
                .map((c) => `<td>${inline(c).replace(/&lt;br\s*\/?&gt;/gi, "<br>")}</td>`)
                .join("")}</tr>`
          )
          .join("")}</tbody></table></div>`;
        continue;
      }

      if (/^\d+\.\s/.test(line) || /^[-*+]\s/.test(line)) {
        const r = parseList(lines, i);
        html += r.html;
        i = r.i;
        continue;
      }

      const buf = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,4}\s|\s*>|\s*\||\d+\.\s|[-*+]\s|\s*(-{3,}|\*{3,})\s*$)/.test(lines[i])
      ) {
        buf.push(lines[i].trim());
        i++;
      }
      if (buf.length) html += `<p>${buf.map(inline).join("<br>")}</p>`;
      else i++;
    }
    return html;
  }

  // Biến tên động từ trong 100_dong_tu_thong_dung_20_80 thành link mở thẳng bản đồ động từ kèm nhãn tầng
  function enhanceOverviewLinks(container) {
    const makeTierTag = (target) => {
      if (!target.tierId) return null;
      const span = document.createElement("span");
      span.className = `tier-tag ${target.tierId}`;
      span.textContent = `T${target.tier}`;
      span.title = tierById.get(target.tierId)?.label || `Tầng ${target.tier}`;
      return span;
    };
    container.querySelectorAll("tbody tr").forEach((tr) => {
      const cells = tr.querySelectorAll("td");
      if (cells.length < 5) return;
      const strong = cells[1].querySelector("strong");
      if (!strong) return;
      const v = strong.textContent.trim().toLowerCase();
      const target = verbToDoc.get(v);
      if (!target) return;
      const a = document.createElement("a");
      a.href = `#${encodeURIComponent(target.id)}`;
      a.className = "verb-jump";
      a.dataset.navDoc = target.id;
      a.title = `Mở bản đồ động từ "${target.verb}"`;
      a.innerHTML = `${esc(strong.textContent)} ↗`;
      strong.replaceWith(a);
      const badge = makeTierTag(target);
      if (badge) a.insertAdjacentElement("afterend", badge);
    });
    container.querySelectorAll("ul > li > strong:first-child").forEach((st) => {
      const code = st.querySelector("code");
      if (!code) return;
      const v = code.textContent.trim().toLowerCase();
      const target = verbToDoc.get(v);
      if (!target) return;
      const a = document.createElement("a");
      a.href = `#${encodeURIComponent(target.id)}`;
      a.className = "verb-jump";
      a.dataset.navDoc = target.id;
      a.title = `Mở bản đồ động từ "${target.verb}"`;
      a.innerHTML = `${esc(code.textContent)} ↗`;
      code.replaceWith(a);
    });
  }

  // Đánh dấu từ khóa tìm kiếm trong tài liệu đang mở
  function highlightInDoc(container, rawQuery) {
    const q = norm(rawQuery.trim());
    if (q.length < 2) return 0;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p || ["SCRIPT", "STYLE", "MARK"].includes(p.tagName)) return NodeFilter.FILTER_REJECT;
        return norm(node.nodeValue).includes(q) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      },
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let hits = 0;
    nodes.forEach((node) => {
      const text = node.nodeValue;
      const lower = norm(text);
      if (lower.length !== text.length) return; // giữ an toàn nếu lệch độ dài tổ hợp
      let idx = 0;
      const frag = document.createDocumentFragment();
      while (true) {
        const pos = lower.indexOf(q, idx);
        if (pos === -1) break;
        if (pos > idx) frag.appendChild(document.createTextNode(text.slice(idx, pos)));
        const mark = document.createElement("mark");
        mark.textContent = text.slice(pos, pos + q.length);
        frag.appendChild(mark);
        hits++;
        idx = pos + q.length;
      }
      if (idx < text.length) frag.appendChild(document.createTextNode(text.slice(idx)));
      node.parentNode.replaceChild(frag, node);
    });
    return hits;
  }

  // ---------- Filtering & Group Select ----------
  function buildGroupSelect() {
    const sel = $("groupFilter");
    const coreCount = DATA.filter((d) => d.kind === "core").length;
    const verbCount = DATA.filter((d) => d.kind === "verb").length;
    const verbGroups = GROUPS.filter((g) => g.id !== "core");

    if (coreCount === 0) {
      $("catSwitch").hidden = true;
      state.cat = "all";
      if (state.group === "core" || state.group === "verbs_all") state.group = "all";
      sel.innerHTML = `
        <option value="all">📂 Tất cả ${verbCount} động từ (10 nhóm)</option>
        <optgroup label="⚡ Lọc theo 10 nhóm chủ đề">
          ${verbGroups
            .map((g) => {
              const cnt = DATA.filter((d) => d.group === g.id).length;
              return `<option value="${esc(g.id)}">${esc(g.short)} (${cnt})</option>`;
            })
            .join("")}
        </optgroup>
      `;
    } else {
      $("catSwitch").hidden = false;
      sel.innerHTML = `
        <option value="all">📂 Tất cả nhóm (${DATA.length} tài liệu)</option>
        <option value="core">📚 Tài liệu tổng hợp (${coreCount})</option>
        <optgroup label="⚡ ${verbCount} Động từ thông dụng (10 nhóm)">
          <option value="verbs_all">⭐ Toàn bộ động từ (${verbCount})</option>
          ${verbGroups
            .map((g) => {
              const cnt = DATA.filter((d) => d.group === g.id).length;
              return `<option value="${esc(g.id)}">${esc(g.short)} (${cnt})</option>`;
            })
            .join("")}
        </optgroup>
      `;
    }

    $("cntAll").textContent = DATA.length;
    $("cntCore").textContent = coreCount;
    $("cntVerb").textContent = verbCount;
  }

  function matchScope(d) {
    if (state.cat === "core" && d.kind !== "core") return false;
    if (state.cat === "verb" && d.kind !== "verb") return false;
    if (state.tier !== "all" && d.tierId !== state.tier) return false;
    if (state.group === "all") return true;
    if (state.group === "core") return d.kind === "core";
    if (state.group === "verbs_all") return d.kind === "verb";
    return d.group === state.group;
  }

  function sortByTier(arr) {
    arr.sort((a, b) => {
      const ta = a.tier || 9;
      const tb = b.tier || 9;
      if (ta !== tb) return ta - tb;
      const ka = a.kind === "core" ? 0 : 1;
      const kb = b.kind === "core" ? 0 : 1;
      if (ka !== kb) return ka - kb;
      return (a.stt || 999) - (b.stt || 999);
    });
    return arr;
  }

  function filtered() {
    const q = norm(state.query.trim());
    const matches = DATA.filter((d) => {
      if (!matchScope(d)) return false;
      if (state.filter === "done" && !state.done.has(d.id)) return false;
      if (state.filter === "todo" && state.done.has(d.id)) return false;
      if (state.filter === "fav" && !state.favs.has(d.id)) return false;
      if (!q) return true;
      return d._searchTitle.includes(q) || d._searchBody.includes(q);
    });
    // Khi đang tìm kiếm, ưu tiên kết quả khớp tiêu đề / tên động từ lên trước
    if (q) {
      matches.sort((a, b) => {
        const aExact = a.verb && a.verb === q ? 0 : a._searchTitle.includes(q) ? 1 : 2;
        const bExact = b.verb && b.verb === q ? 0 : b._searchTitle.includes(q) ? 1 : 2;
        return aExact - bExact;
      });
    } else if (!/^g\d+$/.test(state.group)) {
      sortByTier(matches);
    }
    return matches;
  }

  function setTier(nextTier) {
    state.tier = ["all", "t1", "t2", "t3"].includes(nextTier) ? nextTier : "all";
    LS.set("notes_tier", state.tier);
    // Nếu đang lọc theo một nhóm chủ đề cụ thể mà tầng mới không có mục nào thì tự động bỏ lọc nhóm
    if (/^g\d+$/.test(state.group)) {
      const hasAny = DATA.some((d) => matchScope(d));
      if (!hasAny) {
        state.group = state.cat === "verb" ? "verbs_all" : "all";
        LS.set("notes_group", state.group);
      }
    }
    renderDoc();
    renderList();
  }

  // ---------- Render Sidebar ----------
  function renderList() {
    const scopeDocs = DATA.filter(matchScope);
    const list = filtered();

    // Cập nhật số lượng trên 3 nút tầng theo danh mục hiện tại (Tất cả / Tổng hợp / Động từ)
    const catDocs = DATA.filter((d) => {
      if (state.cat === "core") return d.kind === "core";
      if (state.cat === "verb") return d.kind === "verb";
      return true;
    });
    ["t1", "t2", "t3"].forEach((tid, idx) => {
      const el = $("cntT" + (idx + 1));
      if (el) el.textContent = catDocs.filter((d) => d.tierId === tid).length;
    });

    const unitLabel = DATA.every((d) => d.kind === "verb") ? "động từ" : "tài liệu";
    $("countBadge").textContent =
      scopeDocs.length === DATA.length
        ? `${DATA.length} ${unitLabel}`
        : `${scopeDocs.length}/${DATA.length} ${unitLabel}`;

    const doneInScope = scopeDocs.filter((d) => state.done.has(d.id)).length;
    const totalScope = scopeDocs.length || 1;
    $("progressText").textContent =
      scopeDocs.length === DATA.length
        ? `${doneInScope}/${DATA.length} đã học`
        : `${doneInScope}/${scopeDocs.length} mục này`;
    $("progressFill").style.width = `${(doneInScope / totalScope) * 100}%`;

    // Đồng bộ trạng thái tab, tầng, nút lộ trình & dropdown
    document.querySelectorAll("#catSwitch .cs-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.cat === state.cat);
    });
    document.querySelectorAll("#tierSwitch .tier-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tier === state.tier);
    });
    $("roadmapBtn").classList.toggle("active", state.current === ROADMAP_ID);

    const sel = $("groupFilter");
    if (sel.value !== state.group) sel.value = state.group;
    sel.hidden = state.cat === "core";

    if (!list.length) {
      $("list").innerHTML = `<div class="empty">Không tìm thấy tài liệu phù hợp.</div>`;
      return;
    }

    const q = state.query.trim();
    const useTierHeaders = !q && !/^g\d+$/.test(state.group) && TIERS.length > 0;
    let html = "";
    let lastTier = null;

    list.forEach((d) => {
      if (useTierHeaders && d.tierId !== lastTier) {
        lastTier = d.tierId;
        const t = tierById.get(d.tierId);
        const tierList = list.filter((x) => x.tierId === d.tierId);
        const tierDone = tierList.filter((x) => state.done.has(x.id)).length;
        html += `<div class="list-group-hdr tier-hdr ${esc(d.tierId)}">${esc(
          t ? `${t.icon} ${t.label}` : d.tierId
        )}<span>${tierDone}/${tierList.length}</span></div>`;
      }
      const badge = d.kind === "core" ? d.icon || "📄" : d.stt;
      const sub = d.kind === "verb" ? [d.vi, d.phrasal].filter(Boolean).join(" · ") : d.kind === "core" ? "Tài liệu tổng hợp" : "";
      const tierPill = !useTierHeaders && d.tierId ? `<span class="tier-tag ${esc(d.tierId)}">T${d.tier}</span>` : "";
      const marks = `${tierPill}${state.favs.has(d.id) ? "⭐" : ""}${state.done.has(d.id) ? "✅" : ""}`;
      html += `<button class="item kind-${d.kind} ${d.id === state.current ? "active" : ""}" data-id="${esc(d.id)}" title="${esc(d.title)}">
        <span class="num">${esc(badge)}</span>
        <span class="meta">
          <span class="t">${esc(d.shortTitle)}</span>
          ${sub ? `<span class="sub">${esc(sub)}</span>` : ""}
        </span>
        ${marks ? `<span class="marks">${marks}</span>` : ""}
      </button>`;
    });

    $("list").innerHTML = html;
    const act = $("list").querySelector(".item.active");
    if (act) act.scrollIntoView({ block: "nearest" });
  }

  // ---------- Tier overview strip & Roadmap view ----------
  function renderTierStrip() {
    if (!TIERS.length) return "";
    return `<div class="tier-strip" aria-label="Tổng quan 3 tầng học 20/80">${TIERS.map((t) => {
      const docs = DATA.filter((d) => d.tierId === t.id);
      const done = docs.filter((d) => state.done.has(d.id)).length;
      const pct = docs.length ? (done / docs.length) * 100 : 0;
      const active = state.tier === t.id ? "active" : "";
      return `<button class="tier-card ${esc(t.id)} ${active}" type="button" data-pick-tier="${esc(t.id)}" title="${esc(
        t.desc
      )}">
        <div class="tier-card-top">
          <span class="tier-card-title">${esc(t.icon)} ${esc(t.short)}</span>
          <span class="tier-card-cov">${esc(t.coverage)}</span>
        </div>
        <div class="tier-card-prog">
          <div class="tier-card-bar"><div class="tier-card-fill" style="width:${pct}%"></div></div>
          <span>${done}/${docs.length}</span>
        </div>
      </button>`;
    }).join("")}</div>`;
  }

  function renderRoadmap() {
    const sections = TIERS.map((t) => {
      const tierDocs = DATA.filter((d) => d.tierId === t.id);
      const cores = tierDocs.filter((d) => d.kind === "core");
      const verbs = tierDocs.filter((d) => d.kind === "verb").sort((a, b) => (a.stt || 999) - (b.stt || 999));
      const doneCnt = tierDocs.filter((d) => state.done.has(d.id)).length;
      const pct = tierDocs.length ? (doneCnt / tierDocs.length) * 100 : 0;

      const coreHtml = cores.length
        ? `<div class="rm-subhdr">Tài liệu tổng hợp (${cores.length})</div>
           <div class="rm-core-grid">${cores
             .map((c) => {
               const isDone = state.done.has(c.id);
               return `<button class="rm-core-card ${isDone ? "done" : ""}" type="button" data-nav-doc="${esc(c.id)}">
                 <span class="rm-core-ico">${esc(c.icon || "📄")}</span>
                 <span class="rm-core-meta">
                   <strong>${esc(c.shortTitle)}</strong>
                   <small>${isDone ? "✅ Đã học" : "Bấm để đọc →"}</small>
                 </span>
               </button>`;
             })
             .join("")}</div>`
        : "";

      const verbHtml = verbs.length
        ? `<div class="rm-subhdr">Động từ có bản đồ thay thế (${verbs.length})</div>
           <div class="rm-verb-grid">${verbs
             .map((v) => {
               const isDone = state.done.has(v.id);
               return `<button class="rm-verb-chip ${isDone ? "done" : ""}" type="button" data-nav-doc="${esc(v.id)}" title="${esc(
                 [v.verb, v.forms, v.vi].filter(Boolean).join(" — ")
               )}">
                 <span class="rm-verb-top"><span>${esc(v.verb)}</span>${isDone ? "<span>✅</span>" : ""}</span>
                 <span class="rm-verb-vi">${esc(v.vi || "")}</span>
               </button>`;
             })
             .join("")}</div>`
        : "";

      const missing = t.missingCore || [];
      const missingHtml = missing.length
        ? `<div class="rm-missing-box">
             <div class="rm-missing-title">➕ ${missing.length} động từ văn nói siêu phổ biến cần nhớ thêm (chưa có file bản đồ riêng — bấm để nghe 🔊)</div>
             <div class="rm-missing-list">${missing
               .map(
                 (m) =>
                   `<button class="rm-missing-chip" type="button" data-say="${esc(m.v)}" title="Nghe phát âm ${esc(m.v)}"><b>${esc(
                     m.v
                   )}</b> <span>${esc(m.vi)}</span></button>`
               )
               .join("")}</div>
           </div>`
        : "";

      return `<section class="rm-section ${esc(t.id)}">
        <div class="rm-head">
          <h2>${esc(t.icon)} ${esc(t.label)} <span class="rm-cov">${esc(t.coverage)}</span></h2>
          <button class="btn" type="button" data-filter-tier="${esc(t.id)}">${
            state.tier === t.id ? "✓ Đang lọc tầng này" : `Lọc danh sách T${t.num} →`
          }</button>
        </div>
        <p class="rm-desc">${esc(t.desc)}</p>
        <div class="rm-prog-row">
          <div class="tier-card-bar"><div class="tier-card-fill" style="width:${pct}%"></div></div>
          <span>${doneCnt}/${tierDocs.length} đã học (${Math.round(pct)}%)</span>
        </div>
        ${coreHtml}
        ${verbHtml}
        ${missingHtml}
      </section>`;
    }).join("");

    const coreTotal = DATA.filter((d) => d.kind === "core").length;
    const verbTotal = DATA.filter((d) => d.kind === "verb").length;
    const introText =
      coreTotal === 0
        ? `Toàn bộ <strong>${verbTotal} động từ thông dụng</strong> được chia thành 3 tầng ưu tiên để học trọng tâm, không dàn trải. Bấm vào bất kỳ động từ nào bên dưới để mở bản đồ thay thế &amp; phrasal verbs.`
        : `Toàn bộ <strong>${DATA.length} tài liệu</strong> (gồm <strong>${coreTotal} tài liệu tổng hợp</strong> và <strong>${verbTotal} bản đồ động từ</strong>) được chia thành 3 tầng ưu tiên để học trọng tâm, không dàn trải. Bấm vào bất kỳ thẻ nào bên dưới để mở bài học ngay.`;

    return `<article class="doc roadmap">
      <div class="roadmap-intro">
        <h1>🎯 Lộ trình 3 Tầng Động Từ 20/80</h1>
        <p>${introText}</p>
      </div>
      ${sections}
    </article>`;
  }

  // ---------- Render Document ----------
  function renderDoc() {
    const stripHtml = renderTierStrip();

    if (state.current === ROADMAP_ID) {
      LS.set("notes_cur", ROADMAP_ID);
      if (decodeURIComponent(location.hash.replace(/^#/, "")) !== "roadmap") {
        history.replaceState(null, "", "#roadmap");
      }
      document.title = "Lộ trình 3 Tầng — Tài Liệu 20/80";
      content.innerHTML = stripHtml + renderRoadmap();
      content.scrollTop = 0;

      $("tocSelect").hidden = true;
      $("tocSelect").innerHTML = "";
      $("speakBtn").hidden = true;
      $("doneBtn").hidden = true;
      $("favBtn").hidden = true;
      $("roadmapBtn").classList.add("active");
      return;
    }

    const doc = byId.get(state.current) || DATA[0];
    state.current = doc.id;
    LS.set("notes_cur", doc.id);
    if (decodeURIComponent(location.hash.replace(/^#/, "")) !== doc.id) {
      history.replaceState(null, "", "#" + encodeURIComponent(doc.id));
    }
    document.title = `${doc.shortTitle} — Tài Liệu 20/80`;

    $("doneBtn").hidden = false;
    $("favBtn").hidden = false;
    $("roadmapBtn").classList.remove("active");

    const headings = [];
    const bodyHtml = renderMarkdown(doc.md, headings);

    // Header meta: hiện pill tầng cho mọi tài liệu + metadata chi tiết cho động từ
    const tierObj = tierById.get(doc.tierId);
    const tierPill = tierObj
      ? `<button type="button" class="meta-pill tier-pill ${esc(tierObj.id)}" data-pick-tier="${esc(tierObj.id)}" title="Lọc theo ${esc(
          tierObj.label
        )}">${esc(tierObj.icon)} ${esc(tierObj.label)}</button>`
      : "";
    let metaBar = "";
    if (doc.kind === "verb") {
      const grp = groupById.get(doc.group);
      const overview = byId.get("100_dong_tu_thong_dung_20_80");
      metaBar = `<div class="doc-meta-bar">
        ${tierPill}
        ${grp ? `<span class="meta-pill pri">⚡ ${esc(grp.short)}</span>` : ""}
        ${doc.stt ? `<span class="meta-pill">#${doc.stt} / 98</span>` : ""}
        ${doc.forms ? `<span class="meta-pill">V2/V3: <b>${esc(doc.forms)}</b></span>` : ""}
        ${doc.phrasal ? `<span class="meta-pill">${esc(doc.phrasal)}</span>` : ""}
        ${
          overview
            ? `<a class="meta-pill link" href="#${encodeURIComponent(overview.id)}" data-nav-doc="${esc(overview.id)}">↩ Danh sách ~100 động từ</a>`
            : `<button type="button" class="meta-pill link" data-open-roadmap="1">🎯 Lộ trình 3 Tầng</button>`
        }
      </div>`;
    } else if (tierPill) {
      metaBar = `<div class="doc-meta-bar">
        ${tierPill}
        <span class="meta-pill">${esc(tierObj.coverage)}</span>
        <button type="button" class="meta-pill link" data-open-roadmap="1">🎯 Xem Lộ trình 3 Tầng</button>
      </div>`;
    }

    // Footer Prev / Next
    const navList = filtered().length ? filtered() : DATA;
    const idx = navList.findIndex((x) => x.id === doc.id);
    const prevDoc = idx > 0 ? navList[idx - 1] : null;
    const nextDoc = idx >= 0 && idx < navList.length - 1 ? navList[idx + 1] : null;

    const footHtml =
      prevDoc || nextDoc
        ? `<div class="doc-foot">
            ${
              prevDoc
                ? `<button class="nav-card prev" type="button" data-nav-doc="${esc(prevDoc.id)}"><small>← Tài liệu trước</small><strong>${esc(prevDoc.shortTitle)}</strong></button>`
                : `<div></div>`
            }
            ${
              nextDoc
                ? `<button class="nav-card next" type="button" data-nav-doc="${esc(nextDoc.id)}"><small>Tài liệu tiếp →</small><strong>${esc(nextDoc.shortTitle)}</strong></button>`
                : `<div></div>`
            }
          </div>`
        : "";

    content.innerHTML = `${stripHtml}<article class="doc">${metaBar}<div id="docBody">${bodyHtml}</div>${footHtml}</article>`;
    content.scrollTop = 0;

    const docBody = $("docBody");
    if (doc.id === "100_dong_tu_thong_dung_20_80") {
      enhanceOverviewLinks(docBody);
    }

    // Highlight nếu đang có từ khóa tìm kiếm
    const q = state.query.trim();
    if (q.length >= 2) {
      const hits = highlightInDoc(docBody, q);
      if (hits > 0) {
        const bar = document.createElement("div");
        bar.className = "match-bar";
        bar.innerHTML = `<span>🔎 Tìm thấy <strong>${hits}</strong> vị trí khớp với "<strong>${esc(q)}</strong>" trong tài liệu này.</span>
          <button class="btn" type="button" id="jumpMatchBtn">↓ Tới kết quả đầu tiên</button>`;
        docBody.prepend(bar);
        let curMark = -1;
        $("jumpMatchBtn").onclick = () => {
          const marks = docBody.querySelectorAll("mark");
          if (!marks.length) return;
          curMark = (curMark + 1) % marks.length;
          marks[curMark].scrollIntoView({ behavior: "smooth", block: "center" });
          $("jumpMatchBtn").textContent = `↓ Kết quả ${curMark + 1}/${marks.length}`;
        };
      }
    }

    // Mục lục nhanh (TOC)
    const toc = $("tocSelect");
    if (headings.length >= 2) {
      toc.hidden = false;
      toc.innerHTML =
        `<option value="">📑 Mục lục (${headings.length} mục)…</option>` +
        headings.map((h) => `<option value="${esc(h.id)}">${esc(h.text)}</option>`).join("");
    } else {
      toc.hidden = true;
      toc.innerHTML = "";
    }

    // Nút phát âm (chỉ hiện với bài động từ)
    const speakBtn = $("speakBtn");
    if (doc.kind === "verb" && doc.verb) {
      speakBtn.hidden = false;
      speakBtn.textContent = `🔊 ${doc.verb}`;
      speakBtn.onclick = () => say(doc.verb);
    } else {
      speakBtn.hidden = true;
    }

    updateToolbar(doc);
  }

  function updateToolbar(doc = byId.get(state.current)) {
    if (!doc) return;
    const isDone = state.done.has(doc.id);
    const doneBtn = $("doneBtn");
    doneBtn.textContent = isDone ? "✅ Đã học" : "⚪ Đánh dấu đã học";
    doneBtn.classList.toggle("on", isDone);

    const isFav = state.favs.has(doc.id);
    const favBtn = $("favBtn");
    favBtn.textContent = isFav ? "⭐" : "☆";
    favBtn.classList.toggle("fav-on", isFav);
  }

  // ---------- Navigation ----------
  function openDoc(id, ensureVisible = false) {
    if (id === ROADMAP_ID) {
      state.current = ROADMAP_ID;
      closeMobileSidebar();
      renderDoc();
      renderList();
      return;
    }
    if (!byId.has(id)) return;
    state.current = id;
    if (ensureVisible) {
      const target = byId.get(id);
      if (state.tier !== "all" && target.tierId !== state.tier) {
        state.tier = "all";
        LS.set("notes_tier", state.tier);
      }
      if (!matchScope(target)) {
        state.cat = "all";
        state.group = "all";
        LS.set("notes_cat", state.cat);
        LS.set("notes_group", state.group);
      }
    }
    closeMobileSidebar();
    renderDoc();
    renderList();
  }

  function go(step) {
    const list = filtered().length ? filtered() : DATA;
    if (state.current === ROADMAP_ID) {
      const target = step > 0 ? list[0] : list[list.length - 1];
      if (target) openDoc(target.id);
      return;
    }
    let idx = list.findIndex((d) => d.id === state.current);
    idx = idx === -1 ? 0 : (idx + step + list.length) % list.length;
    openDoc(list[idx].id);
  }

  function closeMobileSidebar() {
    $("sidebar").classList.remove("open");
    $("sidebarBackdrop").classList.remove("show");
  }

  // ---------- Theme (dùng chung key hub:theme với trang chủ) ----------
  const root = document.documentElement;
  function isDark() {
    if (root.dataset.theme) return root.dataset.theme === "dark";
    return matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function syncThemeBtn() {
    $("themeBtn").textContent = isDark() ? "☀️" : "🌙";
  }
  const savedTheme = LS.get("theme", null);
  if (savedTheme) root.dataset.theme = savedTheme;
  syncThemeBtn();

  $("themeBtn").addEventListener("click", () => {
    const next = isDark() ? "light" : "dark";
    root.dataset.theme = next;
    LS.set("theme", next);
    syncThemeBtn();
  });

  // ---------- Events ----------
  $("list").addEventListener("click", (e) => {
    const btn = e.target.closest(".item");
    if (!btn) return;
    openDoc(btn.dataset.id);
  });

  content.addEventListener("click", (e) => {
    const sayBtn = e.target.closest("[data-say]");
    if (sayBtn) {
      say(sayBtn.dataset.say);
      return;
    }
    const rmBtn = e.target.closest("[data-open-roadmap]");
    if (rmBtn) {
      openDoc(ROADMAP_ID);
      return;
    }
    const filterTierBtn = e.target.closest("[data-filter-tier]");
    if (filterTierBtn) {
      const tid = filterTierBtn.dataset.filterTier;
      setTier(state.tier === tid ? "all" : tid);
      return;
    }
    const pickTierBtn = e.target.closest("[data-pick-tier]");
    if (pickTierBtn) {
      const tid = pickTierBtn.dataset.pickTier;
      setTier(state.tier === tid ? "all" : tid);
      return;
    }
    const nav = e.target.closest("[data-nav-doc]");
    if (!nav) return;
    e.preventDefault();
    openDoc(nav.dataset.navDoc, true);
  });

  $("roadmapBtn").addEventListener("click", () => {
    openDoc(ROADMAP_ID);
  });

  $("tierSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest(".tier-btn");
    if (!btn) return;
    setTier(btn.dataset.tier);
  });

  $("catSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest(".cs-btn");
    if (!btn) return;
    state.cat = btn.dataset.cat;
    if (state.cat === "core") state.group = "core";
    else if (state.cat === "verb" && state.group === "core") state.group = "verbs_all";
    else if (state.cat === "all" && (state.group === "core" || state.group === "verbs_all")) state.group = "all";
    LS.set("notes_cat", state.cat);
    LS.set("notes_group", state.group);
    renderList();
  });

  $("groupFilter").addEventListener("change", (e) => {
    const val = e.target.value;
    state.group = val;
    if (val === "core") state.cat = "core";
    else if (val === "verbs_all" || /^g\d+$/.test(val)) state.cat = "verb";
    else state.cat = "all";
    LS.set("notes_cat", state.cat);
    LS.set("notes_group", state.group);
    renderList();
  });

  $("statusFilters").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.filter = chip.dataset.filter;
    document.querySelectorAll("#statusFilters .chip").forEach((c) => c.classList.toggle("active", c === chip));
    renderList();
  });

  let searchTimer;
  $("search").addEventListener("input", (e) => {
    state.query = e.target.value;
    renderList();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => renderDoc(), 180);
  });

  $("tocSelect").addEventListener("change", (e) => {
    const id = e.target.value;
    if (!id) return;
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    e.target.value = "";
  });

  $("prevBtn").addEventListener("click", () => go(-1));
  $("nextBtn").addEventListener("click", () => go(1));

  $("menuBtn").addEventListener("click", () => {
    const open = $("sidebar").classList.toggle("open");
    $("sidebarBackdrop").classList.toggle("show", open);
  });
  $("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

  $("doneBtn").addEventListener("click", () => {
    const id = state.current;
    if (id === ROADMAP_ID) return;
    const doc = byId.get(id);
    if (!doc) return;
    if (state.done.has(id)) {
      state.done.delete(id);
      toast(`Đã bỏ đánh dấu "${doc.shortTitle}"`);
    } else {
      state.done.add(id);
      toast(`Đã học xong "${doc.shortTitle}" ✅`);
    }
    saveDone();
    updateToolbar(doc);
    const prevScroll = content.scrollTop;
    renderDoc();
    content.scrollTop = prevScroll;
    renderList();
  });

  $("favBtn").addEventListener("click", () => {
    const id = state.current;
    if (id === ROADMAP_ID) return;
    const doc = byId.get(id);
    if (!doc) return;
    if (state.favs.has(id)) {
      state.favs.delete(id);
      toast(`Đã bỏ yêu thích "${doc.shortTitle}"`);
    } else {
      state.favs.add(id);
      toast(`Đã thêm "${doc.shortTitle}" vào yêu thích ⭐`);
    }
    saveFavs();
    updateToolbar(doc);
    renderList();
  });

  window.addEventListener("keydown", (e) => {
    const activeTag = document.activeElement?.tagName;
    if (e.key === "Escape") {
      closeMobileSidebar();
      if (activeTag === "INPUT") document.activeElement.blur();
      return;
    }
    if (["INPUT", "SELECT", "TEXTAREA"].includes(activeTag)) return;
    if (e.key === "/") {
      e.preventDefault();
      $("search").focus();
    } else if (e.key === "ArrowRight") {
      go(1);
    } else if (e.key === "ArrowLeft") {
      go(-1);
    }
  });

  window.addEventListener("hashchange", () => {
    if (applyHash()) {
      openDoc(state.current, true);
    }
  });

  window.addEventListener("sync:applied", () => {
    const fresh = loadPersisted();
    state.done = fresh.done;
    state.favs = fresh.favs;
    if (["all", "t1", "t2", "t3"].includes(fresh.tier)) state.tier = fresh.tier;
    const t = LS.get("theme", null);
    if (t) root.dataset.theme = t;
    syncThemeBtn();
    const prevScroll = content.scrollTop;
    renderDoc();
    content.scrollTop = prevScroll;
    renderList();
  });

  // ---------- Init ----------
  buildGroupSelect();
  renderDoc();
  renderList();
})();
