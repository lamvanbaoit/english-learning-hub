/*
 * Bộ tự luyện nói tiếng Anh công sở — Interactive Web App
 * Lưu tiến độ & đồng bộ qua localStorage với prefix "workplace_" (shared/sync.js)
 */
(function () {
  const D = window.WORKPLACE_DATA;
  if (!D) return;

  /* ---------- Storage helpers (synced via shared/sync.js) ---------- */
  const LS = {
    get(k, fallback) {
      try {
        const raw = localStorage.getItem("workplace_" + k);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem("workplace_" + k, JSON.stringify(v));
      } catch {}
    },
  };

  /* ---------- Build flat indexes for search, stats & flashcards ---------- */
  const ALL_TEMPLATES = D.templates.flatMap((t) =>
    t.items.map((text, idx) => ({
      id: `tpl:${t.id}:${idx}`,
      topicId: t.id,
      topicNum: t.num,
      topicTitle: t.title,
      topicIcon: t.icon,
      text,
    }))
  );

  const ALL_EXPRESSIONS = [];
  Object.values(D.expressions).forEach((cat) => {
    cat.groups.forEach((g, gi) => {
      g.items.forEach(([en, vi], ii) => {
        ALL_EXPRESSIONS.push({
          id: `exp:${cat.id}:${gi}:${ii}`,
          catId: cat.id,
          catLabel: cat.label,
          catIcon: cat.icon,
          groupName: g.name,
          en,
          vi,
        });
      });
    });
  });

  const DOMAIN_VOCAB_MAP = new Map();
  D.paymentSection.vocab.forEach((v) => {
    DOMAIN_VOCAB_MAP.set(`voc:${v.id}`, {
      id: `voc:${v.id}`,
      catId: "payment",
      catLabel: "Chuyên ngành thanh toán",
      catIcon: "💳",
      groupName: "Phần mềm & Thanh toán",
      en: v.en,
      vi: v.vi,
      deck: "domain",
    });
  });
  D.roles.forEach((r) => {
    r.phrases.forEach((p) => {
      const id = `voc:${p.id}`;
      if (!DOMAIN_VOCAB_MAP.has(id)) {
        DOMAIN_VOCAB_MAP.set(id, {
          id,
          catId: "role",
          catLabel: `Vai trò ${r.code}`,
          catIcon: "🧑‍💻",
          groupName: r.name,
          en: p.en,
          vi: p.vi,
          deck: "domain",
        });
      }
    });
  });

  const ALL_VOCAB_FLASH = [...ALL_EXPRESSIONS.map((e) => ({ ...e, deck: e.catId })), ...DOMAIN_VOCAB_MAP.values()];

  const TOTAL_TRACKABLE = ALL_TEMPLATES.length + ALL_VOCAB_FLASH.length;

  /* ---------- Persistent State ---------- */
  let mastered = new Set(Array.isArray(LS.get("mastered", [])) ? LS.get("mastered", []) : []);
  let starred = new Set(Array.isArray(LS.get("starred", [])) ? LS.get("starred", []) : []);
  let dailyState = LS.get("daily", null);
  let promptState = LS.get("prompt", {
    roleId: "swe",
    customJob: "",
    level: "intermediate",
    goal: D.aiCoach.defaultGoal,
    framework: "OREO",
    addonId: "none",
    interviewRole: "Backend Engineer",
  });
  let ttsRate = Number(LS.get("rate", 0.95)) || 0.95;

  /* ---------- UI State ---------- */
  const ui = {
    tab: "overview",
    globalQuery: "",
    // Frameworks
    fwBreakdownOpen: new Set(["oreo", "main-idea-first"]),
    // Domain
    roleId: promptState.roleId || "qa",
    domainHideVi: false,
    domainHideEn: false,
    // Templates
    tplTopic: "all",
    tplStatus: "all",
    tplQuery: "",
    tplCloze: false,
    tplRandom: null,
    // Expressions
    expView: "browse", // browse | flashcard
    expCat: "all",
    expGroup: "all",
    expStatus: "all",
    expQuery: "",
    expHideVi: false,
    expHideEn: false,
    // Flashcard
    fcDeck: "all",
    fcDir: "en2vi", // en2vi | vi2en
    fcIndex: 0,
    fcFlipped: false,
    fcOrder: null,
    // Speaking Timer
    timerFwId: "oreo",
    timerQuestionIdx: 0,
    timerRunning: false,
    timerSeconds: 0,
    timerInterval: null,
  };

  /* ---------- Helpers ---------- */
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");

  function hl(text, rawQuery) {
    const q = norm(rawQuery || "").trim();
    const raw = String(text ?? "");
    if (!q) return esc(raw);
    const n = norm(raw);
    const idx = n.indexOf(q);
    if (idx < 0 || n.length !== raw.length) return esc(raw);
    return esc(raw.slice(0, idx)) + "<mark>" + esc(raw.slice(idx, idx + q.length)) + "</mark>" + esc(raw.slice(idx + q.length));
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function say(text) {
    if (!("speechSynthesis" in window)) {
      showToast("Trình duyệt không hỗ trợ đọc giọng nói.");
      return;
    }
    speechSynthesis.cancel();
    const clean = String(text || "")
      .replace(/…/g, "...")
      .replace(/\.\.\./g, ", ")
      .replace(/[“”]/g, '"');
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = "en-US";
    u.rate = ttsRate;
    speechSynthesis.speak(u);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label || "Đã sao chép!");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(label || "Đã sao chép!");
    }
  }

  function saveSets() {
    LS.set("mastered", [...mastered]);
    LS.set("starred", [...starred]);
    updateProgress();
  }

  function toggleMastered(id) {
    if (mastered.has(id)) mastered.delete(id);
    else mastered.add(id);
    saveSets();
  }

  function toggleStarred(id) {
    if (starred.has(id)) starred.delete(id);
    else starred.add(id);
    saveSets();
  }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function pickThreeIds(seedStr, forceRandom) {
    const pool = ALL_EXPRESSIONS.map((e) => e.id);
    if (!forceRandom) {
      let h = 2166136261;
      for (let i = 0; i < seedStr.length; i++) {
        h ^= seedStr.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const chosen = [];
      const used = new Set();
      let step = 0;
      while (chosen.length < 3) {
        const idx = Math.abs((h + step * 7919) % pool.length);
        step++;
        if (!used.has(idx)) {
          used.add(idx);
          chosen.push(pool[idx]);
        }
      }
      return chosen;
    }
    const copy = [...pool];
    const out = [];
    for (let i = 0; i < 3 && copy.length; i++) {
      const idx = Math.floor(Math.random() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  }

  function ensureDaily() {
    const tk = todayKey();
    if (!dailyState || dailyState.date !== tk || !Array.isArray(dailyState.ids) || dailyState.ids.length !== 3) {
      dailyState = {
        date: tk,
        ids: pickThreeIds(tk, false),
        sentences: dailyState && dailyState.sentences ? dailyState.sentences : {},
      };
      LS.set("daily", dailyState);
    }
    return dailyState;
  }

  function updateProgress() {
    const mCount = mastered.size;
    const pct = TOTAL_TRACKABLE ? Math.round((mCount / TOTAL_TRACKABLE) * 100) : 0;
    const pctEl = document.getElementById("progressPct");
    const fillEl = document.getElementById("progressFill");
    const subEl = document.getElementById("progressSub");
    const savedEl = document.getElementById("savedCount");
    if (pctEl) pctEl.textContent = pct + "%";
    if (fillEl) fillEl.style.width = Math.min(100, pct) + "%";
    if (subEl) subEl.textContent = `${mCount}/${TOTAL_TRACKABLE} mục đã thuộc · ${starred.size} ⭐ đã lưu`;
    if (savedEl) savedEl.textContent = String(starred.size);
  }

  /* ---------- Theme & Rate ---------- */
  const root = document.documentElement;
  function applyTheme(t) {
    if (t) root.dataset.theme = t;
    else delete root.dataset.theme;
    const btn = document.getElementById("themeBtn");
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    if (btn) btn.textContent = dark ? "☀️" : "🌙";
  }
  try {
    const savedTheme = JSON.parse(localStorage.getItem("hub:theme") || "null");
    applyTheme(savedTheme);
  } catch {
    applyTheme(null);
  }
  document.getElementById("themeBtn").addEventListener("click", () => {
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem("hub:theme", JSON.stringify(next));
    } catch {}
  });

  const RATES = [0.8, 0.95, 1.1];
  const rateBtn = document.getElementById("rateBtn");
  function renderRate() {
    rateBtn.textContent = `🔊 ${ttsRate}x`;
  }
  renderRate();
  rateBtn.addEventListener("click", () => {
    const idx = RATES.indexOf(ttsRate);
    ttsRate = RATES[(idx + 1) % RATES.length];
    LS.set("rate", ttsRate);
    renderRate();
    showToast(`Tốc độ đọc tiếng Anh: ${ttsRate}x`);
  });

  /* ---------- Mobile sidebar ---------- */
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebarBackdrop");
  function closeSidebar() {
    sidebar.classList.remove("open");
    backdrop.classList.remove("show");
  }
  document.getElementById("menuBtn").addEventListener("click", () => {
    sidebar.classList.toggle("open");
    backdrop.classList.toggle("show");
  });
  backdrop.addEventListener("click", closeSidebar);

  /* ---------- Prompt Builder Helper ---------- */
  function buildPromptText() {
    const roleObj = D.roles.find((r) => r.id === promptState.roleId);
    const jobLine = promptState.roleId === "custom" ? (promptState.customJob || "software engineer") : (roleObj ? roleObj.myJob : D.roles[0].myJob);
    const goalText = (promptState.goal || "").trim() || `[ví dụ: ${D.aiCoach.defaultGoal}]`;
    const fwText = promptState.framework || "OREO";
    const lines = [
      "You are my English speaking coach.",
      `My job: ${jobLine}`,
      `My level: ${promptState.level || "intermediate"}`,
      `My goal: ${goalText}`,
      `Today's framework: ${fwText}`,
      "",
      "Ask me ONE realistic workplace question and wait for my answer.",
      "Then give feedback in Vietnamese on:",
      "1. Clarity",
      "2. Structure (did I follow the framework?)",
      "3. Natural phrasing",
      "4. Unnecessary details",
      "Tell me only the 2 most important things to fix.",
      "Show a better version at my level, then ask me to try again.",
      "After my second try, compare the two answers.",
    ];
    const addon = D.aiCoach.addons.find((a) => a.id === promptState.addonId);
    if (addon && addon.text) {
      let extra = addon.text;
      if (addon.needsRoleInput) {
        const pos = (promptState.interviewRole || "").trim() || "[vị trí]";
        extra = extra.replace("[vị trí]", pos);
      }
      lines.push("", extra);
    }
    return lines.join("\n");
  }

  /* ---------- Navigation ---------- */
  function setTab(tab, opts = {}) {
    ui.tab = tab;
    if (!opts.keepSearch) {
      ui.globalQuery = "";
      const gs = document.getElementById("globalSearch");
      if (gs) gs.value = "";
      document.getElementById("clearSearchBtn").hidden = true;
    }
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    closeSidebar();
    render();
    document.getElementById("mainScroll").scrollTo({ top: 0, behavior: "instant" });
    if (opts.scrollToId) {
      requestAnimationFrame(() => {
        const target = document.getElementById(opts.scrollToId);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    try {
      history.replaceState(null, "", "#" + tab);
    } catch {}
  }

  document.getElementById("navList").addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-item");
    if (!btn) return;
    setTab(btn.dataset.tab);
  });

  document.getElementById("savedViewBtn").addEventListener("click", () => {
    setTab("saved");
  });

  /* ---------- Global Search ---------- */
  const globalSearchEl = document.getElementById("globalSearch");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  globalSearchEl.addEventListener("input", () => {
    ui.globalQuery = globalSearchEl.value;
    clearSearchBtn.hidden = !ui.globalQuery.trim();
    render();
  });
  clearSearchBtn.addEventListener("click", () => {
    ui.globalQuery = "";
    globalSearchEl.value = "";
    clearSearchBtn.hidden = true;
    render();
  });

  /* ---------- Renderers ---------- */
  function renderOverview() {
    const daily = ensureDaily();
    const dailyItems = daily.ids.map((id) => ALL_EXPRESSIONS.find((x) => x.id === id)).filter(Boolean);
    const tplDone = ALL_TEMPLATES.filter((x) => mastered.has(x.id)).length;
    const expDone = ALL_EXPRESSIONS.filter((x) => mastered.has(x.id)).length;

    return `
      <section class="hero">
        <div class="hero-kicker">💼 ${esc(D.meta.date)} · ${esc(D.meta.author)}</div>
        <h1>${esc(D.meta.title)}</h1>
        <p>Trạm nghiên cứu và tự luyện nói tiếng Anh công sở theo khung trả lời 30–60 giây, tình huống phần mềm & thanh toán, 210 mẫu câu thực chiến, 170 cụm tự nhiên và Prompt luyện giọng nói với AI.</p>
        <div class="hero-actions">
          <button class="btn primary" type="button" data-go="practice">🤖 Mở Prompt AI & Phòng tập 30–60s</button>
          <button class="btn" type="button" data-go="frameworks">📐 Xem 6 Framework</button>
          <button class="btn" type="button" data-go="expressions-fc">🃏 Luyện Flashcard 170 cụm</button>
        </div>
      </section>

      <div class="stats-grid">
        <button class="stat-card" type="button" data-go="frameworks">
          <span class="stat-num">6</span>
          <span class="stat-label">📐 Framework trả lời</span>
          <span class="stat-sub">Trả lời gọn gàng trong 30–60 giây</span>
        </button>
        <button class="stat-card" type="button" data-go="domain">
          <span class="stat-num">4 + 12</span>
          <span class="stat-label">💳 Thanh toán & Vai trò</span>
          <span class="stat-sub">SWE · QA · PM · BA + thuật ngữ ví điện tử</span>
        </button>
        <button class="stat-card" type="button" data-go="templates">
          <span class="stat-num">${tplDone}/210</span>
          <span class="stat-label">💬 Thư viện mẫu câu</span>
          <span class="stat-sub">10 chủ đề công sở cốt lõi</span>
        </button>
        <button class="stat-card" type="button" data-go="expressions">
          <span class="stat-num">${expDone}/170</span>
          <span class="stat-label">🧩 Cụm từ tự nhiên</span>
          <span class="stat-sub">60 Collocation · 60 Phrasal · 50 Idiom</span>
        </button>
      </div>

      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">🎯 Thử thách 3 cụm hôm nay <span class="pill">${esc(daily.date)}</span></div>
            <p style="font-size:0.85rem;color:var(--text-muted);margin-top:2px">Mỗi ngày chọn 3 cụm từ 170 cụm và tự đặt một câu liên quan đến công việc của bạn.</p>
          </div>
          <div class="card-actions">
            <button class="btn small" type="button" data-action="reroll-daily">🎲 Đổi 3 cụm khác</button>
            <button class="btn small" type="button" data-go="expressions">Xem toàn bộ 170 cụm →</button>
          </div>
        </div>
        <div class="daily-grid">
          ${dailyItems
            .map(
              (item) => `
            <div class="daily-card">
              <div class="vocab-top">
                <div>
                  <div class="vocab-en">${esc(item.en)}</div>
                  <div class="vocab-vi">${esc(item.vi)}</div>
                </div>
                <div class="mini-btns">
                  <button class="mini-btn" type="button" data-say="${esc(item.en)}" title="Nghe phát âm">🔊</button>
                  <button class="mini-btn ${mastered.has(item.id) ? "on" : ""}" type="button" data-master="${esc(item.id)}" title="Đánh dấu đã thuộc">${mastered.has(item.id) ? "✅" : "⚪"}</button>
                </div>
              </div>
              <div class="vocab-tag">${item.catIcon} ${esc(item.catLabel)} · ${esc(item.groupName)}</div>
              <textarea data-daily-input="${esc(item.id)}" placeholder="Đặt 1 câu tiếng Anh về công việc của bạn với “${esc(item.en)}”…">${esc(daily.sentences[item.id] || "")}</textarea>
            </div>`
            )
            .join("")}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">🗺️ Bảng chọn nhanh Framework trả lời (30–60 giây)</div>
            <p style="font-size:0.85rem;color:var(--text-muted);margin-top:2px">Bấm vào bất kỳ dòng nào để xem phân tích chi tiết và luyện nói ngay.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="fw-table">
            <thead>
              <tr>
                <th>Khi bạn cần</th>
                <th>Framework</th>
                <th>Trình tự</th>
              </tr>
            </thead>
            <tbody>
              ${D.frameworks
                .map(
                  (fw) => `
                <tr data-jump-fw="${esc(fw.id)}">
                  <td><strong>${esc(fw.when)}</strong></td>
                  <td><span class="pill">${esc(fw.name)}</span></td>
                  <td>${esc(fw.sequence)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderFrameworks() {
    return `
      <div class="section-hdr">
        <div>
          <h2>📐 6 Framework trả lời (30–60 giây)</h2>
          <p>Mỗi lần trả lời, chọn một khung theo loại câu hỏi và nói gọn trong 30–60 giây.</p>
        </div>
        <button class="btn primary" type="button" data-go="practice">⏱️ Vào phòng tập 30–60s</button>
      </div>

      <div class="table-wrap">
        <table class="fw-table">
          <thead>
            <tr>
              <th>Khi bạn cần</th>
              <th>Framework</th>
              <th>Trình tự</th>
            </tr>
          </thead>
          <tbody>
            ${D.frameworks
              .map(
                (fw) => `
              <tr data-scroll-id="fw-${esc(fw.id)}">
                <td><strong>${esc(fw.when)}</strong></td>
                <td><span class="pill">${esc(fw.name)}</span></td>
                <td>${esc(fw.sequence)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>

      ${D.frameworks
        .map((fw) => {
          const open = ui.fwBreakdownOpen.has(fw.id);
          return `
          <article class="card" id="fw-${esc(fw.id)}">
            <div class="card-head">
              <div>
                <div class="card-title">
                  <span>${esc(fw.name)}</span>
                  <span class="pill">${esc(fw.when)}</span>
                </div>
              </div>
              <div class="card-actions">
                <button class="btn small" type="button" data-say="${esc(fw.answer)}">🔊 Nghe mẫu</button>
                <button class="btn small" type="button" data-copy="${esc(fw.answer)}">📋 Copy</button>
                <button class="btn small" type="button" data-toggle-bd="${esc(fw.id)}">${open ? "🔽 Ẩn bóc tách" : "🔎 Bóc tách từng bước"}</button>
                <button class="btn small primary" type="button" data-practice-fw="${esc(fw.id)}">⏱️ Tập nói khung này</button>
              </div>
            </div>

            <div class="fw-flow">
              ${fw.steps
                .map((s, idx) => `<span class="fw-step-pill">${idx + 1}. ${esc(s)}</span>${idx < fw.steps.length - 1 ? `<span class="fw-arrow">→</span>` : ""}`)
                .join("")}
            </div>

            ${
              fw.question
                ? `<div class="fw-question">
                    <span><strong>Câu hỏi mẫu:</strong> ${esc(fw.question)}</span>
                    <button class="mini-btn" type="button" data-say="${esc(fw.question)}" title="Nghe câu hỏi">🔊</button>
                  </div>`
                : ""
            }

            <div class="fw-answer">${esc(fw.answer)}</div>

            ${
              open
                ? `<div class="breakdown-list">
                    ${fw.breakdown
                      .map(
                        (b) => `
                      <div class="breakdown-row">
                        <span class="breakdown-tag">${esc(b.label)}</span>
                        <span>${esc(b.text)}</span>
                      </div>`
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </article>`;
        })
        .join("")}
    `;
  }

  function renderDomain() {
    const activeRole = D.roles.find((r) => r.id === ui.roleId) || D.roles[1];
    return `
      <div class="section-hdr">
        <div>
          <h2>💳 Tình huống phần mềm, thanh toán & Theo vai trò</h2>
          <p>Áp dụng thực tế cho sản phẩm ví điện tử / thanh toán và tùy biến theo vai trò công việc.</p>
        </div>
      </div>

      <div class="notice">💡 ${esc(D.paymentSection.note)}</div>

      <div class="grid-2">
        ${D.paymentSection.scenarios
          .map(
            (sc) => `
          <article class="card">
            <div class="card-head">
              <div class="card-title">
                <span>${esc(sc.title)}</span>
                <button class="pill" type="button" data-jump-fw="${esc(sc.frameworkId)}" title="Xem chi tiết framework">${esc(sc.frameworkName)}</button>
              </div>
              <div class="mini-btns">
                <button class="mini-btn" type="button" data-say="${esc(sc.script)}" title="Nghe">🔊</button>
                <button class="mini-btn" type="button" data-copy="${esc(sc.script)}" title="Sao chép">📋</button>
              </div>
            </div>
            <div class="fw-answer">${esc(sc.script)}</div>
            <div class="card-actions">
              <button class="btn small" type="button" data-practice-fw="${esc(sc.frameworkId)}">⏱️ Tập nói 30–60s theo khung ${esc(sc.frameworkName)}</button>
            </div>
          </article>`
          )
          .join("")}
      </div>

      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">📚 Từ vựng chuyên ngành thanh toán & phần mềm <span class="pill muted">${D.paymentSection.vocab.length} cụm</span></div>
          </div>
          <div class="card-actions">
            <button class="btn small ${ui.domainHideVi ? "on" : ""}" type="button" data-action="toggle-dom-vi">${ui.domainHideVi ? "👁️ Hiện nghĩa Việt" : "🙈 Ẩn nghĩa Việt"}</button>
            <button class="btn small ${ui.domainHideEn ? "on" : ""}" type="button" data-action="toggle-dom-en">${ui.domainHideEn ? "👁️ Hiện tiếng Anh" : "🙈 Ẩn tiếng Anh"}</button>
          </div>
        </div>
        <div class="vocab-grid">
          ${D.paymentSection.vocab
            .map((v) => {
              const id = `voc:${v.id}`;
              const isM = mastered.has(id);
              const isS = starred.has(id);
              return `
              <div class="vocab-card ${isM ? "mastered" : ""}">
                <div class="vocab-top">
                  <div class="vocab-en ${ui.domainHideEn ? "blurred" : ""}" data-reveal>${esc(v.en)}</div>
                  <div class="mini-btns">
                    <button class="mini-btn" type="button" data-say="${esc(v.en)}" title="Nghe">🔊</button>
                    <button class="mini-btn ${isS ? "star-on" : ""}" type="button" data-star="${esc(id)}" title="Lưu">⭐</button>
                    <button class="mini-btn ${isM ? "on" : ""}" type="button" data-master="${esc(id)}" title="Đã thuộc">${isM ? "✅" : "⚪"}</button>
                  </div>
                </div>
                <div class="vocab-vi ${ui.domainHideVi ? "blurred" : ""}" data-reveal>${esc(v.vi)}</div>
              </div>`;
            })
            .join("")}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">🧑‍💻 Theo vai trò: SWE · QA · PM · BA</div>
            <p style="font-size:0.85rem;color:var(--text-muted);margin-top:2px">Chọn vai trò của bạn, thay dòng <code>My job</code> trong prompt chính, rồi luyện các câu bên dưới.</p>
          </div>
        </div>

        <div class="role-tabs">
          ${D.roles
            .map(
              (r) =>
                `<button class="role-tab ${activeRole.id === r.id ? "active" : ""}" type="button" data-role="${esc(r.id)}">${esc(r.code)} — ${esc(r.name)}</button>`
            )
            .join("")}
        </div>

        <div class="myjob-box">
          <span><strong>My job:</strong> ${esc(activeRole.myJob)}</span>
          <div class="card-actions">
            <button class="btn small" type="button" data-copy="My job: ${esc(activeRole.myJob)}">📋 Copy dòng My job</button>
            <button class="btn small primary" type="button" data-use-role="${esc(activeRole.id)}">🤖 Nạp vào Prompt AI</button>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:10px">
          ${activeRole.examples
            .map(
              (ex) => `
            <div class="fw-answer" style="display:flex;flex-direction:column;gap:6px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="pill">${esc(ex.label)}</span>
                <div class="mini-btns">
                  <button class="mini-btn" type="button" data-say="${esc(ex.text)}" title="Nghe">🔊</button>
                  <button class="mini-btn" type="button" data-copy="${esc(ex.text)}" title="Copy">📋</button>
                </div>
              </div>
              <div>${esc(ex.text)}</div>
            </div>`
            )
            .join("")}
        </div>

        <div>
          <div style="font-size:0.86rem;font-weight:800;margin-bottom:8px;color:var(--text-muted)">Cụm từ trọng tâm cho ${esc(activeRole.code)}:</div>
          <div class="vocab-grid">
            ${activeRole.phrases
              .map((p) => {
                const id = `voc:${p.id}`;
                const isM = mastered.has(id);
                const isS = starred.has(id);
                return `
                <div class="vocab-card ${isM ? "mastered" : ""}">
                  <div class="vocab-top">
                    <div class="vocab-en ${ui.domainHideEn ? "blurred" : ""}" data-reveal>${esc(p.en)}</div>
                    <div class="mini-btns">
                      <button class="mini-btn" type="button" data-say="${esc(p.en)}" title="Nghe">🔊</button>
                      <button class="mini-btn ${isS ? "star-on" : ""}" type="button" data-star="${esc(id)}" title="Lưu">⭐</button>
                      <button class="mini-btn ${isM ? "on" : ""}" type="button" data-master="${esc(id)}" title="Đã thuộc">${isM ? "✅" : "⚪"}</button>
                    </div>
                  </div>
                  <div class="vocab-vi ${ui.domainHideVi ? "blurred" : ""}" data-reveal>${esc(p.vi)}</div>
                </div>`;
              })
              .join("")}
          </div>
        </div>
      </section>
    `;
  }

  function formatTemplateText(text, query) {
    if (query && norm(query).trim()) {
      return hl(text, query).replace(/…/g, '<span class="tpl-blank">…</span>');
    }
    if (ui.tplCloze) {
      // Mask words in the middle for active recall
      const words = text.split(" ");
      if (words.length >= 3) {
        const head = esc(words[0]);
        const rest = esc(words.slice(1).join(" "));
        return `${head} <span class="blurred" data-reveal>${rest}</span>`;
      }
    }
    return esc(text).replace(/…/g, '<span class="tpl-blank">…</span>');
  }

  function renderTemplates() {
    const q = norm(ui.tplQuery).trim();
    const groups = D.templates
      .filter((t) => ui.tplTopic === "all" || t.id === ui.tplTopic)
      .map((t) => {
        const rows = t.items
          .map((text, idx) => ({ id: `tpl:${t.id}:${idx}`, text }))
          .filter((r) => {
            if (q && !norm(r.text + " " + t.title).includes(q)) return false;
            if (ui.tplStatus === "star" && !starred.has(r.id)) return false;
            if (ui.tplStatus === "done" && !mastered.has(r.id)) return false;
            if (ui.tplStatus === "todo" && mastered.has(r.id)) return false;
            return true;
          });
        return { ...t, rows };
      })
      .filter((g) => g.rows.length > 0);

    const shownCount = groups.reduce((s, g) => s + g.rows.length, 0);

    return `
      <div class="section-hdr">
        <div>
          <h2>💬 Thư viện 210 mẫu câu (10 chủ đề)</h2>
          <p>Thay phần <span class="tpl-blank">…</span> bằng nội dung công việc thực tế của bạn. Bấm 🔊 để nghe và nhại lại.</p>
        </div>
        <div class="card-actions">
          <button class="btn small" type="button" data-action="random-tpl">🎲 Bốc ngẫu nhiên 1 câu</button>
          <button class="btn small ${ui.tplCloze ? "on" : ""}" type="button" data-action="toggle-tpl-cloze">${ui.tplCloze ? "👁️ Hiện đủ câu" : "🙈 Ẩn đuôi câu để tự nhớ"}</button>
        </div>
      </div>

      ${
        ui.tplRandom
          ? `<div class="notice" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div>
                <div style="font-size:0.75rem;font-weight:700;color:var(--primary)">🎲 THỬ ĐẶT CÂU NGAY (${esc(ui.tplRandom.topicIcon)} ${esc(ui.tplRandom.topicTitle)})</div>
                <div style="font-size:1.05rem;font-weight:800;margin-top:2px">${esc(ui.tplRandom.text)}</div>
              </div>
              <div class="card-actions">
                <button class="btn small" type="button" data-say="${esc(ui.tplRandom.text)}">🔊 Nghe</button>
                <button class="btn small" type="button" data-action="random-tpl">Câu khác →</button>
              </div>
            </div>`
          : ""
      }

      <div class="filter-bar">
        <div class="chips" style="width:100%">
          <button class="chip ${ui.tplTopic === "all" ? "active" : ""}" type="button" data-tpl-topic="all">Tất cả (210)</button>
          ${D.templates
            .map(
              (t) =>
                `<button class="chip ${ui.tplTopic === t.id ? "active" : ""}" type="button" data-tpl-topic="${esc(t.id)}">${t.num}. ${esc(t.title)}</button>`
            )
            .join("")}
        </div>
        <input class="inline-search" id="tplSearch" type="search" value="${esc(ui.tplQuery)}" placeholder="🔍 Lọc trong 210 mẫu câu…" autocomplete="off" />
        <div class="chips">
          <button class="chip ${ui.tplStatus === "all" ? "active" : ""}" type="button" data-tpl-status="all">Tất cả (${shownCount})</button>
          <button class="chip ${ui.tplStatus === "todo" ? "active" : ""}" type="button" data-tpl-status="todo">⚪ Chưa thuộc</button>
          <button class="chip ${ui.tplStatus === "done" ? "active" : ""}" type="button" data-tpl-status="done">✅ Đã thuộc</button>
          <button class="chip ${ui.tplStatus === "star" ? "active" : ""}" type="button" data-tpl-status="star">⭐ Đã lưu</button>
        </div>
      </div>

      ${
        groups.length
          ? groups
              .map(
                (g) => `
          <section class="tpl-group">
            <div class="tpl-group-hdr">
              <h3><span>${g.icon}</span> ${g.num}. ${esc(g.title)}</h3>
              <span class="pill muted">${g.rows.length}/21 mẫu</span>
            </div>
            <div class="tpl-list">
              ${g.rows
                .map((r) => {
                  const isM = mastered.has(r.id);
                  const isS = starred.has(r.id);
                  return `
                  <div class="tpl-row ${isM ? "mastered" : ""}">
                    <span class="tpl-text">${formatTemplateText(r.text, ui.tplQuery)}</span>
                    <div class="mini-btns">
                      <button class="mini-btn" type="button" data-say="${esc(r.text)}" title="Nghe">🔊</button>
                      <button class="mini-btn" type="button" data-copy="${esc(r.text)}" title="Copy">📋</button>
                      <button class="mini-btn ${isS ? "star-on" : ""}" type="button" data-star="${esc(r.id)}" title="Lưu">⭐</button>
                      <button class="mini-btn ${isM ? "on" : ""}" type="button" data-master="${esc(r.id)}" title="Đã thuộc">${isM ? "✅" : "⚪"}</button>
                    </div>
                  </div>`;
                })
                .join("")}
            </div>
          </section>`
              )
              .join("")
          : `<div class="empty">Không có mẫu câu nào khớp với bộ lọc hiện tại.</div>`
      }
    `;
  }

  function getFlashcardDeck() {
    let list = ALL_VOCAB_FLASH.filter((x) => {
      if (ui.fcDeck === "all") return x.deck !== "domain"; // 170 expressions
      if (ui.fcDeck === "all_plus") return true; // 170 + domain vocab
      if (ui.fcDeck === "starred") return starred.has(x.id);
      if (ui.fcDeck === "todo") return !mastered.has(x.id);
      return x.deck === ui.fcDeck;
    });
    if (ui.fcOrder && ui.fcOrder.deck === ui.fcDeck && ui.fcOrder.ids.length === list.length) {
      const map = new Map(list.map((x) => [x.id, x]));
      const ordered = ui.fcOrder.ids.map((id) => map.get(id)).filter(Boolean);
      if (ordered.length === list.length) list = ordered;
    }
    return list;
  }

  function renderExpressions() {
    if (ui.expView === "flashcard") {
      const deck = getFlashcardDeck();
      if (ui.fcIndex >= deck.length) ui.fcIndex = 0;
      const cur = deck[ui.fcIndex];
      const frontText = cur ? (ui.fcDir === "en2vi" ? cur.en : cur.vi) : "";
      const backText = cur ? (ui.fcDir === "en2vi" ? cur.vi : cur.en) : "";

      return `
        <div class="section-hdr">
          <div>
            <h2>🃏 Flashcard luyện nhớ cụm từ</h2>
            <p>Bấm vào thẻ (hoặc phím <code>Space</code>) để lật, <code>←</code> / <code>→</code> để chuyển thẻ, <code>A</code> để nghe phát âm.</p>
          </div>
          <div class="card-actions">
            <button class="btn" type="button" data-exp-view="browse">📖 Quay lại Tra cứu</button>
          </div>
        </div>

        <div class="filter-bar">
          <div class="chips">
            <button class="chip ${ui.fcDeck === "all" ? "active" : ""}" type="button" data-fc-deck="all">170 Cụm từ</button>
            <button class="chip ${ui.fcDeck === "collocation" ? "active" : ""}" type="button" data-fc-deck="collocation">🔗 Collocation (60)</button>
            <button class="chip ${ui.fcDeck === "phrasal" ? "active" : ""}" type="button" data-fc-deck="phrasal">⚡ Phrasal verb (60)</button>
            <button class="chip ${ui.fcDeck === "idiom" ? "active" : ""}" type="button" data-fc-deck="idiom">🎯 Thành ngữ (50)</button>
            <button class="chip ${ui.fcDeck === "domain" ? "active" : ""}" type="button" data-fc-deck="domain">💳 Thanh toán & Vai trò</button>
            <button class="chip ${ui.fcDeck === "todo" ? "active" : ""}" type="button" data-fc-deck="todo">⚪ Chưa thuộc</button>
            <button class="chip ${ui.fcDeck === "starred" ? "active" : ""}" type="button" data-fc-deck="starred">⭐ Đã lưu</button>
          </div>
          <div class="card-actions">
            <button class="btn small" type="button" data-action="fc-dir">${ui.fcDir === "en2vi" ? "🇬🇧 Anh → Việt" : "🇻🇳 Việt → Anh"}</button>
            <button class="btn small" type="button" data-action="fc-shuffle">🔀 Xáo trộn</button>
          </div>
        </div>

        ${
          cur
            ? `<div class="flash-stage">
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.84rem;color:var(--muted)">
                  <span>${cur.catIcon} ${esc(cur.catLabel)} · ${esc(cur.groupName)}</span>
                  <strong>Thẻ ${ui.fcIndex + 1} / ${deck.length}</strong>
                </div>
                <div class="flash-card" data-action="fc-flip">
                  <div class="flash-front">${esc(frontText)}</div>
                  ${
                    ui.fcFlipped
                      ? `<div class="flash-back">${esc(backText)}</div>`
                      : `<div class="flash-hint">Bấm vào thẻ hoặc nhấn Space để xem đáp án</div>`
                  }
                </div>
                <div class="flash-controls">
                  <button class="btn" type="button" data-action="fc-prev">← Trước</button>
                  <button class="btn" type="button" data-say="${esc(cur.en)}">🔊 Nghe tiếng Anh (A)</button>
                  <button class="btn ${starred.has(cur.id) ? "warn" : ""}" type="button" data-star="${esc(cur.id)}">⭐ ${starred.has(cur.id) ? "Đã lưu" : "Lưu"}</button>
                  <button class="btn ${mastered.has(cur.id) ? "success" : ""}" type="button" data-master="${esc(cur.id)}">${mastered.has(cur.id) ? "✅ Đã thuộc" : "⚪ Đánh dấu thuộc"}</button>
                  <button class="btn primary" type="button" data-action="fc-next">Tiếp →</button>
                </div>
              </div>`
            : `<div class="empty">Không có thẻ nào trong bộ này (có thể bạn đã thuộc hết hoặc chưa lưu ⭐ mục nào).</div>`
        }
      `;
    }

    const q = norm(ui.expQuery).trim();
    const cats = Object.values(D.expressions).filter((c) => ui.expCat === "all" || c.id === ui.expCat);
    const availableGroups = cats.flatMap((c) => c.groups.map((g) => g.name));
    if (ui.expGroup !== "all" && !availableGroups.includes(ui.expGroup)) ui.expGroup = "all";

    let totalShown = 0;
    const sections = cats
      .map((cat) => {
        const groups = cat.groups
          .filter((g) => ui.expGroup === "all" || g.name === ui.expGroup)
          .map((g, gi) => {
            const origGi = cat.groups.indexOf(g);
            const items = g.items
              .map(([en, vi], ii) => ({ id: `exp:${cat.id}:${origGi}:${ii}`, en, vi }))
              .filter((it) => {
                if (q && !norm(it.en + " " + it.vi + " " + g.name).includes(q)) return false;
                if (ui.expStatus === "star" && !starred.has(it.id)) return false;
                if (ui.expStatus === "done" && !mastered.has(it.id)) return false;
                if (ui.expStatus === "todo" && mastered.has(it.id)) return false;
                return true;
              });
            totalShown += items.length;
            return { name: g.name, items };
          })
          .filter((g) => g.items.length > 0);
        return { ...cat, groups };
      })
      .filter((c) => c.groups.length > 0);

    return `
      <div class="section-hdr">
        <div>
          <h2>🧩 170 Cụm từ: Collocation · Phrasal Verb · Thành ngữ</h2>
          <p>Mỗi ngày chọn 3 cụm và đặt câu về công việc của bạn. Bấm vào phần bị làm mờ để tự kiểm tra nhớ nghĩa.</p>
        </div>
        <div class="card-actions">
          <button class="btn small ${ui.expHideVi ? "on" : ""}" type="button" data-action="toggle-exp-vi">${ui.expHideVi ? "👁️ Hiện nghĩa Việt" : "🙈 Ẩn nghĩa Việt"}</button>
          <button class="btn small ${ui.expHideEn ? "on" : ""}" type="button" data-action="toggle-exp-en">${ui.expHideEn ? "👁️ Hiện tiếng Anh" : "🙈 Ẩn tiếng Anh"}</button>
          <button class="btn small primary" type="button" data-exp-view="flashcard">🃏 Chế độ Flashcard</button>
        </div>
      </div>

      <div class="filter-bar">
        <div class="chips" style="width:100%">
          <button class="chip ${ui.expCat === "all" ? "active" : ""}" type="button" data-exp-cat="all">Tất cả (170)</button>
          <button class="chip ${ui.expCat === "collocation" ? "active" : ""}" type="button" data-exp-cat="collocation">🔗 Collocation (60)</button>
          <button class="chip ${ui.expCat === "phrasal" ? "active" : ""}" type="button" data-exp-cat="phrasal">⚡ Phrasal verb (60)</button>
          <button class="chip ${ui.expCat === "idiom" ? "active" : ""}" type="button" data-exp-cat="idiom">🎯 Thành ngữ (50)</button>
        </div>
        ${
          ui.expCat !== "all"
            ? `<div class="chips" style="width:100%">
                <button class="chip ${ui.expGroup === "all" ? "active" : ""}" type="button" data-exp-group="all">Mọi nhóm</button>
                ${availableGroups
                  .map(
                    (gn) =>
                      `<button class="chip ${ui.expGroup === gn ? "active" : ""}" type="button" data-exp-group="${esc(gn)}">${esc(gn)}</button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
        <input class="inline-search" id="expSearch" type="search" value="${esc(ui.expQuery)}" placeholder="🔍 Tìm cụm tiếng Anh hoặc nghĩa tiếng Việt…" autocomplete="off" />
        <div class="chips">
          <button class="chip ${ui.expStatus === "all" ? "active" : ""}" type="button" data-exp-status="all">Tất cả (${totalShown})</button>
          <button class="chip ${ui.expStatus === "todo" ? "active" : ""}" type="button" data-exp-status="todo">⚪ Chưa thuộc</button>
          <button class="chip ${ui.expStatus === "done" ? "active" : ""}" type="button" data-exp-status="done">✅ Đã thuộc</button>
          <button class="chip ${ui.expStatus === "star" ? "active" : ""}" type="button" data-exp-status="star">⭐ Đã lưu</button>
        </div>
      </div>

      ${
        sections.length
          ? sections
              .map(
                (cat) => `
            <div style="display:flex;flex-direction:column;gap:12px">
              <h3 style="font-size:1.08rem;font-weight:800;display:flex;align-items:center;gap:8px;margin-top:4px">${cat.icon} ${esc(cat.label)}</h3>
              ${cat.groups
                .map(
                  (g) => `
                <section class="card">
                  <div class="card-head">
                    <div class="card-title">${esc(g.name)} <span class="pill muted">${g.items.length} cụm</span></div>
                  </div>
                  <div class="vocab-grid">
                    ${g.items
                      .map((it) => {
                        const isM = mastered.has(it.id);
                        const isS = starred.has(it.id);
                        return `
                        <div class="vocab-card ${isM ? "mastered" : ""}">
                          <div class="vocab-top">
                            <div class="vocab-en ${ui.expHideEn ? "blurred" : ""}" data-reveal>${hl(it.en, ui.expQuery)}</div>
                            <div class="mini-btns">
                              <button class="mini-btn" type="button" data-say="${esc(it.en)}" title="Nghe">🔊</button>
                              <button class="mini-btn ${isS ? "star-on" : ""}" type="button" data-star="${esc(it.id)}" title="Lưu">⭐</button>
                              <button class="mini-btn ${isM ? "on" : ""}" type="button" data-master="${esc(it.id)}" title="Đã thuộc">${isM ? "✅" : "⚪"}</button>
                            </div>
                          </div>
                          <div class="vocab-vi ${ui.expHideVi ? "blurred" : ""}" data-reveal>${hl(it.vi, ui.expQuery)}</div>
                        </div>`;
                      })
                      .join("")}
                  </div>
                </section>`
                )
                .join("")}
            </div>`
              )
              .join("")
          : `<div class="empty">Không tìm thấy cụm từ nào phù hợp.</div>`
      }
    `;
  }

  function renderPractice() {
    const promptText = buildPromptText();
    const curFw = D.frameworks.find((f) => f.id === ui.timerFwId) || D.frameworks[0];
    const qList = curFw.practiceQuestions || [curFw.question];
    const qText = qList[ui.timerQuestionIdx % qList.length];
    const sec = ui.timerSeconds;
    const zoneClass = sec >= 60 ? "zone-over" : sec >= 30 ? "zone-ok" : "zone-warm";
    const zoneText =
      sec === 0
        ? "Mục tiêu: trả lời rõ ràng trong 30–60 giây"
        : sec < 30
        ? "Đang trình bày — cố gắng đi đủ các bước của khung"
        : sec <= 60
        ? "✅ Đang trong vùng chuẩn 30–60 giây — chốt ý tự nhiên!"
        : "⚠️ Đã quá 60 giây — thử nói gọn và bỏ chi tiết thừa";
    const pct = Math.min(100, Math.round((sec / 75) * 100));
    const fmtClock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

    return `
      <div class="section-hdr">
        <div>
          <h2>🤖 Luyện nói với AI & Phòng tập 30–60 giây</h2>
          <p>${esc(D.aiCoach.intro)}</p>
        </div>
      </div>

      <section class="card">
        <div class="card-head">
          <div>
            <div class="card-title">✨ Trình tạo Prompt Luyện nói với AI</div>
            <p style="font-size:0.84rem;color:var(--text-muted);margin-top:2px">Chọn vai trò, mục tiêu, framework và tình huống mở rộng rồi sao chép dán vào AI có chế độ giọng nói.</p>
          </div>
          <button class="btn primary" type="button" data-action="copy-prompt">📋 Sao chép Prompt</button>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="pRole">Vai trò (My job)</label>
            <select id="pRole">
              ${D.roles.map((r) => `<option value="${esc(r.id)}" ${promptState.roleId === r.id ? "selected" : ""}>${esc(r.code)} — ${esc(r.name)}</option>`).join("")}
              <option value="custom" ${promptState.roleId === "custom" ? "selected" : ""}>✏️ Tự nhập công việc khác…</option>
            </select>
          </div>

          ${
            promptState.roleId === "custom"
              ? `<div class="field">
                  <label for="pCustomJob">Nhập My job của bạn</label>
                  <input id="pCustomJob" type="text" value="${esc(promptState.customJob)}" placeholder="e.g. data analyst at a fintech company" />
                </div>`
              : ""
          }

          <div class="field">
            <label for="pLevel">Trình độ (My level)</label>
            <select id="pLevel">
              ${D.aiCoach.levels
                .map((lv) => `<option value="${esc(lv.value)}" ${promptState.level === lv.value ? "selected" : ""}>${esc(lv.label)}</option>`)
                .join("")}
            </select>
          </div>

          <div class="field">
            <label for="pFramework">Framework hôm nay</label>
            <select id="pFramework">
              ${D.frameworks
                .map((fw) => `<option value="${esc(fw.name)}" ${promptState.framework === fw.name ? "selected" : ""}>${esc(fw.name)} (${esc(fw.when)})</option>`)
                .join("")}
            </select>
          </div>

          <div class="field">
            <label for="pAddon">Prompt theo tình huống (dán thêm cuối prompt)</label>
            <select id="pAddon">
              ${D.aiCoach.addons
                .map((a) => `<option value="${esc(a.id)}" ${promptState.addonId === a.id ? "selected" : ""}>${esc(a.label)}</option>`)
                .join("")}
            </select>
          </div>

          ${
            promptState.addonId === "interview"
              ? `<div class="field">
                  <label for="pInterviewRole">Vị trí phỏng vấn ([vị trí])</label>
                  <input id="pInterviewRole" type="text" value="${esc(promptState.interviewRole)}" placeholder="Ví dụ: Senior Backend Engineer" />
                </div>`
              : ""
          }
        </div>

        <div class="field">
          <label for="pGoal">Mục tiêu buổi luyện (My goal)</label>
          <input id="pGoal" type="text" value="${esc(promptState.goal)}" placeholder="ví dụ: cập nhật tiến độ trong họp" />
          <div class="chips" style="margin-top:6px">
            ${D.aiCoach.goalSuggestions
              .map((g) => `<button class="chip ${promptState.goal === g ? "active" : ""}" type="button" data-pick-goal="${esc(g)}">${esc(g)}</button>`)
              .join("")}
          </div>
        </div>

        <pre class="prompt-pre" id="promptOutput">${esc(promptText)}</pre>

        <div class="notice warning">${esc(D.aiCoach.warning)}</div>
      </section>

      <section class="card" id="speaking-room">
        <div class="card-head">
          <div>
            <div class="card-title">⏱️ Phòng tập nói 30–60 giây (kèm Ghi âm)</div>
            <p style="font-size:0.84rem;color:var(--text-muted);margin-top:2px">Bấm Bắt đầu để đếm giờ theo vùng chuẩn 30–60s, kết hợp nút <strong>🎙️ Ghi âm</strong> ở góc dưới bên phải để nghe lại giọng mình.</p>
          </div>
          <button class="btn small" type="button" data-action="timer-random">🎲 Đổi câu hỏi ngẫu nhiên</button>
        </div>

        <div class="chips">
          ${D.frameworks
            .map(
              (fw) =>
                `<button class="chip ${curFw.id === fw.id ? "active" : ""}" type="button" data-timer-fw="${esc(fw.id)}">${esc(fw.name)}</button>`
            )
            .join("")}
        </div>

        <div class="fw-question">
          <span><strong>Đề luyện nói:</strong> ${esc(qText)}</span>
          <button class="mini-btn" type="button" data-say="${esc(qText)}" title="Nghe câu hỏi">🔊</button>
        </div>

        <div class="fw-flow">
          ${curFw.steps
            .map((s, idx) => `<span class="fw-step-pill">${idx + 1}. ${esc(s)}</span>${idx < curFw.steps.length - 1 ? `<span class="fw-arrow">→</span>` : ""}`)
            .join("")}
        </div>

        <div class="timer-box">
          <div class="timer-display">
            <div>
              <div class="timer-clock ${zoneClass}" id="timerClock">${fmtClock}</div>
              <div style="font-size:0.83rem;color:var(--text-muted);margin-top:4px" id="timerHint">${zoneText}</div>
            </div>
            <div class="card-actions">
              <button class="btn ${ui.timerRunning ? "danger" : "primary"}" type="button" data-action="timer-toggle">${ui.timerRunning ? "⏸ Tạm dừng" : sec > 0 ? "▶ Tiếp tục" : "▶ Bắt đầu nói"}</button>
              <button class="btn" type="button" data-action="timer-reset">↺ Đặt lại</button>
              <button class="btn" type="button" data-action="timer-rec">🎙️ Ghi âm / Dừng</button>
            </div>
          </div>
          <div class="timer-track">
            <div class="timer-target-band" title="Vùng chuẩn 30–60 giây"></div>
            <div class="timer-bar ${zoneClass}" id="timerBar" style="width:${pct}%"></div>
          </div>
          <div class="timer-scale">
            <span>0s</span>
            <span>30s (vào vùng chuẩn)</span>
            <span>60s (nên kết thúc)</span>
            <span>75s+</span>
          </div>
        </div>
      </section>
    `;
  }

  function renderSaved() {
    const savedTpls = ALL_TEMPLATES.filter((x) => starred.has(x.id));
    const savedExps = ALL_VOCAB_FLASH.filter((x) => starred.has(x.id));

    return `
      <div class="section-hdr">
        <div>
          <h2>⭐ Kho đã lưu (${starred.size} mục)</h2>
          <p>Toàn bộ mẫu câu và cụm từ bạn đã gắn dấu sao để ôn tập nhanh trước cuộc họp.</p>
        </div>
        ${
          savedExps.length
            ? `<button class="btn primary" type="button" data-action="fc-starred">🃏 Ôn Flashcard mục đã lưu</button>`
            : ""
        }
      </div>

      ${
        !savedTpls.length && !savedExps.length
          ? `<div class="empty">Bạn chưa gắn ⭐ mục nào. Hãy bấm nút ⭐ ở bất kỳ mẫu câu hoặc cụm từ nào để lưu vào đây.</div>`
          : ""
      }

      ${
        savedTpls.length
          ? `<section class="card">
              <div class="card-title">💬 Mẫu câu đã lưu <span class="pill muted">${savedTpls.length}</span></div>
              <div class="tpl-list" style="border:1px solid var(--border);border-radius:12px;overflow:hidden">
                ${savedTpls
                  .map(
                    (r) => `
                  <div class="tpl-row ${mastered.has(r.id) ? "mastered" : ""}">
                    <div style="flex:1;min-width:0">
                      <div class="tpl-text">${esc(r.text)}</div>
                      <div style="font-size:0.75rem;color:var(--muted)">${r.topicIcon} ${esc(r.topicTitle)}</div>
                    </div>
                    <div class="mini-btns">
                      <button class="mini-btn" type="button" data-say="${esc(r.text)}">🔊</button>
                      <button class="mini-btn star-on" type="button" data-star="${esc(r.id)}">⭐</button>
                      <button class="mini-btn ${mastered.has(r.id) ? "on" : ""}" type="button" data-master="${esc(r.id)}">${mastered.has(r.id) ? "✅" : "⚪"}</button>
                    </div>
                  </div>`
                  )
                  .join("")}
              </div>
            </section>`
          : ""
      }

      ${
        savedExps.length
          ? `<section class="card">
              <div class="card-title">🧩 Cụm từ & Thuật ngữ đã lưu <span class="pill muted">${savedExps.length}</span></div>
              <div class="vocab-grid">
                ${savedExps
                  .map(
                    (it) => `
                  <div class="vocab-card ${mastered.has(it.id) ? "mastered" : ""}">
                    <div class="vocab-top">
                      <div class="vocab-en">${esc(it.en)}</div>
                      <div class="mini-btns">
                        <button class="mini-btn" type="button" data-say="${esc(it.en)}">🔊</button>
                        <button class="mini-btn star-on" type="button" data-star="${esc(it.id)}">⭐</button>
                        <button class="mini-btn ${mastered.has(it.id) ? "on" : ""}" type="button" data-master="${esc(it.id)}">${mastered.has(it.id) ? "✅" : "⚪"}</button>
                      </div>
                    </div>
                    <div class="vocab-vi">${esc(it.vi)}</div>
                    <div class="vocab-tag">${it.catIcon} ${esc(it.catLabel)} · ${esc(it.groupName)}</div>
                  </div>`
                  )
                  .join("")}
              </div>
            </section>`
          : ""
      }
    `;
  }

  function renderGlobalSearch() {
    const rawQ = ui.globalQuery.trim();
    const q = norm(rawQ);
    const fwHits = D.frameworks.filter((f) => norm(`${f.name} ${f.when} ${f.sequence} ${f.question} ${f.answer}`).includes(q));
    const scHits = D.paymentSection.scenarios.filter((s) => norm(`${s.title} ${s.frameworkName} ${s.script}`).includes(q));
    const tplHits = ALL_TEMPLATES.filter((t) => norm(`${t.text} ${t.topicTitle}`).includes(q));
    const expHits = ALL_VOCAB_FLASH.filter((e) => norm(`${e.en} ${e.vi} ${e.catLabel} ${e.groupName}`).includes(q));

    const total = fwHits.length + scHits.length + tplHits.length + expHits.length;

    return `
      <div class="section-hdr">
        <div>
          <h2>🔎 Kết quả tìm kiếm cho “${esc(rawQ)}”</h2>
          <p>Tìm thấy ${total} mục khớp trong toàn bộ bộ tự luyện tiếng Anh công sở.</p>
        </div>
        <button class="btn small" type="button" data-action="clear-global-search">✕ Đóng tìm kiếm</button>
      </div>

      ${!total ? `<div class="empty">Không tìm thấy kết quả nào cho “${esc(rawQ)}”. Thử từ khóa ngắn hơn (tiếng Anh hoặc tiếng Việt không dấu).</div>` : ""}

      ${
        fwHits.length
          ? `<div class="search-group">
              <h3>📐 Framework (${fwHits.length})</h3>
              ${fwHits
                .map(
                  (f) => `
                <div class="search-row">
                  <div>
                    <div class="en">${hl(f.name, rawQ)} — ${hl(f.when, rawQ)}</div>
                    <div class="vi">${hl(f.sequence, rawQ)}</div>
                  </div>
                  <button class="btn small" type="button" data-jump-fw="${esc(f.id)}">Mở →</button>
                </div>`
                )
                .join("")}
            </div>`
          : ""
      }

      ${
        scHits.length
          ? `<div class="search-group">
              <h3>💳 Tình huống phần mềm & thanh toán (${scHits.length})</h3>
              ${scHits
                .map(
                  (s) => `
                <div class="search-row">
                  <div>
                    <div class="en">${hl(s.title, rawQ)} <span class="pill muted">${esc(s.frameworkName)}</span></div>
                    <div class="vi">${hl(s.script, rawQ)}</div>
                  </div>
                  <div class="mini-btns">
                    <button class="mini-btn" type="button" data-say="${esc(s.script)}">🔊</button>
                    <button class="btn small" type="button" data-go="domain">Mở →</button>
                  </div>
                </div>`
                )
                .join("")}
            </div>`
          : ""
      }

      ${
        expHits.length
          ? `<div class="search-group">
              <h3>🧩 Cụm từ & Thuật ngữ (${expHits.length})</h3>
              ${expHits
                .slice(0, 30)
                .map(
                  (e) => `
                <div class="search-row">
                  <div>
                    <div class="en">${hl(e.en, rawQ)}</div>
                    <div class="vi">${hl(e.vi, rawQ)} · ${e.catIcon} ${esc(e.catLabel)} (${esc(e.groupName)})</div>
                  </div>
                  <div class="mini-btns">
                    <button class="mini-btn" type="button" data-say="${esc(e.en)}">🔊</button>
                    <button class="mini-btn ${starred.has(e.id) ? "star-on" : ""}" type="button" data-star="${esc(e.id)}">⭐</button>
                    <button class="mini-btn ${mastered.has(e.id) ? "on" : ""}" type="button" data-master="${esc(e.id)}">${mastered.has(e.id) ? "✅" : "⚪"}</button>
                  </div>
                </div>`
                )
                .join("")}
              ${expHits.length > 30 ? `<div style="font-size:0.82rem;color:var(--muted)">… và ${expHits.length - 30} cụm khác.</div>` : ""}
            </div>`
          : ""
      }

      ${
        tplHits.length
          ? `<div class="search-group">
              <h3>💬 Mẫu câu (${tplHits.length})</h3>
              ${tplHits
                .slice(0, 30)
                .map(
                  (t) => `
                <div class="search-row">
                  <div>
                    <div class="en">${hl(t.text, rawQ)}</div>
                    <div class="vi">${t.topicIcon} ${t.topicNum}. ${esc(t.topicTitle)}</div>
                  </div>
                  <div class="mini-btns">
                    <button class="mini-btn" type="button" data-say="${esc(t.text)}">🔊</button>
                    <button class="mini-btn" type="button" data-copy="${esc(t.text)}">📋</button>
                    <button class="mini-btn ${starred.has(t.id) ? "star-on" : ""}" type="button" data-star="${esc(t.id)}">⭐</button>
                  </div>
                </div>`
                )
                .join("")}
              ${tplHits.length > 30 ? `<div style="font-size:0.82rem;color:var(--muted)">… và ${tplHits.length - 30} mẫu câu khác.</div>` : ""}
            </div>`
          : ""
      }
    `;
  }

  function render() {
    const el = document.getElementById("content");
    if (!el) return;
    if (ui.globalQuery.trim().length >= 2) {
      el.innerHTML = renderGlobalSearch();
    } else if (ui.tab === "overview") {
      el.innerHTML = renderOverview();
    } else if (ui.tab === "frameworks") {
      el.innerHTML = renderFrameworks();
    } else if (ui.tab === "domain") {
      el.innerHTML = renderDomain();
    } else if (ui.tab === "templates") {
      el.innerHTML = renderTemplates();
    } else if (ui.tab === "expressions") {
      el.innerHTML = renderExpressions();
    } else if (ui.tab === "practice") {
      el.innerHTML = renderPractice();
    } else if (ui.tab === "saved") {
      el.innerHTML = renderSaved();
    }
    bindInlineInputs();
    updateProgress();
  }

  /* ---------- Timer tick (in-place DOM update to avoid losing focus) ---------- */
  function updateTimerDOM() {
    const clock = document.getElementById("timerClock");
    const bar = document.getElementById("timerBar");
    const hint = document.getElementById("timerHint");
    if (!clock || !bar || !hint) return;
    const sec = ui.timerSeconds;
    const zoneClass = sec >= 60 ? "zone-over" : sec >= 30 ? "zone-ok" : "zone-warm";
    clock.className = "timer-clock " + zoneClass;
    clock.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    bar.className = "timer-bar " + zoneClass;
    bar.style.width = Math.min(100, Math.round((sec / 75) * 100)) + "%";
    hint.textContent =
      sec === 0
        ? "Mục tiêu: trả lời rõ ràng trong 30–60 giây"
        : sec < 30
        ? "Đang trình bày — cố gắng đi đủ các bước của khung"
        : sec <= 60
        ? "✅ Đang trong vùng chuẩn 30–60 giây — chốt ý tự nhiên!"
        : "⚠️ Đã quá 60 giây — thử nói gọn và bỏ chi tiết thừa";
  }

  function stopTimer() {
    if (ui.timerInterval) {
      clearInterval(ui.timerInterval);
      ui.timerInterval = null;
    }
    ui.timerRunning = false;
  }

  function toggleTimer() {
    if (ui.timerRunning) {
      stopTimer();
      render();
      return;
    }
    ui.timerRunning = true;
    ui.timerInterval = setInterval(() => {
      ui.timerSeconds++;
      updateTimerDOM();
    }, 1000);
    render();
  }

  /* ---------- Bind dynamic inputs after render ---------- */
  function bindInlineInputs() {
    const tplSearch = document.getElementById("tplSearch");
    if (tplSearch) {
      tplSearch.addEventListener("input", () => {
        const pos = tplSearch.selectionStart;
        ui.tplQuery = tplSearch.value;
        render();
        const next = document.getElementById("tplSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }

    const expSearch = document.getElementById("expSearch");
    if (expSearch) {
      expSearch.addEventListener("input", () => {
        const pos = expSearch.selectionStart;
        ui.expQuery = expSearch.value;
        render();
        const next = document.getElementById("expSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }

    document.querySelectorAll("[data-daily-input]").forEach((ta) => {
      ta.addEventListener("input", () => {
        const daily = ensureDaily();
        daily.sentences[ta.dataset.dailyInput] = ta.value;
        LS.set("daily", daily);
      });
    });

    // Prompt Builder controls
    const updatePromptOnly = () => {
      LS.set("prompt", promptState);
      const pre = document.getElementById("promptOutput");
      if (pre) pre.textContent = buildPromptText();
    };

    const pRole = document.getElementById("pRole");
    if (pRole) {
      pRole.addEventListener("change", () => {
        promptState.roleId = pRole.value;
        LS.set("prompt", promptState);
        render();
      });
    }
    const pCustomJob = document.getElementById("pCustomJob");
    if (pCustomJob) {
      pCustomJob.addEventListener("input", () => {
        promptState.customJob = pCustomJob.value;
        updatePromptOnly();
      });
    }
    const pLevel = document.getElementById("pLevel");
    if (pLevel) {
      pLevel.addEventListener("change", () => {
        promptState.level = pLevel.value;
        updatePromptOnly();
      });
    }
    const pFramework = document.getElementById("pFramework");
    if (pFramework) {
      pFramework.addEventListener("change", () => {
        promptState.framework = pFramework.value;
        updatePromptOnly();
      });
    }
    const pAddon = document.getElementById("pAddon");
    if (pAddon) {
      pAddon.addEventListener("change", () => {
        promptState.addonId = pAddon.value;
        LS.set("prompt", promptState);
        render();
      });
    }
    const pInterviewRole = document.getElementById("pInterviewRole");
    if (pInterviewRole) {
      pInterviewRole.addEventListener("input", () => {
        promptState.interviewRole = pInterviewRole.value;
        updatePromptOnly();
      });
    }
    const pGoal = document.getElementById("pGoal");
    if (pGoal) {
      pGoal.addEventListener("input", () => {
        promptState.goal = pGoal.value;
        updatePromptOnly();
      });
    }
  }

  /* ---------- Delegated Click Events ---------- */
  document.getElementById("content").addEventListener("click", (e) => {
    const rev = e.target.closest("[data-reveal]");
    if (rev && rev.classList.contains("blurred")) {
      rev.classList.toggle("revealed");
      return;
    }

    const t = e.target.closest(
      "[data-say],[data-copy],[data-master],[data-star],[data-go],[data-jump-fw],[data-scroll-id],[data-toggle-bd],[data-practice-fw],[data-role],[data-use-role],[data-tpl-topic],[data-tpl-status],[data-exp-view],[data-exp-cat],[data-exp-group],[data-exp-status],[data-fc-deck],[data-pick-goal],[data-timer-fw],[data-action]"
    );
    if (!t) return;

    if (t.dataset.say) {
      say(t.dataset.say);
    } else if (t.dataset.copy) {
      copyText(t.dataset.copy, "Đã sao chép vào clipboard!");
    } else if (t.dataset.master) {
      toggleMastered(t.dataset.master);
      render();
    } else if (t.dataset.star) {
      toggleStarred(t.dataset.star);
      render();
    } else if (t.dataset.go) {
      if (t.dataset.go === "expressions-fc") {
        ui.expView = "flashcard";
        setTab("expressions");
      } else {
        setTab(t.dataset.go);
      }
    } else if (t.dataset.jumpFw) {
      setTab("frameworks", { scrollToId: "fw-" + t.dataset.jumpFw });
    } else if (t.dataset.scrollId) {
      const target = document.getElementById(t.dataset.scrollId);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (t.dataset.toggleBd) {
      const id = t.dataset.toggleBd;
      if (ui.fwBreakdownOpen.has(id)) ui.fwBreakdownOpen.delete(id);
      else ui.fwBreakdownOpen.add(id);
      render();
    } else if (t.dataset.practiceFw) {
      stopTimer();
      ui.timerFwId = t.dataset.practiceFw;
      ui.timerSeconds = 0;
      ui.timerQuestionIdx = 0;
      const fw = D.frameworks.find((f) => f.id === t.dataset.practiceFw);
      if (fw) {
        promptState.framework = fw.name;
        LS.set("prompt", promptState);
      }
      setTab("practice", { scrollToId: "speaking-room" });
    } else if (t.dataset.role) {
      ui.roleId = t.dataset.role;
      render();
    } else if (t.dataset.useRole) {
      promptState.roleId = t.dataset.useRole;
      LS.set("prompt", promptState);
      setTab("practice");
      showToast("Đã nạp vai trò vào Prompt AI!");
    } else if (t.dataset.tplTopic) {
      ui.tplTopic = t.dataset.tplTopic;
      render();
    } else if (t.dataset.tplStatus) {
      ui.tplStatus = t.dataset.tplStatus;
      render();
    } else if (t.dataset.expView) {
      ui.expView = t.dataset.expView;
      ui.fcFlipped = false;
      render();
    } else if (t.dataset.expCat) {
      ui.expCat = t.dataset.expCat;
      ui.expGroup = "all";
      render();
    } else if (t.dataset.expGroup) {
      ui.expGroup = t.dataset.expGroup;
      render();
    } else if (t.dataset.expStatus) {
      ui.expStatus = t.dataset.expStatus;
      render();
    } else if (t.dataset.fcDeck) {
      ui.fcDeck = t.dataset.fcDeck;
      ui.fcIndex = 0;
      ui.fcFlipped = false;
      ui.fcOrder = null;
      render();
    } else if (t.dataset.pickGoal) {
      promptState.goal = t.dataset.pickGoal;
      LS.set("prompt", promptState);
      render();
    } else if (t.dataset.timerFw) {
      stopTimer();
      ui.timerFwId = t.dataset.timerFw;
      ui.timerSeconds = 0;
      ui.timerQuestionIdx = 0;
      render();
    } else if (t.dataset.action) {
      handleAction(t.dataset.action);
    }
  });

  function handleAction(act) {
    if (act === "reroll-daily") {
      const daily = ensureDaily();
      daily.ids = pickThreeIds(todayKey() + Math.random(), true);
      LS.set("daily", daily);
      render();
      showToast("Đã đổi 3 cụm mới cho hôm nay!");
    } else if (act === "toggle-dom-vi") {
      ui.domainHideVi = !ui.domainHideVi;
      render();
    } else if (act === "toggle-dom-en") {
      ui.domainHideEn = !ui.domainHideEn;
      render();
    } else if (act === "toggle-tpl-cloze") {
      ui.tplCloze = !ui.tplCloze;
      render();
    } else if (act === "random-tpl") {
      const pick = ALL_TEMPLATES[Math.floor(Math.random() * ALL_TEMPLATES.length)];
      ui.tplRandom = pick;
      render();
    } else if (act === "toggle-exp-vi") {
      ui.expHideVi = !ui.expHideVi;
      render();
    } else if (act === "toggle-exp-en") {
      ui.expHideEn = !ui.expHideEn;
      render();
    } else if (act === "fc-flip") {
      ui.fcFlipped = !ui.fcFlipped;
      render();
    } else if (act === "fc-next") {
      const deck = getFlashcardDeck();
      if (deck.length) ui.fcIndex = (ui.fcIndex + 1) % deck.length;
      ui.fcFlipped = false;
      render();
    } else if (act === "fc-prev") {
      const deck = getFlashcardDeck();
      if (deck.length) ui.fcIndex = (ui.fcIndex - 1 + deck.length) % deck.length;
      ui.fcFlipped = false;
      render();
    } else if (act === "fc-dir") {
      ui.fcDir = ui.fcDir === "en2vi" ? "vi2en" : "en2vi";
      ui.fcFlipped = false;
      render();
    } else if (act === "fc-shuffle") {
      const deck = getFlashcardDeck();
      const ids = deck.map((x) => x.id);
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      ui.fcOrder = { deck: ui.fcDeck, ids };
      ui.fcIndex = 0;
      ui.fcFlipped = false;
      render();
      showToast("Đã xáo trộn bộ thẻ!");
    } else if (act === "fc-starred") {
      ui.expView = "flashcard";
      ui.fcDeck = "starred";
      ui.fcIndex = 0;
      ui.fcFlipped = false;
      setTab("expressions");
    } else if (act === "copy-prompt") {
      copyText(buildPromptText(), "Đã sao chép Prompt! Dán vào AI để luyện nói.");
    } else if (act === "timer-toggle") {
      toggleTimer();
    } else if (act === "timer-reset") {
      stopTimer();
      ui.timerSeconds = 0;
      render();
    } else if (act === "timer-rec") {
      if (window.Recorder) window.Recorder.toggle();
    } else if (act === "timer-random") {
      stopTimer();
      ui.timerSeconds = 0;
      const curFw = D.frameworks.find((f) => f.id === ui.timerFwId) || D.frameworks[0];
      ui.timerQuestionIdx = (ui.timerQuestionIdx + 1) % (curFw.practiceQuestions.length || 1);
      render();
    } else if (act === "clear-global-search") {
      ui.globalQuery = "";
      globalSearchEl.value = "";
      clearSearchBtn.hidden = true;
      render();
    }
  }

  /* ---------- Keyboard shortcuts ---------- */
  document.addEventListener("keydown", (e) => {
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    const typing = tag === "input" || tag === "textarea" || tag === "select";

    if (e.key === "/" && !typing) {
      e.preventDefault();
      globalSearchEl.focus();
      return;
    }
    if (e.key === "Escape" && document.activeElement === globalSearchEl) {
      ui.globalQuery = "";
      globalSearchEl.value = "";
      clearSearchBtn.hidden = true;
      globalSearchEl.blur();
      render();
      return;
    }

    if (!typing && ui.tab === "expressions" && ui.expView === "flashcard" && !ui.globalQuery.trim()) {
      if (e.code === "Space") {
        e.preventDefault();
        handleAction("fc-flip");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleAction("fc-next");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleAction("fc-prev");
      } else if (e.key.toLowerCase() === "a") {
        const deck = getFlashcardDeck();
        const cur = deck[ui.fcIndex];
        if (cur) say(cur.en);
      }
    }
  });

  /* ---------- Sync updates ---------- */
  window.addEventListener("sync:applied", () => {
    mastered = new Set(Array.isArray(LS.get("mastered", [])) ? LS.get("mastered", []) : []);
    starred = new Set(Array.isArray(LS.get("starred", [])) ? LS.get("starred", []) : []);
    dailyState = LS.get("daily", dailyState);
    promptState = LS.get("prompt", promptState);
    try {
      applyTheme(JSON.parse(localStorage.getItem("hub:theme") || "null"));
    } catch {}
    render();
  });

  /* ---------- Init from hash ---------- */
  const hashTab = (location.hash || "").slice(1);
  const validTabs = ["overview", "frameworks", "domain", "templates", "expressions", "practice", "saved"];
  if (validTabs.includes(hashTab)) {
    ui.tab = hashTab;
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === ui.tab));
  }

  ensureDaily();
  render();
})();
