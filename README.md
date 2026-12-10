# Bảng chiến thuật sân 5 (Futsal)

Web tĩnh (HTML/CSS/JS thuần, không cần build) để mô tả chiến thuật bóng đá sân 5 trên điện thoại.

## Tính năng
- Kéo thả 5 cầu thủ đội nhà (xanh), 5 đội khách (đỏ), thủ môn khác màu, và bóng. Kéo được 2 người cùng lúc bằng 2 ngón.
- Vẽ: **Chạy** (mũi tên liền), **Chuyền** (nét đứt), **Rê bóng** (lượn sóng), **Cong** (vẽ tự do), **Vùng** (khoanh vùng), **Tẩy**. Có 6 màu.
- **Các bước**: vẽ mũi tên từ cầu thủ rồi bấm **+**, bước mới tự đưa cầu thủ và bóng tới đầu mũi tên. Bấm **▶** để phát lại như video.
- 7 đội hình mẫu (1-2-1, 2-2, 3-1, 4-0, 1-1-2, phòng ngự lùi sâu, pressing tầm cao).
- Chạm đúp vào cầu thủ để đổi số áo hoặc tên.
- Hoàn tác / làm lại, tự lưu trên máy, lưu nhiều chiến thuật có tên.
- Chia sẻ bằng link (gửi qua Zalo/Messenger) và xuất ảnh PNG.
- Xoay ngang thì sân nằm ngang. Cài lên màn hình chính như app (PWA), dùng được khi không có mạng.

## Chạy trên máy
```bash
npx serve .
```

## Deploy lên Vercel
**Cách 1 – CLI**
```bash
npm i -g vercel
vercel        # lần đầu: đăng nhập và chọn tạo project mới
vercel --prod
```
**Cách 2 – GitHub**: đẩy thư mục này lên một repo GitHub, vào vercel.com → Add New → Project → Import repo.
Framework Preset: **Other**. Không cần Build Command, Output Directory để trống.
