/*
 * ☁️ Đăng nhập & đồng bộ tiến độ giữa các máy:
 * - Chạy local (127.0.0.1 / localhost): dùng server.py (tài khoản baolv) hoặc Google Drive.
 * - Chạy online (GitHub Pages): dùng Đăng nhập Google & lưu tiến độ vào Google Drive (appDataFolder).
 */
(function () {
  if (window.Sync) return;
  const GOOGLE_CLIENT_ID = "903706781466-gt4lco8s3kcm69tiktnj162nqdfnf28j.apps.googleusercontent.com";
  const DRIVE_FILE = "english_hub_progress.json";
  const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email";
  const PREFIXES = ["hub:", "mau_cau_", "btfl_", "dtfl_", "etfl_", "speak_now_", "video_int_", "curriculum_", "workplace_"];
  const isSynced = (k) => typeof k === "string" && PREFIXES.some((p) => k.startsWith(p));
  const IS_LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);

  let ls;
  try { ls = window.localStorage; } catch { return; }

  const origSet = Storage.prototype.setItem;
  const origRemove = Storage.prototype.removeItem;
  const get = (k) => { try { return ls.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { origSet.call(ls, k, v); } catch {} };
  const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };

  let auth = parse(get("sync:auth"), null); // { type?: "local"|"gdrive", user, token, exp?, fileId? }
  let meta = parse(get("sync:meta"), {});   // { khóa: thời điểm sửa (ms) }
  const dirty = new Set();
  let applying = false, timer = null;
  const status = { state: auth ? "idle" : "off", last: Number(get("sync:last")) || 0, error: "" };
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => { try { fn({ ...status, user: auth?.user }); } catch {} });

  const getClientId = () => (GOOGLE_CLIENT_ID || get("sync:gdrive_cid") || "").trim();

  // ---------- Theo dõi thay đổi localStorage ----------
  function touched(k) {
    meta[k] = Date.now();
    put("sync:meta", JSON.stringify(meta));
    dirty.add(k);
    schedule();
  }
  Storage.prototype.setItem = function (k, v) {
    const prev = this === ls ? get(k) : null;
    origSet.call(this, k, v);
    if (this === ls && !applying && isSynced(k) && prev !== String(v)) touched(k);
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
    for (const k in meta) if (isSynced(k) && !(k in keys)) keys[k] = { v: null, t: meta[k] };
    return keys;
  }

  function apply(keys) {
    let changed = 0;
    const changedKeys = [];
    applying = true;
    try {
      for (const [k, e] of Object.entries(keys || {})) {
        if (!isSynced(k) || !e || e.t <= (meta[k] || 0)) continue;
        if (e.v === null || e.v === undefined) ls.removeItem(k);
        else ls.setItem(k, e.v);
        meta[k] = e.t;
        changed++;
        changedKeys.push(k);
      }
    } finally {
      applying = false;
    }
    put("sync:meta", JSON.stringify(meta));
    if (changed > 0) {
      try { window.dispatchEvent(new CustomEvent("sync:applied", { detail: { keys: changedKeys } })); } catch {}
    }
    return changed;
  }

  // ---------- Google Drive OAuth & Sync ----------
  let gisLoading = null;
  function loadGis() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (gisLoading) return gisLoading;
    gisLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { gisLoading = null; reject(new Error("Không tải được Google Sign-In. Kiểm tra kết nối mạng.")); };
      document.head.appendChild(s);
    });
    return gisLoading;
  }

  async function requestGoogleToken(promptMode = "consent") {
    const cid = getClientId();
    if (!cid) throw new Error("Chưa có Google OAuth Client ID.");
    await loadGis();
    return new Promise((resolve, reject) => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: cid,
        scope: DRIVE_SCOPE,
        callback: (resp) => {
          if (resp.error) reject(new Error(resp.error_description || resp.error));
          else resolve(resp);
        },
        error_callback: (err) => reject(new Error(err?.message || "Đăng nhập Google bị hủy.")),
      });
      client.requestAccessToken({ prompt: promptMode });
    });
  }

  async function gapiJson(url, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: { Authorization: "Bearer " + auth.token, ...(opts.headers || {}) },
    });
    if (res.status === 401) throw Object.assign(new Error("Phiên Google đã hết hạn"), { status: 401 });
    if (!res.ok) throw new Error(`Lỗi Google Drive (${res.status})`);
    return res.json();
  }

  async function findOrCreateDriveFile() {
    if (auth.fileId) return auth.fileId;
    const q = encodeURIComponent(`name='${DRIVE_FILE}' and trashed=false`);
    const data = await gapiJson(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id)`);
    if (data.files && data.files.length) {
      auth.fileId = data.files[0].id;
      put("sync:auth", JSON.stringify(auth));
      return auth.fileId;
    }
    const metaPart = JSON.stringify({ name: DRIVE_FILE, parents: ["appDataFolder"], mimeType: "application/json" });
    const body = new Blob([
      `--hub\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaPart}\r\n` +
      `--hub\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"keys":{}}\r\n--hub--`
    ], { type: "multipart/related; boundary=hub" });
    const created = await gapiJson("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
      method: "POST",
      body,
    });
    auth.fileId = created.id;
    put("sync:auth", JSON.stringify(auth));
    return auth.fileId;
  }

  async function driveSync(isFull = true, retried = false) {
    if (!auth || auth.type !== "gdrive") return 0;
    if (auth.exp && Date.now() > auth.exp - 60_000) {
      try {
        const tok = await requestGoogleToken("");
        auth.token = tok.access_token;
        auth.exp = Date.now() + Number(tok.expires_in || 3600) * 1000;
        put("sync:auth", JSON.stringify(auth));
      } catch {
        status.state = "error";
        status.error = "Phiên Google hết hạn — bấm để đăng nhập lại.";
        emit();
        return 0;
      }
    }
    status.state = "syncing";
    emit();
    try {
      const fileId = await findOrCreateDriveFile();
      const remoteRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: { Authorization: "Bearer " + auth.token },
      });
      if (remoteRes.status === 404 && !retried) {
        auth.fileId = null;
        put("sync:auth", JSON.stringify(auth));
        return await driveSync(isFull, true);
      }
      if (remoteRes.status === 401) throw Object.assign(new Error("Phiên Google hết hạn"), { status: 401 });
      if (!remoteRes.ok) throw new Error(`Không đọc được dữ liệu Google Drive (${remoteRes.status})`);
      const remoteData = await remoteRes.json().catch(() => ({ keys: {} }));
      const remoteKeys = (remoteData && typeof remoteData.keys === "object" && remoteData.keys) || {};
      const localKeys = collect();
      const merged = { ...remoteKeys };
      let needUpload = !remoteData.updated;
      for (const [k, le] of Object.entries(localKeys)) {
        const re = remoteKeys[k];
        if (!re || (le.t || 0) > (re.t || 0)) {
          merged[k] = le;
          needUpload = true;
        }
      }
      const changed = apply(remoteKeys);
      if (needUpload) {
        await gapiJson(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keys: merged, updated: Date.now() }),
        });
      }
      dirty.clear();
      status.state = "idle";
      status.error = "";
      status.last = Date.now();
      put("sync:last", String(status.last));
      emit();
      return changed;
    } catch (ex) {
      if (ex.status === 401) {
        status.state = "error";
        status.error = "Phiên Google hết hạn — bấm để đăng nhập lại.";
      } else {
        status.state = "error";
        status.error = ex.message || "Lỗi đồng bộ Google Drive";
      }
      emit();
      return 0;
    }
  }

  async function loginGoogle(clientIdInput) {
    const cid = (clientIdInput || getClientId()).trim();
    if (!cid) throw new Error("Vui lòng nhập Google OAuth Client ID trước.");
    put("sync:gdrive_cid", cid);
    const tok = await requestGoogleToken("select_account");
    let email = "Google Drive";
    try {
      const u = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: "Bearer " + tok.access_token },
      }).then((r) => (r.ok ? r.json() : null));
      if (u?.email) email = u.email;
    } catch {}
    auth = {
      type: "gdrive",
      user: email,
      token: tok.access_token,
      exp: Date.now() + Number(tok.expires_in || 3600) * 1000,
      fileId: null,
    };
    put("sync:auth", JSON.stringify(auth));
    status.state = "idle";
    return await driveSync(true);
  }

  // ---------- Gọi server local (server.py) ----------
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
        ? "Không thấy server đồng bộ. Hãy mở web bằng start.command."
        : r.data?.error || `Lỗi ${r.status}`;
    }
    emit();
  }

  function fullSync(blocking) {
    if (!auth) return blocking ? 0 : Promise.resolve(0);
    if (auth.type === "gdrive") return blocking ? 0 : driveSync(true);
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
    if (auth.type === "gdrive") return driveSync(false);
    const keys = collect(dirty);
    dirty.clear();
    status.state = "syncing";
    emit();
    return post("/api/sync", { token: auth.token, keys }, { keepalive }).then((r) => {
      if (!r.ok && r.status !== 401) Object.keys(keys).forEach((k) => dirty.add(k));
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
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      push(true);
    } else if (document.visibilityState === "visible" && auth && status.state !== "syncing") {
      if (!status.last || Date.now() - status.last >= 30_000) fullSync(false);
    }
  });
  setInterval(() => {
    if (auth && document.visibilityState === "visible" && status.state !== "syncing") {
      fullSync(false);
    }
  }, 120_000);

  // ---------- Đăng nhập / đăng xuất ----------
  async function login(user, password, register) {
    const r = await post(register ? "/api/register" : "/api/login", { user, password });
    if (!r.ok) {
      if (r.status === 0 || r.status === 404 || r.status === 501)
        throw new Error("Không thấy server đồng bộ local. Hãy mở web bằng start.command hoặc dùng Google Drive.");
      throw new Error(r.data?.error || `Lỗi ${r.status}`);
    }
    auth = { type: "local", user: r.data.user, token: r.data.token };
    put("sync:auth", JSON.stringify(auth));
    status.state = "idle";
    return await fullSync(false);
  }

  function logout(silent) {
    auth = null;
    try { origRemove.call(ls, "sync:auth"); } catch {}
    status.state = "off";
    if (!silent) emit();
  }

  // ---------- Kéo dữ liệu mới nhất lúc mở trang ----------
  if (auth) {
    if (auth.type === "gdrive") {
      addEventListener("load", () => { driveSync(true); });
    } else if (IS_LOCAL) {
      fullSync(true);
    }
  }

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
      .sync-box { width: min(420px, 100%); background: var(--surface, #fff); color: var(--text, #0f172a); border: 1px solid var(--border, #e2e8f0);
        border-radius: 16px; padding: 20px; box-shadow: 0 20px 50px -20px rgba(0,0,0,.5); display: grid; gap: 12px; }
      .sync-box h3 { font-size: 18px; font-weight: 800; }
      .sync-box p { color: var(--muted, #475569); font-size: 13.5px; line-height: 1.55; }
      .sync-box input { font: inherit; font-size: 14.5px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border, #e2e8f0);
        background: var(--surface-2, #f1f5f9); color: inherit; width: 100%; }
      .sync-box input:focus { outline: none; border-color: var(--accent, #4f46e5); }
      .sync-row { display: flex; gap: 8px; flex-wrap: wrap; }
      .sync-row button { flex: 1; font: inherit; font-weight: 700; font-size: 14px; padding: 10px; border-radius: 10px; cursor: pointer;
        border: 1px solid var(--border, #e2e8f0); background: var(--surface-2, #f1f5f9); color: inherit; }
      .sync-row button.pri { background: var(--accent, #4f46e5); border-color: var(--accent, #4f46e5); color: var(--on-primary, #fff); }
      .sync-err { color: var(--danger, #dc2626); font-size: 13px; font-weight: 600; min-height: 1em; }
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
      if (auth) {
        modal.innerHTML = `<div class="sync-box">
          <h3>☁️ ${auth.type === "gdrive" ? "Google Drive: " : "Tài khoản: "}${esc(auth.user)}</h3>
          <p>Tiến độ tự đồng bộ mỗi khi bạn học. Lần đồng bộ gần nhất: <b>${fmtTime(status.last)}</b>.</p>
          ${status.error ? `<div class="sync-err">${esc(status.error)}</div>` : ""}
          <div class="sync-row">
            <button type="button" class="pri" data-act="now">🔄 Đồng bộ ngay</button>
            ${auth.type === "gdrive" ? `<button type="button" data-act="reauth">🔑 Đăng nhập lại Google</button>` : ""}
            <button type="button" data-act="out">Đăng xuất</button>
          </div>
          <div class="sync-row"><button type="button" data-act="close">Đóng</button></div>
        </div>`;
        return;
      }

      if (!IS_LOCAL) {
        const savedCid = getClientId();
        modal.innerHTML = `<form class="sync-box">
          <h3>☁️ Đồng bộ qua Google Drive</h3>
          <p>Đăng nhập Google để lưu &amp; đồng bộ tiến độ học giữa điện thoại và các máy tính (lưu ẩn riêng trong Google Drive của bạn).</p>
          ${GOOGLE_CLIENT_ID ? "" : `<input name="cid" placeholder="Dán Google OAuth Client ID (*.apps.googleusercontent.com)" value="${esc(savedCid)}" required />`}
          <div class="sync-err">${esc(err)}</div>
          <div class="sync-row"><button type="submit" class="pri" data-act="gdrive">🔐 Đăng nhập bằng Google</button></div>
          <div class="sync-row"><button type="button" data-act="close">Để sau</button></div>
        </form>`;
        const form = modal.querySelector("form");
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          form.querySelectorAll("button").forEach((b) => (b.disabled = true));
          try {
            const changed = await loginGoogle(form.cid ? form.cid.value : "");
            if (changed) location.reload();
            else close();
          } catch (ex) {
            renderModal(ex.message);
          }
        });
        return;
      }

      modal.innerHTML = `<form class="sync-box">
        <h3>👤 Đăng nhập để đồng bộ</h3>
        <p>Đăng nhập tài khoản local (<code>server.py</code>) để lưu tiến độ vào thư mục Drive trên máy.</p>
        <input name="user" placeholder="Tên đăng nhập (chữ không dấu, số)" autocomplete="username" required />
        <input name="password" type="password" placeholder="Mật khẩu (ít nhất 4 ký tự)" autocomplete="current-password" required />
        <div class="sync-err">${esc(err)}</div>
        <div class="sync-row"><button type="submit" class="pri" data-act="login">Đăng nhập</button><button type="submit" data-act="register">Tạo tài khoản</button></div>
        <div class="sync-row"><button type="button" data-act="close">Để sau</button></div>
      </form>`;
      const form = modal.querySelector("form");
      form.user.focus();
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const register = e.submitter?.dataset.act === "register";
        form.querySelectorAll("button").forEach((b) => (b.disabled = true));
        try {
          const changed = await login(form.user.value, form.password.value, register);
          if (changed) location.reload();
          else close();
        } catch (ex) {
          renderModal(ex.message);
        }
      });
    }
    function open() { renderModal(); modal.classList.add("show"); }
    function close() { modal.classList.remove("show"); renderChip(); }

    chip.addEventListener("click", open);
    modal.addEventListener("click", async (e) => {
      if (e.target === modal) return close();
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "close") close();
      else if (act === "out") { logout(); close(); }
      else if (act === "reauth") {
        try {
          const changed = await loginGoogle();
          if (changed) location.reload();
          else renderModal();
        } catch (ex) { renderModal(ex.message); }
      }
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
    login, loginGoogle, logout,
    onChange: (fn) => listeners.add(fn),
  };
})();
