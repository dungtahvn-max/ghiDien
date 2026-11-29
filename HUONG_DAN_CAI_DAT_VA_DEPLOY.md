# Hướng dẫn Tạo dữ liệu trống (119 phòng) trên Supabase & Deploy lên Vercel qua GitHub

Tài liệu này hướng dẫn chi tiết 2 bước:
1. Khởi tạo cơ sở dữ liệu **trống hoàn toàn** (không có dữ liệu mẫu người ở hay chỉ số giả, chỉ có sẵn danh sách cố định đúng **119 phòng** và lộ trình A/B) trên Supabase.
2. Đưa mã nguồn lên GitHub và triển khai miễn phí lên **Vercel**.

---

## PHẦN 1: Tạo dữ liệu trống đủ 119 phòng trên Supabase

Project Supabase của bạn đã được gắn sẵn trong `src/lib/supabase.ts`:
- **Project URL**: `https://cmlwrdwrrzquauzxwayb.supabase.co`

### Bước 1.1: Mở SQL Editor
1. Truy cập [https://supabase.com/dashboard](https://supabase.com/dashboard) và chọn đúng Project `cmlwrdwrrzquauzxwayb`.
2. Ở thanh menu bên trái, bấm vào **SQL Editor** -> bấm **+ New query**.

### Bước 1.2: Chạy kịch bản khởi tạo 119 phòng (BẮT BUỘC CHẠY TRƯỚC)
1. Mở file **`supabase/schema.sql`** trong dự án này (không phải file hướng dẫn này).
2. Copy **toàn bộ** nội dung file `supabase/schema.sql` dán vào khung **SQL Editor** của Supabase.
3. Bấm nút **Run** (hoặc nhấn `Ctrl + Enter`).
4. Ở cuối file đã tích hợp sẵn câu lệnh kiểm tra: sau khi chạy xong bảng kết quả sẽ hiện ngay `tong_phong = 119`, `tong_nguoi_o = 0`, `tong_tam = 0`, `tong_chi_so = 0`.

> **Lưu ý về dữ liệu được tạo ra:**
> - Bảng `rooms`: Đã tự động nạp đủ **119 phòng** của bạn:
>   - `A001` -> `A080` (**Dãy trước**: 80 phòng)
>   - `B001` -> `B034` (**Dãy sau**: 34 phòng)
>   - `K001` -> `K004` (**Ki-ốt**: 4 ki-ốt)
>   - `N001` (**Nhà ở**: Nhà ở Xửu)
>   - Kèm sẵn thứ tự **Chế độ A** (chuẩn) và **Chế độ B** (lộ trình đi bộ 119 phòng).
> - Bảng `tenants` (người ở trọ): **Trống 100%** (0 dòng).
> - Bảng `water_submissions_temp` (nước người thuê gửi tạm): **Trống 100%** (0 dòng).
> - Bảng `monthly_readings` (chỉ số điện nước hàng tháng): **Trống 100%** (0 dòng).
> - Bảng `app_settings`: Gồm trạng thái cổng đang mở (`portal_open = true`), thông báo trống (`announcement = ''`) và mật khẩu quản trị mặc định (`admin_password = 1235`).

### Bước 1.3: Kiểm tra chi tiết từng khu vực (Chỉ chạy SAU KHI đã chạy xong Bước 1.2)
Nếu muốn xem số phòng theo từng dãy, tạo query mới và chạy:

```sql
SELECT zone, COUNT(*) AS so_phong
FROM public.rooms
GROUP BY zone
ORDER BY zone;
```

Kết quả đúng: Dãy trước `80`, Dãy sau `34`, Ki-ốt `4`, Nhà ở `1` (Tổng `119`).

*(Nếu sau này trong quá trình test bạn muốn xóa sạch dữ liệu nhập thử để về lại trạng thái trống chỉ còn 119 phòng, chạy lệnh sau trong SQL Editor:)*
```sql
TRUNCATE TABLE public.water_submissions_temp, public.monthly_readings, public.tenants;
```

---

## PHẦN 2: Hướng dẫn Deploy lên Vercel thông qua GitHub

Ứng dụng là web tĩnh 100% (Vite + React SPA), không cần backend server, chạy hoàn toàn miễn phí trên Vercel Hobby Plan.

### Bước 2.1: Đẩy mã nguồn lên GitHub
1. Đăng nhập [https://github.com](https://github.com) và bấm **New repository** (góc trên bên phải dấu `+`).
2. Đặt tên repository (ví dụ: `dien-nuoc-nha-tro`), chọn **Private** hoặc **Public**, **không** tích chọn README/gitignore (vì dự án đã có sẵn), rồi bấm **Create repository**.
3. Mở Terminal tại thư mục dự án trên máy tính của bạn và chạy lần lượt các lệnh:

```bash
git init
git add .
git commit -m "Khoi tao he thong thu thap dien nuoc nha tro 119 phong"
git branch -M main
git remote add origin https://github.com/<TEN_TAI_KHOAN_GITHUB>/dien-nuoc-nha-tro.git
git push -u origin main
```
*(Thay `<TEN_TAI_KHOAN_GITHUB>` bằng tên tài khoản GitHub của bạn).*

### Bước 2.2: Kết nối GitHub và Deploy trên Vercel
1. Truy cập [https://vercel.com](https://vercel.com) và đăng nhập bằng tài khoản **GitHub** (`Continue with GitHub`).
2. Tại màn hình Dashboard của Vercel, bấm **Add New...** -> chọn **Project**.
3. Tìm repository `dien-nuoc-nha-tro` trong danh sách và bấm **Import**.
4. Kiểm tra các thông số cấu hình Build (Vercel sẽ tự động nhận diện Vite):
   - **Framework Preset**: `Vite`
   - **Root Directory**: `./`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
5. Mở mục **Environment Variables** và thêm 2 biến môi trường sau (khuyến nghị đặt ở đây để sau này dễ đổi mà không cần sửa code):
   - Name: `VITE_SUPABASE_URL`
     Value: `https://cmlwrdwrrzquauzxwayb.supabase.co`
   - Name: `VITE_SUPABASE_ANON_KEY`
     Value: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNtbHdyZHdycnpxdWF1enh3YXliIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NTI3MjcsImV4cCI6MjExMTUyODcyN30.CzQ1PO5ByypwaaUHv0iS-EE_hnUG_n2-jq5k4oqFFpI`
6. Bấm nút **Deploy** và đợi khoảng 30–60 giây.

### Bước 2.3: Kiểm tra & Vận hành thực tế
1. Sau khi deploy xong, Vercel sẽ cấp cho bạn đường link dạng `https://dien-nuoc-nha-tro.vercel.app`.
2. Mở link trên điện thoại:
   - Trang chính là trang công khai để người thuê gửi chỉ số nước.
   - Bấm biểu tượng **Chìa khóa** ở góc trên bên phải -> nhập mật khẩu mặc định `1235` để vào trang Quản trị.
   - Trong trang Quản trị, bấm **icon Menu (3 gạch ngang)** ở góc trên bên trái để mở thanh Sidebar chứa đầy đủ 3 tab (`Duyệt nước`, `Ghi điện nước`, `Người ở trọ`), chọn kỳ tháng, khóa/mở cổng, cài đặt (đổi mật khẩu, nhập thông báo) và đăng xuất.
3. **Cập nhật tự động**: Mỗi khi bạn sửa code và chạy `git push`, Vercel sẽ tự động build và cập nhật website mới chỉ sau vài chục giây.
