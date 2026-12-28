(function () {
  const DATA = window.NOTES_DATA || [];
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
  const verbToDoc = new Map(DATA.filter((d) => d.verb).map((d) => [d.verb.toLowerCase(), d]));
  const tierById = new Map(TIERS.map((t) => [t.id, t]));
  const tierTotals = new Map();
  DATA.forEach((d) => tierTotals.set(d.tierId, (tierTotals.get(d.tierId) || 0) + 1));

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

  const safeDecode = (s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return String(s || "");
    }
  };

  function loadPersisted() {
    // Dọn 2 khóa cũ từ trước khi bỏ tab Tổng hợp / 10 nhóm
    try {
      if (localStorage.getItem("hub:notes_cat") !== null) localStorage.removeItem("hub:notes_cat");
      if (localStorage.getItem("hub:notes_group") !== null) localStorage.removeItem("hub:notes_group");
    } catch {}
    const rawDone = LS.get("notes_done", []);
    const rawFavs = LS.get("notes_favs", []);
    const rawTyped = LS.get("notes_typed", {});
    const typedMap = new Map();
    if (rawTyped && typeof rawTyped === "object" && !Array.isArray(rawTyped)) {
      Object.entries(rawTyped).forEach(([docId, arr]) => {
        if (Array.isArray(arr) && arr.length) typedMap.set(docId, new Set(arr.map(String)));
      });
    }
    const doneArr = Array.isArray(rawDone) ? rawDone.filter((id) => byId.has(id)) : [];
    const favsArr = Array.isArray(rawFavs) ? rawFavs.filter((id) => byId.has(id)) : [];
    return {
      done: new Set(doneArr),
      favs: new Set(favsArr),
      typedMap,
      tier: LS.get("notes_tier", "all"),
      cur: LS.get("notes_cur", ROADMAP_ID),
      hideEn: LS.get("notes_hide_en", true),
      practice: LS.get("notes_practice", true),
      practiceView: LS.get("notes_practice_view", "table"),
      practiceAudio: LS.get("notes_practice_audio", true),
    };
  }

  const init = loadPersisted();
  const state = {
    tier: ["all", "t1", "t2", "t3"].includes(init.tier) ? init.tier : "all",
    filter: "all",
    query: "",
    current: init.cur === ROADMAP_ID || byId.has(init.cur) ? init.cur : ROADMAP_ID,
    done: init.done,
    favs: init.favs,
    typedMap: init.typedMap,
    hideEn: init.hideEn !== false,
    practice: init.practice !== false,
    practiceView: init.practiceView === "card" ? "card" : "table",
    practiceAudio: init.practiceAudio !== false,
    practiceTodoOnly: false,
    practiceShowCues: false,
    cardScope: "p1p2",
    cardShuffle: false,
    cardIdx: 0,
    cardOrder: [],
    cardJustSolved: false,
    lastPracticeDocId: null,
    drillCtx: null,
  };

  function saveTypedMap() {
    const obj = {};
    state.typedMap.forEach((set, docId) => {
      if (set && set.size) obj[docId] = [...set];
    });
    LS.set("notes_typed", obj);
  }

  function getDocSolvedSet(docId, create = false) {
    let s = state.typedMap.get(docId);
    if (!s && create) {
      s = new Set();
      state.typedMap.set(docId, s);
    }
    return s || new Set();
  }

  function syncHideEnUi() {
    document.body.classList.toggle("hide-en", state.hideEn || state.practice);
    document.body.classList.toggle("practice-mode", state.practice && state.current !== ROADMAP_ID);
    document.body.classList.toggle(
      "practice-card-only",
      state.practice && state.practiceView === "card" && state.current !== ROADMAP_ID
    );
    document.body.classList.toggle("show-en-cues", state.practiceShowCues);

    const pBtn = $("practiceBtn");
    if (pBtn) {
      pBtn.textContent = state.practice ? "✍️ Đang luyện gõ" : "✍️ Luyện gõ EN";
      pBtn.classList.toggle("on", state.practice);
    }
    const btn = $("hideEnBtn");
    if (!btn) return;
    btn.textContent = state.hideEn ? "🙈 Ẩn câu EN" : "👁 Hiện câu EN";
    btn.classList.toggle("on", state.hideEn);
  }

  function enhanceEnExamples(container) {
    container.querySelectorAll("tbody tr td:last-child em, ul li em").forEach((em) => {
      if (em.closest("em em") || em.closest(".drill-item")) return;
      em.classList.add("en-blur");
      em.setAttribute("role", "button");
      em.setAttribute("tabindex", "0");
      em.title = "Bấm để xem / ẩn tiếng Anh";
    });
  }

  // ---------- Bộ chấm điểm & luyện gõ Tiếng Việt -> Tiếng Anh ----------
  function hashEn(s) {
    const clean = String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    let h = 2166136261;
    for (let i = 0; i < clean.length; i++) {
      h ^= clean.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  const NUM_WORD_MAP = {
    zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5",
    six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
    first: "1st", second: "2nd", third: "3rd", fourth: "4th", fifth: "5th",
    sixth: "6th", seventh: "7th", eighth: "8th", ninth: "9th", tenth: "10th",
  };

  function normalizeEnTokens(raw) {
    let s = String(raw || "")
      .replace(/[\u2018\u2019\u2032`]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/(\d)\.(\d{2})\b/g, "$1:$2")
      .replace(/\b(\d{1,2})h(\d{2})\b/gi, "$1:$2");
    s = s.replace(/([a-zA-Z0-9])[-–—]([a-zA-Z0-9])/g, "$1 $2");
    s = s.replace(/([a-zA-Z0-9])[-–—]([a-zA-Z0-9])/g, "$1 $2");

    // Mở rộng dạng viết tắt phổ biến để "I'll" == "I will", "I've" == "I have", "don't" == "do not"...
    s = s
      .replace(/\bcan't\b/gi, "can not")
      .replace(/\bcannot\b/gi, "can not")
      .replace(/\bwon't\b/gi, "will not")
      .replace(/\bshan't\b/gi, "shall not")
      .replace(/\blet's\b/gi, "let us")
      .replace(/\bi'm\b/gi, "I am")
      .replace(/\b(you|we|they)'re\b/gi, "$1 are")
      .replace(/\b(i|you|we|they)'ve\b/gi, "$1 have")
      .replace(/\b(i|you|he|she|it|we|they|what|who|that|there)'ll\b/gi, "$1 will")
      .replace(/\b(i|you|he|she|we|they)'d\s+better\b/gi, "$1 had better")
      .replace(/\b(i|you|he|she|we|they)'d\b/gi, "$1 would")
      .replace(/\b(is|are|was|were|do|does|did|have|has|had|could|would|should|must|need)n't\b/gi, "$1 not")
      .replace(/\b(it|he|she|that|there|here|what|who|where|when|how)'s\s+(got|gotten|been)\b/gi, "$1 has $2")
      .replace(/\b(it|he|she|that|there|here|what|who|where|when|how)'s\b/gi, "$1 is")
      .replace(/\b([a-zA-Z]+)'s\s+(here|there|ready|close|busy|done|gone|over|late|fine|good|great)\b/gi, "$1 is $2");

    s = s.replace(/[^a-zA-Z0-9:'\s]/g, " ");
    const parts = s.split(/\s+/).map((w) => w.replace(/^[':]+|[':]+$/g, "")).filter(Boolean);
    return parts.map((w) => {
      const low = w.toLowerCase().replace(/'/g, "");
      return { raw: w, key: NUM_WORD_MAP[low] || low };
    });
  }

  function buildWordDiff(userStr, targetTokens, doc) {
    const u = normalizeEnTokens(userStr);
    const t = targetTokens;
    const m = u.length;
    const n = t.length;

    if (m === n && u.every((tok, idx) => tok.key === t[idx].key)) {
      return { ok: true, html: "", matched: n, total: n };
    }

    // LCS alignment để không báo sai dây chuyền khi thiếu/thừa 1 từ
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = u[i].key === t[j].key ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const anchors = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (u[i].key === t[j].key) {
        anchors.push([i, j]);
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i++;
      } else {
        j++;
      }
    }
    anchors.push([m, n]);

    const chunks = [];
    let pi = 0;
    let pj = 0;
    for (const [ai, aj] of anchors) {
      const uGap = u.slice(pi, ai);
      const tGap = t.slice(pj, aj);
      const pairLen = Math.min(uGap.length, tGap.length);
      for (let k = 0; k < pairLen; k++) {
        chunks.push(`<span class="w-err" title="Từ này chưa đúng">${esc(uGap[k].raw)}</span>`);
      }
      for (let k = pairLen; k < uGap.length; k++) {
        chunks.push(`<span class="w-extra" title="Từ thừa">${esc(uGap[k].raw)}</span>`);
      }
      for (let k = pairLen; k < tGap.length; k++) {
        chunks.push(`<span class="w-miss" title="Còn thiếu 1 từ">___</span>`);
      }
      if (ai < m && aj < n) {
        chunks.push(`<span class="w-ok">${esc(u[ai].raw)}</span>`);
      }
      pi = ai + 1;
      pj = aj + 1;
    }

    const matched = dp[0][0];
    let tip = `💡 Đúng ${matched}/${n} từ — sửa chỗ đánh dấu hoặc bấm "💡 Gợi ý".`;
    if (doc && doc.verb) {
      const base = doc.verb.toLowerCase();
      const extraForms = (doc.forms || "")
        .toLowerCase()
        .replace(/[()\/,]/g, " ")
        .split(/\s+/)
        .filter(Boolean);
      const verbForms = new Set([base, ...extraForms, base + "s", base + "es", base + "ed", base + "ing", base + "t"]);
      if (base === "get") ["gets", "got", "gotten", "getting"].forEach((f) => verbForms.add(f));
      const displayForms = [...new Set([base, ...extraForms, base === "get" ? "getting" : ""].filter(Boolean))].slice(0, 4);
      const tVerb = t.find((x) => verbForms.has(x.key));
      if (tVerb) {
        const uVerb = u.find((x) => verbForms.has(x.key));
        if (!uVerb) {
          tip = `💡 Nhớ dùng động từ "${doc.verb}" (hoặc dạng chia thì của nó) trong câu nhé!`;
        } else if (uVerb.key !== tVerb.key) {
          tip = `💡 Gần đúng rồi! Kiểm tra lại thì/dạng của "${doc.verb}" (ví dụ: ${displayForms.join(" / ")}).`;
        }
      }
    }

    return {
      ok: false,
      matched,
      total: n,
      html: `<div class="drill-diff">${chunks.join("")}</div><div class="drill-tip">${esc(tip)}</div>`,
    };
  }

  function buildProgressiveHint(enPlain, level) {
    const words = String(enPlain || "").trim().split(/\s+/).filter(Boolean);
    const revealCount = Math.max(0, level - 1);
    let revealedSoFar = 0;
    const masked = words.map((w) => {
      const m = w.match(/^([^a-zA-Z0-9]*)([a-zA-Z0-9]+(?:[':.-][a-zA-Z0-9]+)*)([^a-zA-Z0-9]*)$/);
      if (!m) return w;
      const [, lead, core, trail] = m;
      if (core.length <= 1) return w;
      if (revealedSoFar < revealCount) {
        revealedSoFar++;
        return w;
      }
      const first = core[0];
      const rest = core.slice(1).replace(/[a-zA-Z0-9]/g, "_");
      return `${lead}${first}${rest}${trail}`;
    });
    return masked.join(" ");
  }

  function renderDrillItemHtml(item, isSolved) {
    return `<div class="drill-item ${isSolved ? "solved" : ""}" data-drill-uid="${esc(item.uid)}">
      <div class="drill-vi">
        <span class="drill-vi-text">🇻🇳 ${esc(item.viPlain)}</span>
        <span class="drill-meta-tag">${item.wordCount} từ</span>
      </div>
      <div class="drill-form" ${isSolved ? "hidden" : ""}>
        <input type="text" class="drill-input" lang="en" value="" placeholder="Gõ tiếng Anh (${item.wordCount} từ)… Enter để kiểm tra" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" aria-label="Gõ tiếng Anh cho câu: ${esc(item.viPlain)}" />
        <div class="drill-actions">
          <button type="button" class="drill-btn primary" data-drill-act="check">Kiểm tra</button>
          <button type="button" class="drill-btn" data-drill-act="hint" title="Gợi ý chữ cái đầu / mở dần từng từ">💡 Gợi ý</button>
          <button type="button" class="drill-btn" data-drill-act="listen" title="Nghe phát âm tiếng Anh">🔊</button>
          <button type="button" class="drill-btn" data-drill-act="reveal" title="Xem đáp án để gõ theo">👁 Đáp án</button>
        </div>
      </div>
      <div class="drill-feedback" hidden></div>
      <div class="drill-ans" ${isSolved ? "" : "hidden"}>
        <span>✅</span>
        <em class="drill-en-html">${item.enInnerHtml}</em>
        <button type="button" class="drill-icon-btn" data-drill-act="listen" title="Nghe phát âm">🔊</button>
        <button type="button" class="drill-icon-btn" data-drill-act="retry" title="Ẩn đi để tự gõ lại">↺ Gõ lại</button>
      </div>
    </div>`;
  }

  const VI_DIACRITIC_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  function isValidViPromptText(viPlain) {
    if (!viPlain) return false;
    if (/^(❌|✗|không\s+(dùng|nói)\b|chứ\s+không\b)/i.test(viPlain)) return false;
    return VI_DIACRITIC_RE.test(viPlain);
  }

  function extractDrillPairsFromCell(html, decoder) {
    const decodeText = (h) => {
      decoder.innerHTML = h;
      return decoder.textContent.trim();
    };
    // Trường hợp gộp 2 câu: *EN 1* / *EN 2* (VI 1 / VI 2)
    const dualRe =
      /^\s*(<strong>\s*<em>[\s\S]*?<\/em>\s*<\/strong>|<em>[\s\S]*?<\/em>)\s*\/\s*(<strong>\s*<em>[\s\S]*?<\/em>\s*<\/strong>|<em>[\s\S]*?<\/em>)\s*\(([^()]+)\)\s*$/;
    const dm = html.match(dualRe);
    if (dm && dm[3].includes("/")) {
      const parts = dm[3].split(/\s*\/\s*/);
      if (parts.length === 2) {
        const vi1 = decodeText(parts[0]);
        const vi2 = decodeText(parts[1]);
        if (isValidViPromptText(vi1) && isValidViPromptText(vi2)) {
          return [
            { enWrapHtml: dm[1], viPlain: vi1 },
            { enWrapHtml: dm[2], viPlain: vi2 },
          ];
        }
      }
    }

    const pairRe = /(<strong>\s*<em>[\s\S]*?<\/em>\s*<\/strong>|<em>[\s\S]*?<\/em>)\s*\(([^()]+)\)/g;
    const rawMatches = [...html.matchAll(pairRe)];
    if (!rawMatches.length) return [];
    const leftover = html.replace(pairRe, "").replace(/[,;/\s]+/g, "").trim();
    if (leftover.includes("<em>")) return [];

    const out = [];
    for (const m of rawMatches) {
      const cleanedViHtml = m[2].replace(/\s*[—–-]\s*nhẹ hơn\s*<em>[\s\S]*?<\/em>/i, "");
      const viPlain = decodeText(cleanedViHtml);
      if (!isValidViPromptText(viPlain)) return [];
      out.push({ enWrapHtml: m[1], viPlain });
    }
    return out;
  }

  function setupPracticeInDoc(docBody, doc) {
    const items = [];
    const byUid = new Map();
    const sections = [];
    const secMap = new Map();
    const solvedSet = getDocSolvedSet(doc.id, false);
    const decoder = document.createElement("div");
    const docChanged = state.lastPracticeDocId !== doc.id;
    state.lastPracticeDocId = doc.id;

    let curH2 = "";
    let curH2Id = "";
    let curH3 = "";

    Array.from(docBody.children).forEach((el) => {
      if (el.tagName === "H2") {
        curH2 = el.textContent.trim();
        curH2Id = el.id || "";
        curH3 = "";
        return;
      }
      if (el.tagName === "H3") {
        curH3 = el.textContent.trim();
        return;
      }
      if (!el.classList.contains("tbl-wrap")) return;
      const table = el.querySelector("table");
      if (!table) return;

      const partKey = /^Phần\s*1\b/i.test(curH2) ? "p1" : /^Phần\s*2\b/i.test(curH2) ? "p2" : "tips";
      const secCode = curH3 ? curH3.split(/\s+/)[0] : partKey;
      const secId = `${partKey}:${secCode}`;
      const secLabel = curH3 || curH2 || "Mẹo nhận diện";

      table.querySelectorAll("tbody tr").forEach((tr) => {
        const tds = tr.querySelectorAll("td");
        if (tds.length < 3) return;
        const lastTd = tds[tds.length - 1];
        const pairs = extractDrillPairsFromCell(lastTd.innerHTML, decoder);
        if (!pairs.length) return;

        let targetPhrase = "";
        let cueEn = "";
        let meaningVi = "";
        if (partKey === "p1" && tds.length >= 4) {
          tds[1].classList.add("en-mask-cell", "en-cue-cell");
          tds[1].title = "Bấm để xem/ẩn động từ gốc";
          cueEn = tds[1].textContent.trim();
          meaningVi = tds[2].textContent.trim();
        } else if (partKey === "p2" && tds.length >= 4) {
          tds[0].classList.add("en-mask-cell", "en-target-cell");
          tds[0].title = "Bấm để xem/ẩn cụm tiếng Anh";
          tds[1].classList.add("en-mask-cell", "en-cue-cell");
          tds[1].title = "Bấm để xem/ẩn động từ thay thế";
          targetPhrase = tds[0].textContent.trim();
          cueEn = tds[1].textContent.trim();
          meaningVi = tds[2].textContent.trim();
        } else {
          cueEn = tds[0].textContent.trim();
          meaningVi = tds[1].textContent.trim();
        }

        const rowItems = pairs.map((p) => {
          decoder.innerHTML = p.enWrapHtml;
          const enPlain = decoder.textContent.trim();
          const emNode = decoder.querySelector("em");
          const enInnerHtml = emNode ? emNode.innerHTML : p.enWrapHtml;
          const viPlain = p.viPlain;
          const hash = hashEn(enPlain);
          const uid = `dr-${items.length}`;
          const item = {
            uid,
            idx: items.length,
            hash,
            enPlain,
            enInnerHtml,
            viPlain,
            tokens: normalizeEnTokens(enPlain),
            wordCount: enPlain.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w)).length,
            partKey,
            h2Id: curH2Id,
            secId,
            secLabel,
            targetPhrase,
            cueEn,
            meaningVi,
            hintLevel: 0,
            tr,
          };
          items.push(item);
          byUid.set(uid, item);
          if (!secMap.has(secId)) {
            const sObj = { id: secId, partKey, label: secLabel, count: 0 };
            secMap.set(secId, sObj);
            sections.push(sObj);
          }
          secMap.get(secId).count++;
          return item;
        });

        tr._drillItems = rowItems;
        if (state.practice) {
          lastTd.innerHTML = `<div class="drill-cell-list">${rowItems
            .map((it) => renderDrillItemHtml(it, solvedSet.has(it.hash)))
            .join("")}</div>`;
          const allSolved = rowItems.every((it) => solvedSet.has(it.hash));
          tr.classList.toggle("row-solved", allSolved);
          tr.classList.toggle("row-hidden-todo", state.practiceTodoOnly && allSolved);
        }
      });
    });

    state.drillCtx = { doc, items, byUid, sections };
    if (docChanged) {
      state.cardIdx = 0;
      state.cardJustSolved = false;
      const validScopes = new Set(["p1p2", "all", "p1", "p2", ...sections.map((s) => s.id)]);
      if (!validScopes.has(state.cardScope)) state.cardScope = "p1p2";
    }

    if (!items.length) {
      $("practiceBtn").hidden = true;
      return;
    }
    $("practiceBtn").hidden = false;

    if (!state.practice) return;

    const panel = document.createElement("div");
    panel.className = "practice-panel";
    panel.id = "practicePanel";
    docBody.prepend(panel);

    if (state.practiceView === "card") {
      const stage = document.createElement("div");
      stage.className = "flashcard-stage";
      stage.id = "flashcardStage";
      panel.after(stage);
      rebuildCardDeck(docChanged);
    }
    refreshPracticeHeader();
    if (state.practiceView === "card") renderFlashcardStage();
  }

  function countPracticeStats() {
    const ctx = state.drillCtx;
    if (!ctx) return { total: 0, solved: 0, p1: 0, p2: 0, tips: 0 };
    const solvedSet = getDocSolvedSet(ctx.doc.id, false);
    let solved = 0;
    let p1 = 0;
    let p2 = 0;
    let tips = 0;
    ctx.items.forEach((it) => {
      if (solvedSet.has(it.hash)) solved++;
      if (it.partKey === "p1") p1++;
      else if (it.partKey === "p2") p2++;
      else tips++;
    });
    return { total: ctx.items.length, solved, p1, p2, tips };
  }

  function refreshPracticeHeader() {
    const panel = $("practicePanel");
    const ctx = state.drillCtx;
    if (!panel || !ctx) return;
    const stats = countPracticeStats();
    const pct = stats.total ? (stats.solved / stats.total) * 100 : 0;
    const remaining = stats.total - stats.solved;
    const isCard = state.practiceView === "card";

    let subControls = "";
    if (!isCard) {
      subControls = `<div class="pp-controls">
        <div class="pp-ctrl-group">
          <button type="button" class="pp-chip ${!state.practiceTodoOnly ? "on" : ""}" data-pp-act="filter-all">Tất cả (${stats.total})</button>
          <button type="button" class="pp-chip ${state.practiceTodoOnly ? "on" : ""}" data-pp-act="filter-todo">Chưa gõ (${remaining})</button>
          ${stats.p1 ? `<button type="button" class="pp-chip" data-pp-jump="p1">↓ Phần 1 (${stats.p1})</button>` : ""}
          ${stats.p2 ? `<button type="button" class="pp-chip" data-pp-jump="p2">↓ Phần 2 (${stats.p2})</button>` : ""}
        </div>
        <div class="pp-ctrl-group">
          <button type="button" class="pp-chip ${state.practiceShowCues ? "on" : ""}" data-pp-act="toggle-cues" title="Hiện hoặc ẩn cột động từ gốc tiếng Anh">${
            state.practiceShowCues ? "👁 Đang hiện từ gốc" : "🙈 Đang ẩn hết tiếng Anh"
          }</button>
          <button type="button" class="pp-chip ${state.practiceAudio ? "on" : ""}" data-pp-act="toggle-audio">${
            state.practiceAudio ? "🔊 Tự đọc khi đúng" : "🔇 Tắt tự đọc"
          }</button>
          ${stats.solved > 0 ? `<button type="button" class="pp-chip danger" data-pp-act="reset-doc">↺ Làm lại từ đầu</button>` : ""}
        </div>
      </div>`;
    } else {
      const hasP1P2 = stats.p1 + stats.p2 > 0;
      const scopeOpts = [
        hasP1P2 ? `<option value="p1p2" ${state.cardScope === "p1p2" ? "selected" : ""}>Phần 1 + Phần 2 (${stats.p1 + stats.p2} câu)</option>` : "",
        `<option value="all" ${state.cardScope === "all" ? "selected" : ""}>Tất cả kèm Mẹo (${stats.total} mục)</option>`,
        stats.p1 ? `<option value="p1" ${state.cardScope === "p1" ? "selected" : ""}>Phần 1 — ${esc(ctx.doc.verb)} đơn (${stats.p1} câu)</option>` : "",
        stats.p2 ? `<option value="p2" ${state.cardScope === "p2" ? "selected" : ""}>Phần 2 — Cụm ${esc(ctx.doc.verb)} (${stats.p2} câu)</option>` : "",
        ...ctx.sections.map(
          (s) => `<option value="${esc(s.id)}" ${state.cardScope === s.id ? "selected" : ""}>${esc(s.label)} (${s.count})</option>`
        ),
      ].join("");

      subControls = `<div class="pp-controls">
        <div class="pp-ctrl-group">
          <select class="pp-select" id="cardScopeSelect" aria-label="Chọn phạm vi câu luyện gõ">${scopeOpts}</select>
          <button type="button" class="pp-chip ${state.practiceTodoOnly ? "on" : ""}" data-pp-act="card-todo">Chỉ câu chưa thuộc</button>
          <button type="button" class="pp-chip ${state.cardShuffle ? "on" : ""}" data-pp-act="card-shuffle">🔀 Trộn ngẫu nhiên</button>
        </div>
        <div class="pp-ctrl-group">
          <button type="button" class="pp-chip ${state.practiceAudio ? "on" : ""}" data-pp-act="toggle-audio">${
            state.practiceAudio ? "🔊 Tự đọc khi đúng" : "🔇 Tắt tự đọc"
          }</button>
          ${stats.solved > 0 ? `<button type="button" class="pp-chip danger" data-pp-act="reset-doc">↺ Làm lại từ đầu</button>` : ""}
        </div>
      </div>`;
    }

    panel.innerHTML = `<div class="pp-top">
      <div class="pp-title-wrap">
        <span class="pp-title">✍️ Nhìn Tiếng Việt → Gõ Tiếng Anh (<code>${esc(ctx.doc.verb || ctx.doc.shortTitle)}</code>)</span>
        <span class="pp-score ${stats.solved === stats.total ? "all-done" : ""}">✅ Đã thuộc ${stats.solved} / ${stats.total}</span>
      </div>
      <div class="pp-modes" role="tablist">
        <button type="button" class="pp-mode-btn ${!isCard ? "active" : ""}" data-pp-view="table">📋 Gõ trong bảng</button>
        <button type="button" class="pp-mode-btn ${isCard ? "active" : ""}" data-pp-view="card">🎯 Từng câu một</button>
        <button type="button" class="pp-mode-btn" data-pp-act="exit-practice" title="Quay về chế độ đọc tài liệu">📖 Xem bài gốc</button>
      </div>
    </div>
    <div class="pp-prog-bar"><div class="pp-prog-fill" style="width:${pct}%"></div></div>
    ${subControls}`;

    const sel = $("cardScopeSelect");
    if (sel) {
      sel.onchange = () => {
        state.cardScope = sel.value;
        rebuildCardDeck(true);
        renderFlashcardStage(true);
      };
    }
  }

  function rebuildCardDeck(resetIdx = true) {
    const ctx = state.drillCtx;
    if (!ctx) return;
    const solvedSet = getDocSolvedSet(ctx.doc.id, false);
    let pool = ctx.items.filter((it) => {
      if (state.cardScope === "p1p2") return it.partKey === "p1" || it.partKey === "p2";
      if (state.cardScope === "p1") return it.partKey === "p1";
      if (state.cardScope === "p2") return it.partKey === "p2";
      if (state.cardScope === "all") return true;
      return it.secId === state.cardScope;
    });
    if (!pool.length) pool = ctx.items.slice();
    if (state.practiceTodoOnly) {
      pool = pool.filter((it) => !solvedSet.has(it.hash));
    }
    const order = pool.map((it) => it.uid);
    if (state.cardShuffle) {
      for (let i = order.length - 1; i > 0; i--) {
        const r = Math.floor(Math.random() * (i + 1));
        [order[i], order[r]] = [order[r], order[i]];
      }
    }
    state.cardOrder = order;
    if (resetIdx || state.cardIdx >= order.length) state.cardIdx = 0;
    state.cardJustSolved = false;
  }

  function renderFlashcardStage(autoFocus = false) {
    const stage = $("flashcardStage");
    const ctx = state.drillCtx;
    if (!stage || !ctx) return;

    if (!state.cardOrder.length) {
      stage.innerHTML = `<div class="fc-prompt-box" style="text-align:center">
        <div class="fc-vi-main">🎉 Bạn đã gõ đúng hết toàn bộ câu trong mục này!</div>
        <div class="fc-meaning-sub">Bấm tắt lọc "Chỉ câu chưa thuộc" hoặc chọn mục khác để ôn lại nhé.</div>
      </div>`;
      return;
    }

    if (state.cardIdx < 0) state.cardIdx = 0;
    if (state.cardIdx >= state.cardOrder.length) state.cardIdx = 0;
    const uid = state.cardOrder[state.cardIdx];
    const item = ctx.byUid.get(uid);
    if (!item) return;

    const solvedSet = getDocSolvedSet(ctx.doc.id, false);
    const isSolved = solvedSet.has(item.hash);

    stage.innerHTML = `<div class="fc-head">
      <div class="fc-badges">
        <span class="fc-badge">Câu ${state.cardIdx + 1} / ${state.cardOrder.length}</span>
        <span class="fc-badge">${esc(item.secLabel)}</span>
        <span class="fc-badge">${item.wordCount} từ</span>
        ${isSolved ? `<span class="fc-badge" style="color:var(--green)">✅ Đã thuộc</span>` : ""}
      </div>
      <div>Phím tắt: <b>Enter</b> kiểm tra / qua câu</div>
    </div>
    <div class="fc-prompt-box">
      <div class="fc-vi-label">🇻🇳 Dịch câu sau sang tiếng Anh (dùng "${esc(ctx.doc.verb)}"):</div>
      <div class="fc-vi-main">${esc(item.viPlain)}</div>
      ${item.meaningVi ? `<div class="fc-meaning-sub">Nghĩa cụm / động từ: <strong>${esc(item.meaningVi)}</strong></div>` : ""}
    </div>
    <div class="fc-input-row">
      <input type="text" class="fc-input" id="fcInput" lang="en" value="" placeholder="Gõ câu tiếng Anh (${item.wordCount} từ) rồi nhấn Enter…" autocomplete="off" autocorrect="off" autocapitalize="sentences" spellcheck="false" />
      <button type="button" class="drill-btn primary" style="height:44px;padding:0 16px" data-fc-act="check">↵ Kiểm tra</button>
    </div>
    <div class="drill-feedback" id="fcFeedback" hidden></div>
    <div class="fc-foot">
      <div class="drill-actions">
        <button type="button" class="drill-btn" data-fc-act="hint">💡 Gợi ý từ</button>
        <button type="button" class="drill-btn" data-fc-act="listen">🔊 Nghe câu</button>
        <button type="button" class="drill-btn" data-fc-act="reveal">👁 Xem đáp án</button>
      </div>
      <div class="drill-actions">
        <button type="button" class="drill-btn" data-fc-act="prev">← Câu trước</button>
        <button type="button" class="drill-btn" data-fc-act="next">Câu tiếp →</button>
      </div>
    </div>`;

    if (autoFocus) {
      const inp = $("fcInput");
      if (inp) inp.focus();
    }
  }

  function markItemSolved(item, isSolved) {
    const ctx = state.drillCtx;
    if (!ctx) return;
    const solvedSet = getDocSolvedSet(ctx.doc.id, true);
    if (isSolved) solvedSet.add(item.hash);
    else solvedSet.delete(item.hash);
    saveTypedMap();

    // Đồng bộ trạng thái trên dòng bảng (ngay cả khi đang ở chế độ Thẻ từng câu)
    const box = content.querySelector(`.drill-item[data-drill-uid="${item.uid}"]`);
    if (box) {
      box.classList.toggle("solved", isSolved);
      const form = box.querySelector(".drill-form");
      const fb = box.querySelector(".drill-feedback");
      const ans = box.querySelector(".drill-ans");
      if (form) form.hidden = isSolved;
      if (fb) {
        fb.hidden = true;
        fb.innerHTML = "";
      }
      if (ans) ans.hidden = !isSolved;
    }
    if (item.tr && item.tr._drillItems) {
      const allRowSolved = item.tr._drillItems.every((it) => solvedSet.has(it.hash));
      item.tr.classList.toggle("row-solved", allRowSolved);
      item.tr.classList.toggle("row-hidden-todo", state.practiceTodoOnly && allRowSolved);
    }
    refreshPracticeHeader();
  }

  function checkTableDrillItem(box, item) {
    const input = box.querySelector(".drill-input");
    const fb = box.querySelector(".drill-feedback");
    if (!input || !fb) return;
    const val = input.value.trim();
    if (!val) {
      item.hintLevel = Math.max(1, item.hintLevel + 1);
      fb.hidden = false;
      fb.innerHTML = `<div>💡 Gợi ý: <span class="drill-hint-code">${esc(buildProgressiveHint(item.enPlain, item.hintLevel))}</span></div>`;
      input.focus();
      return;
    }
    const res = buildWordDiff(val, item.tokens, state.drillCtx?.doc);
    if (res.ok) {
      input.classList.remove("err");
      item.hintLevel = 0;
      markItemSolved(item, true);
      if (state.practiceAudio) say(item.enPlain);
      // Tự động chuyển con trỏ sang ô chưa gõ kế tiếp phía dưới trong bảng
      const allInputs = Array.from(content.querySelectorAll(".drill-item:not(.solved) .drill-input")).filter(
        (el) => el.offsetParent !== null
      );
      const nextInput = allInputs.find((el) => {
        const uid = el.closest(".drill-item")?.dataset.drillUid;
        const it = state.drillCtx?.byUid.get(uid);
        return it && it.idx > item.idx;
      });
      if (nextInput) {
        nextInput.focus({ preventScroll: true });
        const cRect = content.getBoundingClientRect();
        const iRect = nextInput.getBoundingClientRect();
        if (iRect.bottom > cRect.bottom - 36 || iRect.top < cRect.top + 48) {
          nextInput.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    } else {
      input.classList.add("err");
      fb.hidden = false;
      fb.innerHTML = res.html;
    }
  }

  function setCurrentSaved(val) {
    if (LS.get("notes_cur", null) !== val) LS.set("notes_cur", val);
  }

  function applyHash(isInit = false) {
    const raw = safeDecode(location.hash.replace(/^#/, "")).replace(/^doc:/i, "");
    if (!raw) return false;
    const low = raw.toLowerCase();
    if (low === "roadmap" || raw === ROADMAP_ID || low === "100_dong_tu_thong_dung_20_80") {
      state.current = ROADMAP_ID;
      return true;
    }
    if (["t1", "t2", "t3"].includes(low)) {
      state.tier = low;
      LS.set("notes_tier", low);
      state.current = ROADMAP_ID;
      return true;
    }
    const target = byId.get(raw) || verbToDoc.get(low);
    if (target) {
      state.current = target.id;
      if (isInit && state.tier !== "all" && target.tierId !== state.tier) {
        state.tier = "all";
        LS.set("notes_tier", "all");
      }
      return true;
    }
    return false;
  }
  applyHash(true);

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
    // Xử lý ký tự escape \$ và \* trước khi áp bold/italic
    s = s.replace(/\\\$/g, "\u0003");
    s = s.replace(/\\\*/g, "\u0004");
    // ***bold+italic*** trước, rồi **bold** (hỗ trợ cả *italic* lồng trong **bold** và tránh ăn nhầm ***Click** ...*), rồi *italic*
    s = s.replace(/\*\*\*([^*\n]+?)\*\*\*/g, "<strong><em>$1</em></strong>");
    s = s.replace(/\*\*(?!\*)((?:(?!\*\*).)+?)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/~~(.+?)~~/g, "<del>$1</del>");
    s = s.replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/\u0003/g, "$").replace(/\u0004/g, "*");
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

  // Đánh dấu từ khóa tìm kiếm trong tài liệu đang mở
  function highlightInDoc(container, rawQuery) {
    const q = norm(rawQuery.trim());
    if (q.length < 2) return 0;
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p || ["SCRIPT", "STYLE", "MARK"].includes(p.tagName)) return NodeFilter.FILTER_REJECT;
        if (p.closest(".drill-item, .practice-panel, .flashcard-stage")) return NodeFilter.FILTER_REJECT;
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

  // ---------- Filtering (thuần 3 Tầng) ----------
  function matchScope(d) {
    return state.tier === "all" || d.tierId === state.tier;
  }

  function sortByTier(arr) {
    arr.sort((a, b) => {
      const ta = a.tier || 9;
      const tb = b.tier || 9;
      if (ta !== tb) return ta - tb;
      return (a.tierOrder || a.stt || 999) - (b.tierOrder || b.stt || 999);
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
    // Khi đang tìm kiếm, ưu tiên kết quả khớp tên động từ / tiêu đề lên trước
    if (q) {
      matches.sort((a, b) => {
        const aExact = a.verb && a.verb === q ? 0 : a._searchTitle.includes(q) ? 1 : 2;
        const bExact = b.verb && b.verb === q ? 0 : b._searchTitle.includes(q) ? 1 : 2;
        return aExact - bExact || (a.tier || 9) - (b.tier || 9);
      });
    } else {
      sortByTier(matches);
    }
    return matches;
  }

  function setTier(nextTier) {
    state.tier = ["all", "t1", "t2", "t3"].includes(nextTier) ? nextTier : "all";
    LS.set("notes_tier", state.tier);
    renderDoc();
    renderList();
  }

  // ---------- Render Sidebar ----------
  function renderList() {
    const scopeDocs = DATA.filter(matchScope);
    const list = filtered();

    ["t1", "t2", "t3"].forEach((tid, idx) => {
      const el = $("cntT" + (idx + 1));
      if (el) el.textContent = tierTotals.get(tid) || 0;
    });

    $("countBadge").textContent =
      scopeDocs.length === DATA.length
        ? `${DATA.length} động từ`
        : `${scopeDocs.length}/${DATA.length} động từ`;

    const doneInScope = scopeDocs.filter((d) => state.done.has(d.id)).length;
    const totalScope = scopeDocs.length || 1;
    $("progressText").textContent =
      scopeDocs.length === DATA.length
        ? `${doneInScope}/${DATA.length} đã học`
        : `${doneInScope}/${scopeDocs.length} tầng này`;
    $("progressFill").style.width = `${(doneInScope / totalScope) * 100}%`;

    document.querySelectorAll("#tierSwitch .tier-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tier === state.tier);
    });
    $("roadmapBtn").classList.toggle("active", state.current === ROADMAP_ID);

    if (!list.length) {
      $("list").innerHTML = `<div class="empty">Không tìm thấy động từ phù hợp.</div>`;
      return;
    }

    const q = state.query.trim();
    const useTierHeaders = !q && TIERS.length > 0;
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
      const badge = d.tierOrder || d.stt;
      const singleLabel = d.singleCount ? `${d.singleCount} đơn` : "";
      const sub = [d.vi, d.phrasal || singleLabel].filter(Boolean).join(" · ");
      const tierPill = !useTierHeaders && d.tierId ? `<span class="tier-tag ${esc(d.tierId)}">T${d.tier}</span>` : "";
      const marks = `${tierPill}${state.favs.has(d.id) ? "⭐" : ""}${state.done.has(d.id) ? "✅" : ""}`;
      html += `<button class="item kind-verb ${d.id === state.current ? "active" : ""}" data-id="${esc(d.id)}" title="${esc(d.title)}">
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
      const verbs = DATA.filter((d) => d.tierId === t.id).sort(
        (a, b) => (a.tierOrder || a.stt || 999) - (b.tierOrder || b.stt || 999)
      );
      const doneCnt = verbs.filter((d) => state.done.has(d.id)).length;
      const pct = verbs.length ? (doneCnt / verbs.length) * 100 : 0;

      const verbHtml = `<div class="rm-verb-grid">${verbs
        .map((v) => {
          const isDone = state.done.has(v.id);
          return `<button class="rm-verb-chip ${isDone ? "done" : ""}" type="button" data-nav-doc="${esc(v.id)}" title="${esc(
            [v.verb, v.forms, v.vi].filter(Boolean).join(" — ")
          )}">
            <span class="rm-verb-top"><span>${esc(v.verb)}</span>${isDone ? "<span>✅</span>" : ""}</span>
            <span class="rm-verb-vi">${esc(v.vi || "")}</span>
          </button>`;
        })
        .join("")}</div>`;

      return `<section class="rm-section ${esc(t.id)}">
        <div class="rm-head">
          <h2>${esc(t.icon)} ${esc(t.label)} <span class="rm-cov">${esc(t.coverage)}</span></h2>
          <button class="btn" type="button" data-filter-tier="${esc(t.id)}">${
            state.tier === t.id ? "✓ Đang lọc tầng này" : `Lọc danh sách T${t.num} (${verbs.length}) →`
          }</button>
        </div>
        <p class="rm-desc">${esc(t.desc)}</p>
        <div class="rm-prog-row">
          <div class="tier-card-bar"><div class="tier-card-fill" style="width:${pct}%"></div></div>
          <span>${doneCnt}/${verbs.length} đã học (${Math.round(pct)}%)</span>
        </div>
        ${verbHtml}
      </section>`;
    }).join("");

    return `<article class="doc roadmap">
      <div class="roadmap-intro">
        <h1>🎯 Lộ trình 3 Tầng Động Từ 20/80</h1>
        <p>Toàn bộ <strong>${DATA.length} động từ thông dụng</strong> được biên soạn chi tiết theo chuẩn <code>get</code> / <code>go</code> và chia làm 3 tầng ưu tiên. Bấm vào bất kỳ động từ nào để mở bản đồ thay thế, phrasal verbs, biến âm và câu cửa miệng.</p>
      </div>
      ${sections}
    </article>`;
  }

  // ---------- Render Document ----------
  function renderDoc(opts = {}) {
    const keepScroll = !!opts.keepScroll;
    const prevScroll = keepScroll ? content.scrollTop : 0;
    const stripHtml = renderTierStrip();

    if (state.current === ROADMAP_ID) {
      setCurrentSaved(ROADMAP_ID);
      if (safeDecode(location.hash.replace(/^#/, "")) !== "roadmap") {
        history.replaceState(null, "", "#roadmap");
      }
      document.title = `Lộ trình 3 Tầng — ${DATA.length} Động Từ 20/80`;
      content.innerHTML = stripHtml + renderRoadmap();
      content.scrollTop = keepScroll ? prevScroll : 0;

      $("tocSelect").hidden = true;
      $("tocSelect").innerHTML = "";
      $("practiceBtn").hidden = true;
      $("hideEnBtn").hidden = true;
      $("speakBtn").hidden = true;
      $("doneBtn").hidden = true;
      $("favBtn").hidden = true;
      $("roadmapBtn").classList.add("active");
      syncHideEnUi();
      if (opts.scrollTier) {
        const sec = content.querySelector(`.rm-section.${opts.scrollTier}`);
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }

    const doc = byId.get(state.current) || DATA[0];
    state.current = doc.id;
    setCurrentSaved(doc.id);
    if (safeDecode(location.hash.replace(/^#/, "")) !== doc.id) {
      history.replaceState(null, "", "#" + encodeURIComponent(doc.id));
    }
    document.title = `${doc.shortTitle} — Động Từ 20/80`;

    $("doneBtn").hidden = false;
    $("favBtn").hidden = false;
    $("practiceBtn").hidden = false;
    $("hideEnBtn").hidden = state.practice;
    syncHideEnUi();
    $("roadmapBtn").classList.remove("active");

    const headings = [];
    const bodyHtml = renderMarkdown(doc.md, headings);

    // Header meta thuần 3 tầng
    const tierObj = tierById.get(doc.tierId);
    const tTotal = tierTotals.get(doc.tierId) || 0;
    const tierPill = tierObj
      ? `<button type="button" class="meta-pill tier-pill ${esc(tierObj.id)}" data-pick-tier="${esc(tierObj.id)}" title="Lọc theo ${esc(
          tierObj.label
        )}">${esc(tierObj.icon)} ${esc(tierObj.label)}</button>`
      : "";
    const countParts = [
      doc.singleCount ? `${doc.singleCount} đơn` : "",
      doc.phrasal || "",
    ].filter(Boolean);
    const metaBar = `<div class="doc-meta-bar">
      ${tierPill}
      ${doc.tierOrder ? `<span class="meta-pill">#${doc.tierOrder} / ${tTotal}</span>` : ""}
      ${doc.forms ? `<span class="meta-pill">V2/V3: <b>${esc(doc.forms)}</b></span>` : ""}
      ${countParts.length ? `<span class="meta-pill">${esc(countParts.join(" · "))}</span>` : ""}
      <button type="button" class="meta-pill link" data-open-roadmap="1">🎯 Lộ trình 3 Tầng</button>
    </div>`;

    // Footer Prev / Next
    const navList = filtered();
    const idx = navList.findIndex((x) => x.id === doc.id);
    const prevDoc = idx > 0 ? navList[idx - 1] : null;
    const nextDoc = idx >= 0 && idx < navList.length - 1 ? navList[idx + 1] : null;

    const footHtml =
      prevDoc || nextDoc
        ? `<div class="doc-foot">
            ${
              prevDoc
                ? `<button class="nav-card prev" type="button" data-nav-doc="${esc(prevDoc.id)}"><small>← Động từ trước</small><strong>${esc(prevDoc.shortTitle)}</strong></button>`
                : `<div></div>`
            }
            ${
              nextDoc
                ? `<button class="nav-card next" type="button" data-nav-doc="${esc(nextDoc.id)}"><small>Động từ tiếp →</small><strong>${esc(nextDoc.shortTitle)}</strong></button>`
                : `<div></div>`
            }
          </div>`
        : "";

    content.innerHTML = `${stripHtml}<article class="doc">${metaBar}<div id="docBody">${bodyHtml}</div>${footHtml}</article>`;
    content.scrollTop = keepScroll ? prevScroll : 0;

    const docBody = $("docBody");
    setupPracticeInDoc(docBody, doc);
    enhanceEnExamples(docBody);
    $("hideEnBtn").hidden = state.practice;

    // Highlight nếu đang có từ khóa tìm kiếm (chỉ hiện thanh nhảy khi có kết quả hiển thị trên màn hình)
    const q = state.query.trim();
    if (q.length >= 2 && !(state.practice && state.practiceView === "card")) {
      const hits = highlightInDoc(docBody, q);
      if (hits > 0) {
        const bar = document.createElement("div");
        bar.className = "match-bar";
        bar.innerHTML = `<span>🔎 Tìm thấy <strong>${hits}</strong> vị trí khớp với "<strong>${esc(q)}</strong>" trong bài động từ này.</span>
          <button class="btn" type="button" id="jumpMatchBtn">↓ Tới kết quả đầu tiên</button>`;
        docBody.prepend(bar);
        let curMark = -1;
        $("jumpMatchBtn").onclick = () => {
          const marks = Array.from(docBody.querySelectorAll("mark")).filter((m) => m.offsetParent !== null);
          if (!marks.length) return;
          docBody.querySelectorAll("mark.cur").forEach((m) => m.classList.remove("cur"));
          curMark = (curMark + 1) % marks.length;
          marks[curMark].classList.add("cur");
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
    }
    closeMobileSidebar();
    renderDoc();
    renderList();
  }

  function go(step) {
    const list = filtered();
    if (!list.length) {
      toast("Không có động từ nào trong bộ lọc hiện tại.");
      return;
    }
    if (state.current === ROADMAP_ID) {
      const target = step > 0 ? list[0] : list[list.length - 1];
      if (target) openDoc(target.id);
      return;
    }
    if (list.length === 1 && list[0].id === state.current) return;
    let idx = list.findIndex((d) => d.id === state.current);
    if (idx === -1) idx = step > 0 ? 0 : list.length - 1;
    else idx = (idx + step + list.length) % list.length;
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

  function handleFlashcardAction(act) {
    const ctx = state.drillCtx;
    if (!ctx || !state.cardOrder.length) return;
    const item = ctx.byUid.get(state.cardOrder[state.cardIdx]);
    if (!item) return;
    const input = $("fcInput");
    const fb = $("fcFeedback");

    if (act === "prev") {
      state.cardIdx = (state.cardIdx - 1 + state.cardOrder.length) % state.cardOrder.length;
      state.cardJustSolved = false;
      item.hintLevel = 0;
      renderFlashcardStage(true);
      return;
    }
    if (act === "next") {
      if (state.practiceTodoOnly && state.cardJustSolved) {
        state.cardOrder = state.cardOrder.filter((uid) => uid !== item.uid);
        if (state.cardIdx >= state.cardOrder.length) state.cardIdx = 0;
      } else {
        state.cardIdx = (state.cardIdx + 1) % state.cardOrder.length;
      }
      state.cardJustSolved = false;
      item.hintLevel = 0;
      renderFlashcardStage(true);
      return;
    }
    if (act === "listen") {
      say(item.enPlain);
      if (input) input.focus();
      return;
    }
    if (act === "hint") {
      item.hintLevel++;
      if (fb) {
        fb.hidden = false;
        fb.dataset.mode = "hint";
        fb.innerHTML = `<div>💡 Gợi ý: <span class="drill-hint-code">${esc(buildProgressiveHint(item.enPlain, item.hintLevel))}</span></div>`;
      }
      if (input) input.focus();
      return;
    }
    if (act === "reveal") {
      if (fb) {
        if (!fb.hidden && fb.dataset.mode === "reveal") {
          fb.hidden = true;
          fb.dataset.mode = "";
        } else {
          fb.hidden = false;
          fb.dataset.mode = "reveal";
          fb.innerHTML = `<div>👁 Đáp án: <em class="drill-en-html">${item.enInnerHtml}</em> — Gõ lại vào ô trên rồi nhấn Enter để ghi nhớ!</div>`;
        }
      }
      if (input) input.focus();
      return;
    }
    if (act === "check") {
      if (state.cardJustSolved) {
        handleFlashcardAction("next");
        return;
      }
      if (!input || !fb) return;
      const val = input.value.trim();
      if (!val) {
        handleFlashcardAction("hint");
        return;
      }
      const res = buildWordDiff(val, item.tokens, ctx.doc);
      if (res.ok) {
        item.hintLevel = 0;
        state.cardJustSolved = true;
        input.classList.remove("err");
        input.classList.add("ok");
        markItemSolved(item, true);
        if (state.practiceAudio) say(item.enPlain);
        fb.hidden = false;
        fb.innerHTML = `<div>✅ <strong>Chính xác!</strong> <em class="drill-en-html">${item.enInnerHtml}</em> — <span class="drill-tip">Nhấn <b>Enter</b> lần nữa để sang câu tiếp theo →</span></div>`;
        const chkBtn = content.querySelector('[data-fc-act="check"]');
        if (chkBtn) chkBtn.textContent = "Câu tiếp → (Enter)";
      } else {
        input.classList.add("err");
        fb.hidden = false;
        fb.dataset.mode = "diff";
        fb.innerHTML = res.html;
      }
    }
  }

  content.addEventListener("click", (e) => {
    const ppViewBtn = e.target.closest("[data-pp-view]");
    if (ppViewBtn) {
      const nextView = ppViewBtn.dataset.ppView === "card" ? "card" : "table";
      if (state.practiceView !== nextView) {
        state.practiceView = nextView;
        LS.set("notes_practice_view", nextView);
        syncHideEnUi();
        renderDoc();
      }
      return;
    }

    const ppJumpBtn = e.target.closest("[data-pp-jump]");
    if (ppJumpBtn && state.drillCtx) {
      const pk = ppJumpBtn.dataset.ppJump;
      const targetItem = state.drillCtx.items.find((it) => it.partKey === pk && it.h2Id);
      const secEl = targetItem ? document.getElementById(targetItem.h2Id) : null;
      if (secEl) secEl.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    const ppActBtn = e.target.closest("[data-pp-act]");
    if (ppActBtn) {
      const act = ppActBtn.dataset.ppAct;
      if (act === "exit-practice") {
        state.practice = false;
        LS.set("notes_practice", false);
        syncHideEnUi();
        renderDoc({ keepScroll: true });
        toast("Đã chuyển về chế độ đọc bài 📖");
      } else if (act === "filter-all" || act === "filter-todo") {
        state.practiceTodoOnly = act === "filter-todo";
        const solvedSet = state.drillCtx ? getDocSolvedSet(state.drillCtx.doc.id, false) : new Set();
        content.querySelectorAll("tbody tr").forEach((tr) => {
          if (!tr._drillItems) return;
          const allSolved = tr._drillItems.every((it) => solvedSet.has(it.hash));
          tr.classList.toggle("row-hidden-todo", state.practiceTodoOnly && allSolved);
        });
        refreshPracticeHeader();
      } else if (act === "toggle-cues") {
        state.practiceShowCues = !state.practiceShowCues;
        syncHideEnUi();
        refreshPracticeHeader();
      } else if (act === "toggle-audio") {
        state.practiceAudio = !state.practiceAudio;
        LS.set("notes_practice_audio", state.practiceAudio);
        refreshPracticeHeader();
      } else if (act === "reset-doc" && state.drillCtx) {
        const doc = state.drillCtx.doc;
        if (confirm(`Xóa tiến độ đã gõ của bài "${doc.shortTitle}" để luyện lại từ đầu?`)) {
          state.typedMap.delete(doc.id);
          saveTypedMap();
          renderDoc({ keepScroll: true });
          toast(`Đã đặt lại tiến độ luyện gõ "${doc.shortTitle}" ↺`);
        }
      } else if (act === "card-todo") {
        state.practiceTodoOnly = !state.practiceTodoOnly;
        rebuildCardDeck(true);
        refreshPracticeHeader();
        renderFlashcardStage(true);
      } else if (act === "card-shuffle") {
        state.cardShuffle = !state.cardShuffle;
        rebuildCardDeck(true);
        refreshPracticeHeader();
        renderFlashcardStage(true);
      }
      return;
    }

    const drillBtn = e.target.closest("[data-drill-act]");
    if (drillBtn && state.drillCtx) {
      const box = drillBtn.closest(".drill-item");
      const item = box ? state.drillCtx.byUid.get(box.dataset.drillUid) : null;
      if (!box || !item) return;
      const act = drillBtn.dataset.drillAct;
      const input = box.querySelector(".drill-input");
      const fb = box.querySelector(".drill-feedback");
      if (act === "check") {
        checkTableDrillItem(box, item);
      } else if (act === "hint" && fb) {
        item.hintLevel++;
        fb.hidden = false;
        fb.dataset.mode = "hint";
        fb.innerHTML = `<div>💡 Gợi ý: <span class="drill-hint-code">${esc(buildProgressiveHint(item.enPlain, item.hintLevel))}</span></div>`;
        if (input) input.focus();
      } else if (act === "listen") {
        say(item.enPlain);
        if (input && !box.classList.contains("solved")) input.focus();
      } else if (act === "reveal" && fb) {
        if (!fb.hidden && fb.dataset.mode === "reveal") {
          fb.hidden = true;
          fb.dataset.mode = "";
        } else {
          fb.hidden = false;
          fb.dataset.mode = "reveal";
          fb.innerHTML = `<div>👁 Đáp án: <em class="drill-en-html">${item.enInnerHtml}</em> — Gõ lại vào ô trên rồi nhấn Enter nhé!</div>`;
        }
        if (input) input.focus();
      } else if (act === "retry") {
        item.hintLevel = 0;
        if (item.tr) item.tr.querySelectorAll(".peek").forEach((c) => c.classList.remove("peek"));
        markItemSolved(item, false);
        if (input) {
          input.value = "";
          input.classList.remove("err");
          input.focus();
        }
      }
      return;
    }

    const fcBtn = e.target.closest("[data-fc-act]");
    if (fcBtn) {
      handleFlashcardAction(fcBtn.dataset.fcAct);
      return;
    }

    const maskCell = e.target.closest("td.en-mask-cell");
    if (maskCell && state.practice && !maskCell.closest("tr.row-solved")) {
      maskCell.classList.toggle("peek");
      return;
    }

    const enBlur = e.target.closest(".en-blur");
    if (enBlur && (state.hideEn || state.practice)) {
      enBlur.classList.toggle("shown");
      return;
    }
    const rmBtn = e.target.closest("[data-open-roadmap]");
    if (rmBtn) {
      e.preventDefault();
      openDoc(ROADMAP_ID);
      return;
    }
    const tierBtn = e.target.closest("[data-filter-tier],[data-pick-tier]");
    if (tierBtn) {
      const tid = tierBtn.dataset.filterTier || tierBtn.dataset.pickTier;
      setTier(state.tier === tid ? "all" : tid);
      return;
    }
    const nav = e.target.closest("[data-nav-doc]");
    if (!nav) return;
    e.preventDefault();
    openDoc(nav.dataset.navDoc, true);
  });

  content.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.target.classList?.contains("drill-input")) {
      if (e.key === "Enter") {
        e.preventDefault();
        const box = e.target.closest(".drill-item");
        const item = box && state.drillCtx ? state.drillCtx.byUid.get(box.dataset.drillUid) : null;
        if (box && item) checkTableDrillItem(box, item);
      } else if (e.key === " " && e.ctrlKey) {
        e.preventDefault();
        e.target.closest(".drill-item")?.querySelector('[data-drill-act="hint"]')?.click();
      }
      return;
    }
    if (e.target.id === "fcInput") {
      if (e.key === "Enter") {
        e.preventDefault();
        handleFlashcardAction("check");
      } else if (e.key === " " && e.ctrlKey) {
        e.preventDefault();
        handleFlashcardAction("hint");
      }
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && e.target.classList?.contains("en-blur") && (state.hideEn || state.practice)) {
      e.preventDefault();
      e.target.classList.toggle("shown");
    }
  });

  content.addEventListener("input", (e) => {
    if (e.target.classList?.contains("drill-input")) {
      e.target.classList.remove("err");
    } else if (e.target.id === "fcInput") {
      e.target.classList.remove("err");
      if (state.cardJustSolved) {
        state.cardJustSolved = false;
        e.target.classList.remove("ok");
        const chkBtn = content.querySelector('[data-fc-act="check"]');
        if (chkBtn) chkBtn.textContent = "↵ Kiểm tra";
      }
    }
  });

  $("practiceBtn").addEventListener("click", () => {
    state.practice = !state.practice;
    LS.set("notes_practice", state.practice);
    syncHideEnUi();
    renderDoc({ keepScroll: true });
    toast(
      state.practice
        ? "Đã bật Luyện gõ Tiếng Việt → Tiếng Anh ✍️"
        : "Đã tắt Luyện gõ — quay về chế độ đọc bài 📖"
    );
  });

  $("hideEnBtn").addEventListener("click", () => {
    state.hideEn = !state.hideEn;
    LS.set("notes_hide_en", state.hideEn);
    if (state.hideEn) {
      content.querySelectorAll(".en-blur.shown").forEach((el) => el.classList.remove("shown"));
    }
    syncHideEnUi();
    toast(state.hideEn ? "Đã ẩn ví dụ tiếng Anh — bấm vào câu để xem 🙈" : "Đã hiện toàn bộ ví dụ tiếng Anh 👁");
  });

  $("roadmapBtn").addEventListener("click", () => {
    openDoc(ROADMAP_ID);
  });

  $("tierSwitch").addEventListener("click", (e) => {
    const btn = e.target.closest(".tier-btn");
    if (!btn) return;
    setTier(btn.dataset.tier);
  });

  $("statusFilters").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.filter = chip.dataset.filter;
    document.querySelectorAll("#statusFilters .chip").forEach((c) => c.classList.toggle("active", c === chip));
    renderList();
    if (state.current !== ROADMAP_ID) renderDoc({ keepScroll: true });
  });

  let searchTimer;
  $("search").addEventListener("input", (e) => {
    state.query = e.target.value;
    renderList();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (state.current !== ROADMAP_ID) renderDoc({ keepScroll: true });
    }, 180);
  });

  $("tocSelect").addEventListener("change", (e) => {
    const id = e.target.value;
    if (!id) return;
    e.target.value = "";
    if (state.practice && state.practiceView === "card") {
      state.practiceView = "table";
      LS.set("notes_practice_view", "table");
      syncHideEnUi();
      renderDoc();
    }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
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
    const strip = content.querySelector(".tier-strip");
    if (strip) strip.outerHTML = renderTierStrip();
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
    state.typedMap = fresh.typedMap;
    if (["all", "t1", "t2", "t3"].includes(fresh.tier)) state.tier = fresh.tier;
    if (!applyHash() && (fresh.cur === ROADMAP_ID || byId.has(fresh.cur))) {
      state.current = fresh.cur;
    }
    state.hideEn = fresh.hideEn !== false;
    state.practice = fresh.practice !== false;
    state.practiceView = fresh.practiceView === "card" ? "card" : "table";
    state.practiceAudio = fresh.practiceAudio !== false;
    syncHideEnUi();
    const t = LS.get("theme", null);
    if (t) root.dataset.theme = t;
    else delete root.dataset.theme;
    syncThemeBtn();
    renderDoc({ keepScroll: true });
    renderList();
  });

  // ---------- Init ----------
  syncHideEnUi();
  const initHash = safeDecode(location.hash.replace(/^#/, "")).toLowerCase();
  renderDoc({ scrollTier: ["t1", "t2", "t3"].includes(initHash) ? initHash : null });
  renderList();
})();
