/*
 * 🎙️ Ghi âm & nghe lại giọng mình — dùng chung cho mọi app trong English Learning Hub.
 * - Hiện nút nổi góc phải dưới: bấm để ghi, bấm lần nữa để dừng, rồi "▶ Nghe giọng tôi".
 * - Trang khác có thể gọi API: window.Recorder.toggle() / .play() / .clear() / .state
 *   và nghe sự kiện window "recorder:change" để cập nhật nút riêng.
 * - Chỉ giữ bản ghi gần nhất trong bộ nhớ (không lưu xuống máy).
 * - Cần mở qua http://127.0.0.1 (start.command) để trình duyệt cho phép dùng micro.
 */
(function () {
  if (window.Recorder) return;

  const state = { status: "idle", url: null, seconds: 0 }; // idle | recording | ready
  let rec = null, chunks = [], timer = null, player = null;

  const style = document.createElement("style");
  style.textContent = `
    .rec-dock { position: fixed; right: 16px; bottom: 16px; z-index: 9999; display: flex; gap: 8px; align-items: center;
      background: var(--surface, #fff); border: 1px solid var(--border, #e2e8f0); border-radius: 999px; padding: 6px;
      box-shadow: 0 10px 30px -12px rgba(15,23,42,.35); font-family: inherit; }
    .rec-dock button { font: inherit; font-size: 13px; font-weight: 700; border-radius: 999px; padding: 8px 14px; cursor: pointer;
      border: 1px solid var(--primary-border, #c7d2fe); background: var(--primary-soft, #eef2ff); color: var(--primary, #4f46e5); white-space: nowrap; }
    .rec-dock button:hover { filter: brightness(.96); }
    .rec-dock .rec-main.on { background: var(--danger, #dc2626); border-color: var(--danger, #dc2626); color: #fff; animation: rec-pulse 1.2s infinite; }
    .rec-dock .rec-play[hidden] { display: none; }
    @keyframes rec-pulse { 50% { box-shadow: 0 0 0 6px rgba(220,38,38,.18); } }
    @media (max-width: 560px) { .rec-dock { right: 10px; bottom: 10px; } .rec-dock button { padding: 7px 11px; } }
  `;
  document.head.appendChild(style);

  const dock = document.createElement("div");
  dock.className = "rec-dock";
  dock.innerHTML = `<button class="rec-main" type="button" title="Ghi âm giọng của bạn">🎙️ Ghi âm</button>
    <button class="rec-play" type="button" hidden title="Nghe lại bản vừa ghi">▶ Nghe giọng tôi</button>`;
  const mainBtn = dock.querySelector(".rec-main");
  const playBtn = dock.querySelector(".rec-play");
  mainBtn.addEventListener("click", () => toggle());
  playBtn.addEventListener("click", () => play());

  function emit() {
    const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    mainBtn.classList.toggle("on", state.status === "recording");
    mainBtn.textContent = state.status === "recording" ? `⏹ Dừng (${fmt(state.seconds)})` : state.status === "ready" ? "🎙️ Ghi lại" : "🎙️ Ghi âm";
    playBtn.hidden = state.status !== "ready";
    window.dispatchEvent(new CustomEvent("recorder:change", { detail: { ...state } }));
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      alertSoft("Trình duyệt không hỗ trợ ghi âm. Hãy mở bằng Chrome/Safari qua start.command.");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      alertSoft("Chưa có quyền dùng micro. Bấm biểu tượng 🔒 trên thanh địa chỉ để cho phép.");
      return;
    }
    stopPlayback();
    chunks = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop()); // tắt đèn micro
      clearInterval(timer);
      if (state.url) URL.revokeObjectURL(state.url);
      state.url = chunks.length ? URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })) : null;
      state.status = state.url ? "ready" : "idle";
      if (state.url) logRecording();
      emit();
    };
    rec.start();
    state.status = "recording";
    state.seconds = 0;
    timer = setInterval(() => {
      state.seconds++;
      if (state.seconds >= 120) stop(); // giới hạn 2 phút
      else emit();
    }, 1000);
    emit();
  }

  function stop() {
    if (rec && rec.state === "recording") rec.stop();
  }

  function toggle() {
    state.status === "recording" ? stop() : start();
  }

  function stopPlayback() {
    if (player) { player.pause(); player = null; }
  }

  function play() {
    if (!state.url) return;
    stopPlayback();
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    document.querySelectorAll("audio, video").forEach((m) => m.pause());
    player = new Audio(state.url);
    player.play();
  }

  function clear() {
    stop();
    stopPlayback();
    if (state.url) URL.revokeObjectURL(state.url);
    state.url = null;
    state.status = "idle";
    emit();
  }

  // Đếm số lần ghi âm mỗi ngày cho biểu đồ tiến độ ở trang chủ
  function logRecording() {
    try {
      const d = new Date();
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const log = JSON.parse(localStorage.getItem("hub:recLog") || "{}");
      log[k] = (log[k] || 0) + 1;
      localStorage.setItem("hub:recLog", JSON.stringify(log));
    } catch {}
  }

  function alertSoft(msg) {
    const t = document.createElement("div");
    t.textContent = msg;
    t.style.cssText = "position:fixed;left:50%;bottom:80px;transform:translateX(-50%);z-index:10000;max-width:90vw;" +
      "background:#0f172a;color:#fff;padding:10px 16px;border-radius:10px;font:600 13px/1.4 inherit;box-shadow:0 10px 30px rgba(0,0,0,.3)";
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  window.Recorder = {
    toggle, play, clear,
    get state() { return { ...state }; },
  };

  function mount() { document.body.appendChild(dock); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
