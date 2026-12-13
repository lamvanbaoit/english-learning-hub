/*
 * ☁️ Đăng nhập & đồng bộ tiến độ giữa các máy (cần chạy server.py — start.command / start.bat).
 *
 * - Nạp file này trong <head>, TRƯỚC script của app: lúc mở trang nó kéo tiến độ mới nhất
 *   từ server (đồng bộ, rất nhanh vì server ở 127.0.0.1) rồi app mới đọc localStorage.
 * - Mỗi lần app ghi localStorage (các khóa tiến độ), sau ~1.5s tự đẩy lên server.
 * - Gộp theo từng khóa: bản sửa mới hơn thắng → học 2 app khác nhau ở 2 máy không đè nhau.
 * - Trang Anki Reader: đồng bộ thêm tiến độ thẻ trong IndexedDB (gộp theo từng thẻ).
 * - Trang chủ: hiện nút tài khoản trong #syncSlot.
 */
(function () {
  if (window.Sync) return;
  const PREFIXES = ["hub:", "mau_cau_", "btfl_", "dtfl_", "etfl_", "speak_now_", "video_int_"];
  const isSynced = (k) => typeof k === "string" && PREFIXES.some((p) => k.startsWith(p));
  let ls;
  try { ls = window.localStorage; } catch { return; }

  const origSet = Storage.prototype.setItem;
  const origRemove = Storage.prototype.removeItem;
  const get = (k) => { try { return ls.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { origSet.call(ls, k, v); } catch {} };
  const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };

  let auth = parse(get("sync:auth"), null); // { user, token }
  let meta = parse(get("sync:meta"), {});   // { khóa: thời điểm sửa (ms) }
  const dirty = new Set();
  let applying = false, timer = null;
  const status = { state: auth ? "idle" : "off", last: Number(get("sync:last")) || 0, error: "" };
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => { try { fn({ ...status, user: auth?.user }); } catch {} });

  // ---------- Theo dõi thay đổi localStorage ----------
  function touched(k) {
    meta[k] = Date.now();
    put("sync:meta", JSON.stringify(meta));
    dirty.add(k);
    schedule();
  }
  Storage.prototype.setItem = function (k, v) {
    origSet.call(this, k, v);
    if (this === ls && !applying && isSynced(k)) touched(k);
  };
  Storage.prototype.removeItem = function (k) {
    origRemove.call(this, k);
    if (this === ls && !applying && isSynced(k)) touched(k);
  };

  function collect(onlyKeys) {
    const keys = {};
    const want = onlyKeys ? [...onlyKeys] : null;
    if (want) {
      want.forEach((k) => (keys[k] = { v: get(k), t: meta[k] || 0 }));
      return keys;
    }
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (isSynced(k)) keys[k] = { v: get(k), t: meta[k] || 0 };
    }
    for (const k in meta) if (isSynced(k) && !(k in keys)) keys[k] = { v: null, t: meta[k] }; // đã xóa
    return keys;
  }

  function apply(keys) {
    let changed = 0;
    applying = true;
    try {
      for (const [k, e] of Object.entries(keys || {})) {
        if (!isSynced(k) || !e || e.t <= (meta[k] || 0)) continue;
        if (e.v === null || e.v === undefined) ls.removeItem(k);
        else ls.setItem(k, e.v);
        meta[k] = e.t;
        changed++;
      }
    } finally {
      applying = false;
    }
    put("sync:meta", JSON.stringify(meta));
    return changed;
  }

  // ---------- Gọi server ----------
  function post(path, body, opts = {}) {
    if (opts.blocking) {
      const x = new XMLHttpRequest();
      try {
        x.open("POST", path, false);
        x.setRequestHeader("Content-Type", "application/json");
        x.send(JSON.stringify(body));
      } catch {
        return { ok: false, status: 0, data: null };
      }
      return { ok: x.status >= 200 && x.status < 300, status: x.status, data: parse(x.responseText, null) };
    }
    return fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: !!opts.keepalive,
    })
      .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => null) }))
      .catch(() => ({ ok: false, status: 0, data: null }));
  }

  function handleResult(r) {
    if (r.ok) {
      status.state = "idle";
      status.error = "";
      status.last = Date.now();
      put("sync:last", String(status.last));
    } else if (r.status === 401) {
      logout(true);
      status.error = r.data?.error || "Phiên đăng nhập hết hạn";
    } else {
      status.state = "error";
      status.error = r.status === 0 || r.status === 404 || r.status === 501
        ? "Không thấy server đồng bộ. Hãy mở web bằng start.command / start.bat."
        : r.data?.error || `Lỗi ${r.status}`;
    }
    emit();
  }

  // Đồng bộ toàn bộ (kéo + đẩy). Trả về số khóa vừa được cập nhật từ server.
  function fullSync(blocking) {
    if (!auth) return blocking ? 0 : Promise.resolve(0);
    const body = { token: auth.token, keys: collect(), full: true };
    status.state = "syncing";
    const done = (r) => {
      handleResult(r);
      if (!r.ok) return 0;
      dirty.clear();
      return apply(r.data.keys);
    };
    return blocking ? done(post("/api/sync", body, { blocking: true })) : post("/api/sync", body).then(done);
  }

  function push(keepalive) {
    clearTimeout(timer);
    if (!auth || !dirty.size) return Promise.resolve();
    const keys = collect(dirty);
    dirty.clear();
    status.state = "syncing";
    emit();
    return post("/api/sync", { token: auth.token, keys }, { keepalive }).then((r) => {
      if (!r.ok && r.status !== 401) Object.keys(keys).forEach((k) => dirty.add(k)); // thử lại lần sau
      handleResult(r);
      if (r.ok) apply(r.data.keys);
    });
  }
  function schedule() {
    if (!auth) return;
    clearTimeout(timer);
    timer = setTimeout(() => push(false), 1500);
  }
  addEventListener("pagehide", () => push(true));
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && push(true));

  // ---------- Đăng nhập / đăng xuất ----------
  async function login(user, password, register) {
    const r = await post(register ? "/api/register" : "/api/login", { user, password });
    if (!r.ok) {
      if (r.status === 0 || r.status === 404 || r.status === 501)
        throw new Error("Không thấy server đồng bộ. Hãy tắt server cũ rồi mở web bằng start.command / start.bat.");
      throw new Error(r.data?.error || `Lỗi ${r.status}`);
    }
    auth = { user: r.data.user, token: r.data.token };
    put("sync:auth", JSON.stringify(auth));
    status.state = "idle";
    const changed = await fullSync(false);
    if (location.pathname.includes("anki-reader")) await ankiSync(true);
    return changed;
  }
  function logout(silent) {
    auth = null;
    try { origRemove.call(ls, "sync:auth"); } catch {}
    status.state = "off";
    if (!silent) emit();
  }

  // ---------- Anki Reader: tiến độ thẻ trong IndexedDB ----------
  const ANKI = { db: "AnkiReaderDB", version: 3, stores: ["packs", "progress", "files"] };
  let ankiSig = "";
  function ankiOpen() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(ANKI.db, ANKI.version);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        const keyPath = { packs: "fileName", progress: "cardKey", files: "fileName" };
        ANKI.stores.forEach((s) => db.objectStoreNames.contains(s) || db.createObjectStore(s, { keyPath: keyPath[s] }));
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function ankiAll() {
    const db = await ankiOpen();
    return new Promise((resolve, reject) => {
      const req = db.transaction("progress", "readonly").objectStore("progress").getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  async function ankiPutAll(records) {
    const db = await ankiOpen();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("progress", "readwrite");
      records.forEach((r) => tx.objectStore("progress").put(r));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }
  async function ankiSync(full) {
    if (!auth) return;
    let list;
    try { list = await ankiAll(); } catch { return; }
    const sig = list.length + ":" + list.reduce((m, r) => Math.max(m, r.updatedAt || 0), 0);
    if (!full && sig === ankiSig) return; // không có gì mới
    const anki = {};
    list.forEach((r) => (anki[r.cardKey] = r));
    const r = await post("/api/sync", { token: auth.token, keys: {}, anki, ankiFull: !!full });
    handleResult(r);
    if (!r.ok) return;
    ankiSig = sig;
    const incoming = Object.values(r.data.anki || {});
    if (incoming.length) {
      await ankiPutAll(incoming);
      // App đã đọc tiến độ cũ khi khởi động → tải lại 1 lần để thấy bản mới
      if (!sessionStorage.getItem("sync:ankiReloaded")) {
        sessionStorage.setItem("sync:ankiReloaded", "1");
        location.reload();
      }
    } else {
      sessionStorage.removeItem("sync:ankiReloaded");
    }
  }
  if (location.pathname.includes("anki-reader") && "indexedDB" in window) {
    addEventListener("load", () => {
      ankiSync(true);
      setInterval(() => ankiSync(false), 20000);
    });
    addEventListener("pagehide", () => ankiSync(false));
  }

  // ---------- Kéo dữ liệu mới nhất trước khi app khởi động ----------
  if (auth) fullSync(true);

  // ---------- Nút tài khoản (trang chủ) ----------
  const fmtTime = (ms) => (ms ? new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "chưa");
  function mountUi() {
    const slot = document.getElementById("syncSlot");
    if (!slot) return;
    const style = document.createElement("style");
    style.textContent = `
      .sync-chip.err { color: var(--warn, #d97706); }
      .sync-modal { position: fixed; inset: 0; z-index: 100; background: rgba(2,6,23,.55); display: none; align-items: center; justify-content: center; padding: 16px; }
      .sync-modal.show { display: flex; }
      .sync-box { width: min(400px, 100%); background: var(--surface, #fff); color: var(--text, #0f172a); border: 1px solid var(--border, #e2e8f0);
        border-radius: 16px; padding: 20px; box-shadow: 0 20px 50px -20px rgba(0,0,0,.5); display: grid; gap: 12px; }
      .sync-box h3 { font-size: 18px; font-weight: 800; }
      .sync-box p { color: var(--muted, #475569); font-size: 13.5px; line-height: 1.55; }
      .sync-box input { font: inherit; font-size: 15px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border, #e2e8f0);
        background: var(--surface-2, #f1f5f9); color: inherit; width: 100%; }
      .sync-box input:focus { outline: none; border-color: var(--accent, #4f46e5); }
      .sync-row { display: flex; gap: 8px; flex-wrap: wrap; }
      .sync-row button { flex: 1; font: inherit; font-weight: 700; font-size: 14px; padding: 10px; border-radius: 10px; cursor: pointer;
        border: 1px solid var(--border, #e2e8f0); background: var(--surface-2, #f1f5f9); color: inherit; }
      .sync-row button.pri { background: var(--accent, #4f46e5); border-color: var(--accent, #4f46e5); color: #fff; }
      .sync-err { color: #dc2626; font-size: 13px; font-weight: 600; min-height: 1em; }
    `;
    document.head.appendChild(style);

    const chip = document.createElement("button");
    chip.className = "icon-btn sync-chip";
    chip.type = "button";
    const modal = document.createElement("div");
    modal.className = "sync-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    slot.appendChild(chip);
    document.body.appendChild(modal);

    function renderChip(s = { ...status, user: auth?.user }) {
      chip.classList.toggle("err", s.state === "error");
      chip.textContent = !s.user
        ? "👤 Đăng nhập"
        : s.state === "syncing"
        ? `☁️ ${s.user} · đang đồng bộ…`
        : s.state === "error"
        ? `⚠️ ${s.user} · chưa đồng bộ`
        : `☁️ ${s.user} · ${fmtTime(s.last)}`;
      chip.title = s.error || (s.user ? "Tiến độ đang được đồng bộ" : "Đăng nhập để học tiếp ở máy khác");
    }

    function renderModal(err = "") {
      const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      modal.innerHTML = auth
        ? `<div class="sync-box">
            <h3>☁️ Tài khoản: ${esc(auth.user)}</h3>
            <p>Tiến độ tự đồng bộ mỗi khi bạn học. Lần đồng bộ gần nhất: <b>${fmtTime(status.last)}</b>.</p>
            ${status.error ? `<div class="sync-err">${esc(status.error)}</div>` : ""}
            <div class="sync-row"><button type="button" class="pri" data-act="now">🔄 Đồng bộ ngay</button><button type="button" data-act="out">Đăng xuất</button></div>
            <div class="sync-row"><button type="button" data-act="close">Đóng</button></div>
          </div>`
        : `<form class="sync-box">
            <h3>👤 Đăng nhập để đồng bộ</h3>
            <p>Đăng nhập cùng một tài khoản ở máy khác để học tiếp. Tiến độ lưu trong thư mục dữ liệu của server (xem hướng dẫn trong README_SYNC.md).</p>
            <input name="user" placeholder="Tên đăng nhập (chữ không dấu, số)" autocomplete="username" required />
            <input name="password" type="password" placeholder="Mật khẩu (ít nhất 4 ký tự)" autocomplete="current-password" required />
            <div class="sync-err">${esc(err)}</div>
            <div class="sync-row"><button type="submit" class="pri" data-act="login">Đăng nhập</button><button type="submit" data-act="register">Tạo tài khoản</button></div>
            <div class="sync-row"><button type="button" data-act="close">Để sau</button></div>
          </form>`;
      const form = modal.querySelector("form");
      if (form) {
        form.user.focus();
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const register = e.submitter?.dataset.act === "register";
          form.querySelectorAll("button").forEach((b) => (b.disabled = true));
          try {
            const changed = await login(form.user.value, form.password.value, register);
            if (changed) location.reload(); // có dữ liệu từ máy khác → tải lại để hiển thị
            else close();
          } catch (ex) {
            renderModal(ex.message);
          }
        });
      }
    }
    function open() { renderModal(); modal.classList.add("show"); }
    function close() { modal.classList.remove("show"); renderChip(); }

    chip.addEventListener("click", open);
    modal.addEventListener("click", async (e) => {
      if (e.target === modal) return close();
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "close") close();
      else if (act === "out") { logout(); close(); }
      else if (act === "now") {
        const changed = await fullSync(false);
        if (changed) location.reload();
        else renderModal();
      }
    });
    modal.addEventListener("keydown", (e) => e.key === "Escape" && close());
    listeners.add(renderChip);
    renderChip();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountUi);
  else mountUi();

  window.Sync = {
    get user() { return auth?.user || null; },
    get status() { return { ...status }; },
    syncNow: () => fullSync(false),
    login, logout,
    onChange: (fn) => listeners.add(fn),
  };
})();
