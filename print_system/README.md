# TaskMate `print_system` — máy trạm in hồ sơ

Service này chạy trên máy trạm Windows, cạnh thư mục `mini_in_file` đã có `in_file.ps1`.
Service tự hỏi backend TaskMate khoảng mỗi 3 giây. Khi có lệnh in từ module **In hồ sơ**, service tải file PDF, DOC hoặc DOCX, lưu file tạm đúng đuôi, gọi `in_file.ps1` và báo kết quả về TaskMate.

`in_file.ps1` nhận diện định dạng theo đuôi của `-InputFile`. Service tự gắn đuôi `.pdf`, `.doc` hoặc `.docx`, người dùng không cần chọn định dạng trên TaskMate.

Máy trạm chỉ cần kết nối Internet ra ngoài. Không cần mở port.

## Yêu cầu

- Windows
- Node.js 18+
- Thư mục `mini_in_file` còn đủ `in_file.ps1` và thư mục `tools`
- Máy in đã cài trên Windows với tên dùng cho tham số `-Printer`, ví dụ `Printer`
- Internet tới backend TaskMate

## Cài đặt

1. Copy cả thư mục `print_system` sang máy trạm.
2. Tạo file cấu hình:

```bat
copy env.example .env
notepad .env
```

3. Điền cấu hình:

```env
TASKMATE_API_URL=https://taskmate-be.onrender.com
PRINT_AGENT_API_KEY=<key trùng PRINT_AGENT_API_KEY trên Render>
PRINT_AGENT_ID=pc-van-phong-in-1
POLL_INTERVAL_MS=3000
PRINT_SCRIPT=C:\Users\Kiosk AI\Desktop\longpip\mini_in_file\in_file.ps1
PRINTER_NAME=Printer
PRINT_TEMP_DIR=C:\Users\Kiosk AI\Desktop\longpip\mini_in_file\incoming
PRINT_TIMEOUT_MS=180000
```

4. Trên Render, thêm biến `PRINT_AGENT_API_KEY` với cùng giá trị. Nếu chưa thêm biến này, backend chấp nhận `MAIL_AGENT_API_KEY` hoặc `HOOKS_API_KEY`; khi đó điền cùng key đó vào `PRINT_AGENT_API_KEY` trên máy trạm.
5. Chạy bằng cách double-click `start.bat`, trong phiên đăng nhập Windows của tài khoản đã in thử thành công (`Kiosk AI`).
6. Giữ cửa sổ đang chạy.

## Kiểm tra

Console khi khởi động:

```text
[print_system] start
  Version : 2.0.0
  API     : https://taskmate-be.onrender.com
  AgentId : pc-van-phong-in-1
  Script  : C:\Users\Kiosk AI\Desktop\longpip\mini_in_file\in_file.ps1
  Printer : Printer
```

Khi nhận lệnh từ TaskMate:

```text
[print_system] claimed pj-...
[print_system] downloaded pj-...
[print_system] printed pj-... OK 2
```

Lệnh mà service gọi tương đương:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -STA -File .\in_file.ps1 -InputFile "<file tạm .pdf, .doc hoặc .docx>" -Printer "Printer"
```

Nếu trên TaskMate chọn **In hai mặt**, lệnh có thêm `-Duplex`.
Nếu chọn **In ngang**, lệnh có thêm `-Landscape`. Có thể chọn cả hai tùy chọn.

## Tự chạy khi đăng nhập Windows

Mở Task Scheduler, tạo task chạy `start.bat` với trigger **At log on** của tài khoản `Kiosk AI`.
