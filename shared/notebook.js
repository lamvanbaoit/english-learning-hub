/*
 * 📒 Sổ nghe sót — ghi lại các cụm nghe nhầm / nghe không ra khi luyện nghe.
 * - Bôi đen một cụm trong bài (script, đáp án…) rồi bấm "📒 Sổ nghe sót": cụm đó tự điền sẵn.
 * - Lưu trong trình duyệt (localStorage "hub:missed"), xem lại cuối tuần ở trang chủ.
 * - Tự ghi kèm khóa học + Unit đang mở (#topbar-breadcrumb).
 */
(function () {
  if (window.MissedNotebook) return;
  const KEY = "hub:missed";
  const COURSE = {
    "basic-tactics-listening": "Basic Tactics",
    "developing-tactics-listening": "Developing Tactics",
    "expanding-tactics-listening": "Expanding Tactics",
    "dictation": "Dictation",
    "nghe_chep": "Dictation",
    "video-intensive": "Dictation",
  };
  const course = COURSE[location.pathname.split("/").filter(Boolean).slice(-2, -1)[0]] || document.title.split(" — ")[0];

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const unit = () => (document.getElementById("topbar-breadcrumb")?.textContent || "").trim();

  const style = document.createElement("style");
  style.textContent = `
    .nb-btn { position: fixed; right: 16px; bottom: 72px; z-index: 9998; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer;
      border-radius: 999px; padding: 8px 14px; border: 1px solid var(--border, #e2e8f0); background: var(--surface, #fff); color: var(--text, #0f172a);
      box-shadow: 0 10px 30px -12px rgba(15,23,42,.35); }
    .nb-btn:hover { border-color: var(--primary, #4f46e5); }
    .nb-panel { position: fixed; right: 16px; bottom: 120px; z-index: 9999; width: min(360px, calc(100vw - 32px)); max-height: min(520px, calc(100vh - 140px));
      display: none; flex-direction: column; background: var(--surface, #fff); color: var(--text, #0f172a); border: 1px solid var(--border, #e2e8f0);
      border-radius: 14px; box-shadow: 0 20px 40px -16px rgba(15,23,42,.45); font-family: inherit; overflow: hidden; }
    .nb-panel.show { display: flex; }
    .nb-top { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: 1px solid var(--border, #e2e8f0); font-weight: 800; font-size: 14px; }
    .nb-top button { border: 0; background: none; font-size: 16px; cursor: pointer; color: inherit; }
    .nb-form { display: grid; gap: 8px; padding: 12px 14px; border-bottom: 1px solid var(--border, #e2e8f0); }
    .nb-form input { font: inherit; font-size: 14px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border, #e2e8f0);
      background: var(--surface-alt, #f1f5f9); color: inherit; width: 100%; box-sizing: border-box; }
    .nb-form input:focus { outline: none; border-color: var(--primary, #4f46e5); }
    .nb-form .nb-src { font-size: 12px; color: var(--text-muted, #475569); }
    .nb-form button { font: inherit; font-size: 13px; font-weight: 700; padding: 8px; border-radius: 8px; cursor: pointer;
      border: 0; background: var(--primary, #4f46e5); color: #fff; }
    .nb-list { overflow-y: auto; padding: 6px 14px 12px; display: grid; gap: 6px; font-size: 13.5px; }
    .nb-item { display: flex; gap: 8px; align-items: flex-start; padding: 8px 0; border-bottom: 1px dashed var(--border, #e2e8f0); }
    .nb-item .t { flex: 1; min-width: 0; }
    .nb-item b { display: block; }
    .nb-item small { color: var(--text-muted, #475569); }
    .nb-item button { border: 0; background: none; cursor: pointer; font-size: 14px; padding: 2px; color: inherit; }
    .nb-empty { color: var(--text-muted, #475569); font-size: 13px; padding: 10px 0; }
  `;
  document.head.appendChild(style);

  const btn = document.createElement("button");
  btn.className = "nb-btn";
  btn.type = "button";
  btn.title = "Bôi đen cụm nghe sót rồi bấm để lưu";
  const panel = document.createElement("div");
  panel.className = "nb-panel";
  panel.innerHTML = `
    <div class="nb-top"><span>📒 Sổ nghe sót</span><button type="button" data-x title="Đóng">✕</button></div>
    <form class="nb-form">
      <input name="text" placeholder="Cụm nghe sót (VD: give someone a call)" autocomplete="off" required />
      <input name="note" placeholder="Ghi chú / nghĩa (không bắt buộc)" autocomplete="off" />
      <div class="nb-src"></div>
      <button type="submit">+ Lưu vào sổ</button>
    </form>
    <div class="nb-list"></div>`;
  const form = panel.querySelector("form");

  // Nhớ đoạn đang bôi đen (bấm nút có thể làm mất vùng chọn)
  let lastSel = "";
  document.addEventListener("selectionchange", () => {
    const s = String(window.getSelection() || "").trim();
    if (s && !panel.contains(document.activeElement)) lastSel = s.slice(0, 160);
  });

  function count() {
    btn.textContent = `📒 Sổ nghe sót (${load().length})`;
  }
  function renderList() {
    const all = load();
    const mine = all.filter((x) => x.course === course).slice(-30).reverse();
    panel.querySelector(".nb-list").innerHTML = mine.length
      ? mine.map((x) => `<div class="nb-item"><div class="t"><b>${esc(x.text)}</b>${x.note ? esc(x.note) + "<br>" : ""}<small>${esc(x.unit || "")} · ${esc(x.date)}</small></div>
          <button type="button" data-say="${esc(x.text)}" title="Nghe">🔊</button><button type="button" data-del="${x.id}" title="Xóa">✕</button></div>`).join("")
      : `<div class="nb-empty">Chưa có cụm nào của ${esc(course)}. Bôi đen cụm bạn nghe sót trong bài rồi bấm nút 📒.</div>`;
  }
  function open() {
    panel.classList.add("show");
    form.text.value = lastSel || "";
    form.note.value = "";
    panel.querySelector(".nb-src").textContent = `${course} · ${unit()}`;
    renderList();
    form.text.focus();
  }
  function close() { panel.classList.remove("show"); }

  btn.addEventListener("mousedown", (e) => e.preventDefault()); // giữ vùng bôi đen
  btn.addEventListener("click", () => (panel.classList.contains("show") ? close() : open()));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = form.text.value.trim();
    if (!text) return;
    const all = load();
    const d = new Date();
    all.push({
      id: Date.now(), text, note: form.note.value.trim(), course, unit: unit(),
      date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    });
    save(all.slice(-500));
    lastSel = "";
    form.text.value = "";
    form.note.value = "";
    count();
    renderList();
    form.text.focus();
  });
  panel.addEventListener("click", (e) => {
    const t = e.target.closest("[data-x],[data-del],[data-say]");
    if (!t) return;
    if (t.dataset.x !== undefined) close();
    else if (t.dataset.del) {
      save(load().filter((x) => String(x.id) !== t.dataset.del));
      count();
      renderList();
    } else if (t.dataset.say && "speechSynthesis" in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t.dataset.say);
      u.lang = "en-US";
      u.rate = 0.9;
      speechSynthesis.speak(u);
    }
  });
  panel.addEventListener("keydown", (e) => {
    e.stopPropagation(); // không để phím tắt của trang bắt khi đang gõ
    if (e.key === "Escape") close();
  });

  window.MissedNotebook = { open, close };
  function mount() {
    document.body.append(btn, panel);
    count();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
