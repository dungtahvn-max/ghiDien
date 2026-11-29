# Hướng dẫn Triển khai Supabase & Cloudflare Pages (Miễn phí 100% Zero-Backend)

## Bước 1: Khởi tạo Cơ sở dữ liệu trên Supabase
1. Truy cập [https://supabase.com](https://supabase.com) và tạo một Project mới (chọn Region gần Việt Nam như **Singapore**).
2. Vào menu **SQL Editor** -> nhấn **New query**.
3. Copy toàn bộ nội dung file `supabase/schema.sql` dán vào trình soạn thảo và bấm **Run**.
   - Script sẽ tự động tạo đủ 5 bảng (`rooms`, `tenants`, `water_submissions_temp`, `monthly_readings`, `app_settings`), khởi tạo đủ **119 phòng** kèm lộ trình chuẩn (A) và lộ trình thực tế (B), đánh chỉ mục (`INDEX`), kích hoạt **RLS** (ẩn toàn bộ CCCD/SĐT/mật khẩu khỏi truy cập công khai) và tạo các hàm RPC bảo mật.
4. Vào **Project Settings** -> **API** để lấy 2 thông số:
   - **Project URL** (`SUPABASE_URL`)
   - **anon public key** (`SUPABASE_ANON_KEY`)

## Bước 2: Gắn thông số Supabase vào ứng dụng
Bạn có thể chọn 1 trong 2 cách:
- **Cách 1 (Biến môi trường - Khuyên dùng khi deploy Git)**: Tạo file `.env` (hoặc cấu hình Environment Variables trên Cloudflare Pages / Vercel):
  ```env
  VITE_SUPABASE_URL="https://xxxx.supabase.co"
  VITE_SUPABASE_ANON_KEY="eyJhbGciOi..."
  ```
- **Cách 2 (Điền trực tiếp)**: Mở file `src/lib/supabase.ts` và thay thế `YOUR_SUPABASE_URL` và `YOUR_SUPABASE_ANON_KEY`.

## Bước 3: Đóng gói & Kéo thả lên Cloudflare Pages
1. Chạy lệnh build tĩnh:
   ```bash
   npm install
   npm run build
   ```
   Thư mục tĩnh `dist/` sẽ được sinh ra (100% HTML/JS/CSS tĩnh, không cần server backend).
2. Đăng nhập [Cloudflare Dashboard](https://dash.cloudflare.com) -> **Workers & Pages** -> **Create** -> **Pages** -> **Upload assets**.
3. Đặt tên dự án (ví dụ: `dien-nuoc-nha-tro`), kéo thả trực tiếp thư mục `dist/` vào và bấm **Deploy site**.
4. Gửi đường link `.pages.dev` cho người thuê trọ sử dụng hàng tháng; chủ trọ bấm biểu tượng **Chìa khóa** ở góc trên bên phải và nhập mật khẩu mặc định `1235` (có thể đổi mật khẩu mới trong phần **Cài đặt cổng**).
