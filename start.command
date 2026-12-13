#!/bin/bash
# Bấm đúp để mở English Learning Hub qua server local (có đăng nhập & đồng bộ tiến độ).
# Luôn dùng cổng 8765 để dữ liệu học được lưu chung một chỗ trong trình duyệt.
# Thư mục lưu tiến độ: sửa "data_dir" trong hub_config.json (xem README_SYNC.md).
cd "$(dirname "$0")" || exit 1
PORT=8765
URL="http://127.0.0.1:$PORT/index.html"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Chưa có Python 3. Cài từ https://www.python.org/downloads/ rồi bấm lại file này."
  read -r -p "Nhấn Enter để đóng..."
  exit 1
fi

if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  # Server cũ (python -m http.server) không có API đăng nhập → trả 501 cho POST
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "http://127.0.0.1:$PORT/api/login" -d '{}' 2>/dev/null)
  if [ "$CODE" = "400" ] || [ "$CODE" = "401" ]; then
    echo "Server đã chạy sẵn, mở trình duyệt..."
    open "$URL"
    exit 0
  fi
  echo "Cổng $PORT đang bị một server cũ (không có đăng nhập) chiếm."
  echo "Đóng cửa sổ Terminal đang chạy server cũ, hoặc chạy lệnh:  kill \$(lsof -t -iTCP:$PORT -sTCP:LISTEN)"
  read -r -p "Nhấn Enter để đóng..."
  exit 1
fi

(sleep 1; open "$URL") &
exec python3 server.py --port "$PORT"
