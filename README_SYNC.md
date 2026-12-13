# Đăng nhập & học tiếp trên máy khác

Tiến độ học (việc hôm nay, thẻ đã nhớ, sổ nghe sót, chuỗi ngày, tiến độ Tactics / Speak Now / Anki…) được lưu theo **tài khoản** vào thư mục dữ liệu của server. Máy nào đọc được cùng thư mục đó thì đăng nhập là học tiếp.

## 1. Mở web

- **macOS:** bấm đúp `start.command`
- **Windows:** bấm đúp `start.bat`

Không mở bằng `python3 -m http.server` nữa, vì server cũ không có đăng nhập. Server mới là `server.py`.

## 2. Tạo tài khoản (làm 1 lần)

Trang chủ → nút **👤 Đăng nhập** (góc phải trên) → nhập tên + mật khẩu → **Tạo tài khoản**.
Tiến độ đang có trên máy này sẽ được đẩy lên tài khoản.

Từ đó, mỗi lần bạn học, tiến độ tự lưu (khoảng 1–2 giây sau mỗi thay đổi). Nút hiện `☁️ tên · giờ đồng bộ gần nhất`.

## 3. Cho máy khác dùng chung dữ liệu

Mặc định dữ liệu nằm ở thư mục `progress/` cạnh source code. Chọn **một** trong hai cách:

**Cách A — Google Drive / iCloud / Dropbox (khuyên dùng):**
1. Tạo một thư mục trong Drive, ví dụ `Google Drive/EnglishProgress`.
2. Trên **mỗi máy**, mở `hub_config.json` và sửa đường dẫn:
   ```json
   { "data_dir": "/Users/ten-ban/Library/CloudStorage/GoogleDrive-.../My Drive/EnglishProgress" }
   ```
   Windows ví dụ: `"G:/My Drive/EnglishProgress"` (dùng dấu `/`).
3. Nếu máy cũ đã có tiến độ trong `progress/`, chép toàn bộ nội dung `progress/` (kể cả file ẩn `.secret`) sang thư mục Drive mới.
4. Chạy lại `start.command` / `start.bat`.

**Cách B — Git:** commit cả thư mục `progress/` (kể cả `.secret`) và `pull` trước khi học, `commit + push` sau khi học. Chỉ dùng với repo **private**, vì thư mục này chứa mật khẩu đã mã hóa.

## 4. Trên máy khác

Mở web → **👤 Đăng nhập** bằng đúng tên + mật khẩu → trang tự tải lại với tiến độ mới nhất.

## Lưu ý

- Gộp dữ liệu theo từng phần: mỗi app / mỗi loại dữ liệu lấy bản sửa **mới hơn**. Học Tactics ở máy A và Mẫu câu ở máy B không đè nhau. Nếu cùng một app được học ở 2 máy mà Drive chưa kịp đồng bộ, bản sửa sau cùng sẽ thắng.
- Đợi Drive đồng bộ xong (biểu tượng Drive báo xong) trước khi mở web ở máy kia.
- Anki Reader: tiến độ thẻ được đồng bộ. File `.apkg` thì không, vì đã có sẵn trong source code.
- Bản ghi âm không được lưu, chỉ có số lần ghi âm.
- Quên mật khẩu: xóa tài khoản đó trong `users.json` của thư mục dữ liệu rồi tạo lại cùng tên. Tiến độ trong `users/<tên>.json` vẫn giữ nguyên.
- Server chỉ nghe ở `127.0.0.1`, nên máy khác trong mạng không truy cập được.
