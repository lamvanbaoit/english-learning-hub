#!/usr/bin/env python3
"""
English Learning Hub — server local có đăng nhập & đồng bộ tiến độ.

Chạy:   python3 server.py                 (mặc định cổng 8765, dữ liệu ở ./progress)
        python3 server.py --data "/đường/dẫn/Google Drive/EnglishProgress"

Tiến độ của mỗi tài khoản lưu thành 1 file JSON trong thư mục dữ liệu.
Muốn học tiếp ở máy khác: để thư mục dữ liệu trong Google Drive / iCloud / Dropbox
(hoặc commit nó qua git), rồi trỏ --data tới cùng thư mục đó trên máy kia.

API (chỉ nghe ở 127.0.0.1):
  POST /api/register {user, password}         -> {user, token}
  POST /api/login    {user, password}         -> {user, token}
  POST /api/sync     {token, keys, anki?, full?, ankiFull?} -> {keys, anki, updated}
"""
import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import sys
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
USER_RE = re.compile(r"^[a-z0-9_.-]{2,32}$")
PBKDF2_ITER = 200_000
MAX_BODY = 30 * 1024 * 1024  # 30 MB
LOCK = threading.Lock()
DATA: Path = ROOT / "progress"


# ---------------- lưu trữ ----------------
def read_json(path: Path, default):
    try:
        return json.loads(path.read_text("utf-8"))
    except FileNotFoundError:
        return default
    except (json.JSONDecodeError, OSError):
        return default


def write_json(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), "utf-8")
    os.replace(tmp, path)  # ghi nguyên tử, tránh hỏng file khi Drive đang đồng bộ


def secret_key() -> bytes:
    p = DATA / ".secret"
    if not p.exists():
        DATA.mkdir(parents=True, exist_ok=True)
        p.write_text(secrets.token_hex(32))
    return p.read_text().strip().encode()


def hash_pw(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), PBKDF2_ITER).hex()


def make_token(user: str, pw_hash: str) -> str:
    # Token không cần lưu ở server; đổi mật khẩu là token cũ hết hiệu lực
    sig = hmac.new(secret_key(), f"{user}:{pw_hash[:16]}".encode(), hashlib.sha256).hexdigest()
    return f"{user}.{sig}"


def check_token(token: str):
    if not isinstance(token, str) or "." not in token:
        return None
    user = token.split(".", 1)[0]
    u = read_json(DATA / "users.json", {}).get(user)
    if not u or not hmac.compare_digest(make_token(user, u["hash"]), token):
        return None
    return user


# ---------------- gộp dữ liệu ----------------
def merge(server: dict, body: dict) -> dict:
    """Gộp theo từng khóa: bản có thời điểm sửa mới hơn thắng. Trả về phần client cần cập nhật."""
    s_keys = server.setdefault("keys", {})
    c_keys = body.get("keys") or {}
    for k, e in c_keys.items():
        if not isinstance(e, dict) or not isinstance(e.get("t"), (int, float)):
            continue
        if k not in s_keys or e["t"] > s_keys[k]["t"]:
            s_keys[k] = {"v": e.get("v"), "t": e["t"]}
    out_keys = {
        k: e for k, e in s_keys.items()
        if (k in c_keys and e["t"] > (c_keys[k].get("t") or 0)) or (k not in c_keys and body.get("full"))
    }

    out_anki = {}
    c_anki = body.get("anki")
    if isinstance(c_anki, dict):
        s_anki = server.setdefault("anki", {})
        for ck, rec in c_anki.items():
            if isinstance(rec, dict) and (ck not in s_anki or (rec.get("updatedAt") or 0) > (s_anki[ck].get("updatedAt") or 0)):
                s_anki[ck] = rec
        out_anki = {
            ck: rec for ck, rec in s_anki.items()
            if (ck in c_anki and (rec.get("updatedAt") or 0) > (c_anki[ck].get("updatedAt") or 0))
            or (ck not in c_anki and body.get("ankiFull"))
        }
    return {"keys": out_keys, "anki": out_anki}


# ---------------- HTTP ----------------
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Luôn hỏi lại server (trả 304 nếu file không đổi) → không còn cảnh phải Cmd+Shift+R
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            sys.stderr.write("%s %s\n" % (time.strftime("%H:%M:%S"), fmt % args))

    def reply(self, code: int, obj) -> None:
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if not self.path.startswith("/api/"):
            return self.reply(404, {"error": "Không tìm thấy"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY:
                return self.reply(413, {"error": "Dữ liệu quá lớn"})
            body = json.loads(self.rfile.read(n) or b"{}")
        except (ValueError, json.JSONDecodeError):
            return self.reply(400, {"error": "Dữ liệu gửi lên không hợp lệ"})

        route = self.path.split("?")[0]
        if route in ("/api/register", "/api/login"):
            return self.auth(route.endswith("register"), body)
        if route == "/api/sync":
            user = check_token(body.get("token"))
            if not user:
                return self.reply(401, {"error": "Phiên đăng nhập hết hạn, hãy đăng nhập lại"})
            path = DATA / "users" / f"{user}.json"
            with LOCK:
                server = read_json(path, {})
                out = merge(server, body)
                server["updated"] = int(time.time() * 1000)
                write_json(path, server)
            out["updated"] = server["updated"]
            return self.reply(200, out)
        return self.reply(404, {"error": "Không tìm thấy"})

    def auth(self, register: bool, body: dict):
        user = str(body.get("user") or "").strip().lower()
        pw = str(body.get("password") or "")
        if not USER_RE.match(user):
            return self.reply(400, {"error": "Tên đăng nhập 2–32 ký tự: chữ không dấu, số, . _ -"})
        if len(pw) < 4:
            return self.reply(400, {"error": "Mật khẩu cần ít nhất 4 ký tự"})
        with LOCK:
            users = read_json(DATA / "users.json", {})
            if register:
                if user in users:
                    return self.reply(409, {"error": "Tên này đã có. Hãy đăng nhập hoặc chọn tên khác"})
                salt = secrets.token_hex(16)
                users[user] = {"salt": salt, "hash": hash_pw(pw, salt), "created": int(time.time())}
                write_json(DATA / "users.json", users)
            u = users.get(user)
        if not u or not hmac.compare_digest(hash_pw(pw, u["salt"]), u["hash"]):
            return self.reply(401, {"error": "Sai tên đăng nhập hoặc mật khẩu"})
        return self.reply(200, {"user": user, "token": make_token(user, u["hash"])})


def main():
    global DATA
    ap = argparse.ArgumentParser(description="English Learning Hub server")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8765)))
    # Thứ tự ưu tiên: --data > biến môi trường ENGLISH_HUB_DATA > hub_config.json > ./progress
    cfg = read_json(ROOT / "hub_config.json", {})
    default_data = os.environ.get("ENGLISH_HUB_DATA") or cfg.get("data_dir") or str(ROOT / "progress")
    ap.add_argument("--data", default=default_data,
                    help="Thư mục lưu tài khoản & tiến độ (đặt trong Google Drive/iCloud để dùng nhiều máy)")
    args = ap.parse_args()
    DATA = Path(args.data).expanduser()
    if not DATA.is_absolute():
        DATA = ROOT / DATA
    DATA = DATA.resolve()
    DATA.mkdir(parents=True, exist_ok=True)

    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Handler, directory=str(ROOT)))
    print(f"English Learning Hub: http://127.0.0.1:{args.port}/index.html")
    print(f"Dữ liệu tiến độ: {DATA}")
    print("Giữ cửa sổ này mở trong lúc học. Ctrl+C để tắt.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
