# chrome

Tiện ích Chrome đọc mục "Công việc tôi xử lý chính" trên Văn phòng điện tử VATM và lập báo cáo văn bản thuần.

Tiện ích chỉ đọc chữ đang hiển thị khi người dùng bấm nút. Nó không đăng nhập thay, không cập nhật công việc và không gửi dữ liệu ra ngoài. Danh sách đã đọc chỉ nằm trong bộ nhớ tạm của Chrome, mất khi đóng trình duyệt.

## Cài đặt

1. Tải repository về và giải nén.
2. Mở `chrome://extensions`, bật Chế độ dành cho nhà phát triển (Developer mode).
3. Bấm Tải tiện ích đã giải nén (Load unpacked), chọn thư mục `extension`.

## Sử dụng

1. Đăng nhập Văn phòng điện tử, mở trang Công việc.
2. Bấm biểu tượng tiện ích, bấm "Đọc trang này".
3. Nếu danh sách có nhiều trang, sang trang sau rồi bấm "Đọc trang này" lần nữa.
4. Bấm "Chép báo cáo".

## Giới hạn

Phần đọc trang mới được thử trên trang giả lập, chưa thử trên trang thật sau đăng nhập. Tiện ích so số việc đọc được với số ghi trên trang và cảnh báo khi lệch.

## Kiểm thử

Cần Node.js 22 và Playwright kèm Chromium: `node --test tests/*.test.js`
