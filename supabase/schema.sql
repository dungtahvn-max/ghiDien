-- ============================================================================
-- HỆ THỐNG THU THẬP CHỈ SỐ NƯỚC & GHI ĐIỆN NƯỚC NHÀ TRỌ (119 PHÒNG)
-- Kịch bản SQL hoàn chỉnh cho Supabase PostgreSQL
-- Chạy trực tiếp toàn bộ file này trong Supabase SQL Editor
-- ============================================================================

-- 0. Đảm bảo extension sinh UUID
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TẠO CÁC BẢNG DỮ LIỆU
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.rooms (
  room_code TEXT PRIMARY KEY,
  zone TEXT NOT NULL CHECK (zone IN ('Dãy trước', 'Dãy sau', 'Ki-ốt', 'Nhà ở')),
  room_name TEXT NOT NULL,
  sort_order_a INT NOT NULL UNIQUE,
  sort_order_b INT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE,
  full_name TEXT,
  cccd TEXT,
  dob TEXT,
  gender TEXT,
  phone TEXT,
  move_in_date TEXT,
  is_representative BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.water_submissions_temp (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_month TEXT NOT NULL CHECK (billing_month ~ '^\d{4}-\d{2}$'),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE,
  water_index NUMERIC NOT NULL CHECK (water_index >= 0),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.monthly_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_month TEXT NOT NULL CHECK (billing_month ~ '^\d{4}-\d{2}$'),
  room_code TEXT NOT NULL REFERENCES public.rooms(room_code) ON DELETE CASCADE,
  electric_index NUMERIC CHECK (electric_index IS NULL OR electric_index >= 0),
  water_index NUMERIC CHECK (water_index IS NULL OR water_index >= 0),
  note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_monthly_readings_month_room UNIQUE (billing_month, room_code)
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- ============================================================================
-- 2. ĐÁNH CHỈ MỤC (INDEXES) TỐI ƯU HIỆU NĂNG TRUY VẤN < 50MS
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_rooms_zone ON public.rooms(zone);
CREATE INDEX IF NOT EXISTS idx_rooms_sort_a ON public.rooms(sort_order_a);
CREATE INDEX IF NOT EXISTS idx_rooms_sort_b ON public.rooms(sort_order_b);

CREATE INDEX IF NOT EXISTS idx_tenants_room_code ON public.tenants(room_code);
CREATE INDEX IF NOT EXISTS idx_tenants_is_representative ON public.tenants(room_code, is_representative);

CREATE INDEX IF NOT EXISTS idx_water_temp_billing_month ON public.water_submissions_temp(billing_month);
CREATE INDEX IF NOT EXISTS idx_water_temp_room_code ON public.water_submissions_temp(room_code);
CREATE INDEX IF NOT EXISTS idx_water_temp_month_room_time
  ON public.water_submissions_temp(billing_month, room_code, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_monthly_readings_billing_month ON public.monthly_readings(billing_month);
CREATE INDEX IF NOT EXISTS idx_monthly_readings_room_code ON public.monthly_readings(room_code);

-- ============================================================================
-- 3. SEED DỮ LIỆU KHỞI TẠO 119 PHÒNG (ĐỦ SORT_ORDER_A VÀ SORT_ORDER_B)
-- ============================================================================

WITH route_b AS (
  SELECT ARRAY[
    'K001','K002','A006','A005','A004','A003','A002','A001',
    'A007','A013','A014','A008','A009','A015','A016','A010',
    'A011','A017','A018','A012','A028','A029','A030','A031',
    'A032','A033','A034','A035','A036','A037','A038','A039',
    'A040','A041','A042','A043','A044','A045','A046','A047',
    'A048','A049','A050','A051','A052','A053','A054','A055',
    'A056','A057','A058','A059','A060','A061','A062','A063',
    'A064','A065','A066','A067','A068','A069','A070','A071',
    'A072','A073','A074','A075','A076','A077','A078','A079',
    'A080','B016','B029','B015','B028','B014','B027','B013',
    'B026','B012','B025','B011','B030','B031','B032','B033',
    'B034','B010','B024','B009','B023','B008','B022','B007',
    'B021','B006','B020','B005','B019','B004','B018','B003',
    'B017','B002','B001','K004','A027','A022','A026','A021',
    'A025','A020','A024','A019','K003','A023','N001'
  ]::TEXT[] AS arr
),
seed_rooms AS (
  -- Dãy trước: A001..A080 (1..80)
  SELECT
    'A' || LPAD(i::TEXT, 3, '0') AS room_code,
    'Dãy trước' AS zone,
    'Phòng ' || i::TEXT AS room_name,
    i AS sort_order_a
  FROM generate_series(1, 80) AS i

  UNION ALL

  -- Dãy sau: B001..B034 (81..114)
  SELECT
    'B' || LPAD(i::TEXT, 3, '0') AS room_code,
    'Dãy sau' AS zone,
    'Phòng ' || i::TEXT AS room_name,
    80 + i AS sort_order_a
  FROM generate_series(1, 34) AS i

  UNION ALL

  -- Ki-ốt: K001..K004 (115..118)
  SELECT
    'K' || LPAD(i::TEXT, 3, '0') AS room_code,
    'Ki-ốt' AS zone,
    'Ki-ốt ' || i::TEXT AS room_name,
    114 + i AS sort_order_a
  FROM generate_series(1, 4) AS i

  UNION ALL

  -- Nhà ở: N001 (119)
  SELECT
    'N001' AS room_code,
    'Nhà ở' AS zone,
    'Nhà ở Xửu' AS room_name,
    119 AS sort_order_a
)
INSERT INTO public.rooms (room_code, zone, room_name, sort_order_a, sort_order_b)
SELECT
  sr.room_code,
  sr.zone,
  sr.room_name,
  sr.sort_order_a,
  array_position(rb.arr, sr.room_code) AS sort_order_b
FROM seed_rooms sr
CROSS JOIN route_b rb
ON CONFLICT (room_code) DO UPDATE SET
  zone = EXCLUDED.zone,
  room_name = EXCLUDED.room_name,
  sort_order_a = EXCLUDED.sort_order_a,
  sort_order_b = EXCLUDED.sort_order_b;

-- Cài đặt mặc định hệ thống (dữ liệu trống, không có dữ liệu mẫu)
INSERT INTO public.app_settings (key, value) VALUES
  ('portal_open', 'true'),
  ('announcement', ''),
  ('override_month', ''),
  ('admin_password', '1235')
ON CONFLICT (key) DO NOTHING;

-- ============================================================================
-- 4. BẢO MẬT ROW LEVEL SECURITY (RLS) & PUBLIC VIEWS (KHÔNG LỘ CCCD / SĐT)
-- ============================================================================

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_submissions_temp ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Xóa policy cũ nếu chạy lại script
DROP POLICY IF EXISTS "Public read rooms" ON public.rooms;

-- Chỉ cho phép công khai đọc bảng rooms; khóa hoàn toàn truy cập trực tiếp
-- lên tenants, water_submissions_temp, monthly_readings, app_settings
CREATE POLICY "Public read rooms"
  ON public.rooms
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- View công khai: Danh sách phòng kèm TÊN người đại diện (tuyệt đối KHÔNG lộ CCCD, SĐT, ngày sinh)
CREATE OR REPLACE VIEW public.public_room_directory AS
SELECT
  r.room_code,
  r.zone,
  r.room_name,
  r.sort_order_a,
  r.sort_order_b,
  (
    SELECT t.full_name
    FROM public.tenants t
    WHERE t.room_code = r.room_code
      AND t.full_name IS NOT NULL
      AND BTRIM(t.full_name) <> ''
    ORDER BY t.is_representative DESC, t.created_at ASC
    LIMIT 1
  ) AS representative_name
FROM public.rooms r
ORDER BY r.sort_order_a ASC;

-- View công khai: Chỉ trả về cấu hình cổng (tuyệt đối KHÔNG lộ admin_password)
CREATE OR REPLACE VIEW public.public_app_config AS
SELECT key, value
FROM public.app_settings
WHERE key IN ('portal_open', 'announcement', 'override_month');

GRANT SELECT ON public.public_room_directory TO anon, authenticated;
GRANT SELECT ON public.public_app_config TO anon, authenticated;

-- ============================================================================
-- 5. POSTGRES RPC FUNCTIONS (PUBLIC SUBMIT & ADMIN SECURITY DEFINER)
-- ============================================================================

-- Hàm nội bộ kiểm tra mật khẩu Admin
CREATE OR REPLACE FUNCTION public.internal_assert_admin(p_password TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected TEXT;
BEGIN
  SELECT value INTO v_expected FROM public.app_settings WHERE key = 'admin_password';
  IF v_expected IS NULL THEN
    v_expected := '1235';
  END IF;
  IF p_password IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'Mật khẩu quản trị không chính xác.';
  END IF;
END;
$$;

-- [PUBLIC] Người thuê gửi chỉ số nước vào bảng tạm (chỉ cho phép khi cổng đang mở)
CREATE OR REPLACE FUNCTION public.submit_water_reading(
  p_billing_month TEXT,
  p_room_code TEXT,
  p_water_index NUMERIC
)
RETURNS public.water_submissions_temp
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_portal_open TEXT;
  v_inserted public.water_submissions_temp;
BEGIN
  SELECT value INTO v_portal_open FROM public.app_settings WHERE key = 'portal_open';
  IF COALESCE(v_portal_open, 'true') = 'false' THEN
    RAISE EXCEPTION 'Cổng gửi chỉ số nước hiện đang tạm khóa.';
  END IF;

  IF p_water_index IS NULL OR p_water_index < 0 THEN
    RAISE EXCEPTION 'Chỉ số nước phải là số không âm hợp lệ.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.rooms WHERE room_code = p_room_code) THEN
    RAISE EXCEPTION 'Mã phòng không tồn tại.';
  END IF;

  INSERT INTO public.water_submissions_temp (billing_month, room_code, water_index)
  VALUES (p_billing_month, p_room_code, p_water_index)
  RETURNING * INTO v_inserted;

  RETURN v_inserted;
END;
$$;

-- [ADMIN] Xác thực đăng nhập
CREATE OR REPLACE FUNCTION public.admin_verify_password(p_password TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected TEXT;
BEGIN
  SELECT value INTO v_expected FROM public.app_settings WHERE key = 'admin_password';
  RETURN p_password IS NOT DISTINCT FROM COALESCE(v_expected, '1235');
END;
$$;

-- [ADMIN] Tải trọn gói dữ liệu Dashboard trong 1 truy vấn duy nhất
CREATE OR REPLACE FUNCTION public.admin_get_dashboard_data(
  p_password TEXT,
  p_billing_month TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year INT;
  v_month INT;
  v_prev_month TEXT;
  v_settings JSONB;
  v_temp JSONB;
  v_curr JSONB;
  v_prev JSONB;
  v_tenants JSONB;
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  v_year := SPLIT_PART(p_billing_month, '-', 1)::INT;
  v_month := SPLIT_PART(p_billing_month, '-', 2)::INT;
  IF v_month = 1 THEN
    v_prev_month := (v_year - 1)::TEXT || '-12';
  ELSE
    v_prev_month := v_year::TEXT || '-' || LPAD((v_month - 1)::TEXT, 2, '0');
  END IF;

  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb)
  INTO v_settings
  FROM public.app_settings
  WHERE key IN ('portal_open', 'announcement', 'override_month');

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.submitted_at DESC), '[]'::jsonb)
  INTO v_temp
  FROM public.water_submissions_temp t
  WHERE t.billing_month = p_billing_month;

  SELECT COALESCE(jsonb_agg(row_to_json(r)), '[]'::jsonb)
  INTO v_curr
  FROM public.monthly_readings r
  WHERE r.billing_month = p_billing_month;

  SELECT COALESCE(jsonb_agg(row_to_json(r)), '[]'::jsonb)
  INTO v_prev
  FROM public.monthly_readings r
  WHERE r.billing_month = v_prev_month;

  SELECT COALESCE(jsonb_agg(row_to_json(tn) ORDER BY tn.created_at ASC), '[]'::jsonb)
  INTO v_tenants
  FROM public.tenants tn;

  RETURN jsonb_build_object(
    'settings', v_settings,
    'temp_submissions', v_temp,
    'current_readings', v_curr,
    'previous_readings', v_prev,
    'tenants', v_tenants
  );
END;
$$;

-- [ADMIN] Cập nhật cài đặt cổng & thông báo
CREATE OR REPLACE FUNCTION public.admin_update_settings(
  p_password TEXT,
  p_portal_open TEXT,
  p_announcement TEXT,
  p_override_month TEXT,
  p_new_password TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  INSERT INTO public.app_settings (key, value) VALUES
    ('portal_open', COALESCE(p_portal_open, 'true')),
    ('announcement', COALESCE(p_announcement, '')),
    ('override_month', COALESCE(p_override_month, ''))
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

  IF p_new_password IS NOT NULL AND BTRIM(p_new_password) <> '' THEN
    INSERT INTO public.app_settings (key, value)
    VALUES ('admin_password', BTRIM(p_new_password))
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
  END IF;
END;
$$;

-- [ADMIN] Đổ chỉ số nước đã duyệt vào bảng chính và xóa toàn bộ bản ghi tạm của các phòng đó
CREATE OR REPLACE FUNCTION public.admin_commit_water_submissions(
  p_password TEXT,
  p_billing_month TEXT,
  p_items JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
  v_code TEXT;
  v_val NUMERIC;
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_code := v_item->>'room_code';
    v_val := (v_item->>'water_index')::NUMERIC;

    INSERT INTO public.monthly_readings (billing_month, room_code, water_index, updated_at)
    VALUES (p_billing_month, v_code, v_val, NOW())
    ON CONFLICT (billing_month, room_code)
    DO UPDATE SET
      water_index = EXCLUDED.water_index,
      updated_at = NOW();

    DELETE FROM public.water_submissions_temp
    WHERE billing_month = p_billing_month
      AND room_code = v_code;
  END LOOP;
END;
$$;

-- [ADMIN] Ghi / Cập nhật trực tiếp chỉ số điện nước cho 1 phòng (Upsert)
CREATE OR REPLACE FUNCTION public.admin_upsert_reading(
  p_password TEXT,
  p_billing_month TEXT,
  p_room_code TEXT,
  p_electric_index NUMERIC,
  p_water_index NUMERIC,
  p_note TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  INSERT INTO public.monthly_readings (
    billing_month, room_code, electric_index, water_index, note, updated_at
  )
  VALUES (
    p_billing_month, p_room_code, p_electric_index, p_water_index, p_note, NOW()
  )
  ON CONFLICT (billing_month, room_code)
  DO UPDATE SET
    electric_index = EXCLUDED.electric_index,
    water_index = EXCLUDED.water_index,
    note = EXCLUDED.note,
    updated_at = NOW();
END;
$$;

-- [ADMIN] Upsert hàng loạt chỉ số (Import Excel kỳ trước / Đồng bộ Offline Queue)
CREATE OR REPLACE FUNCTION public.admin_batch_upsert_readings(
  p_password TEXT,
  p_billing_month TEXT,
  p_items JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO public.monthly_readings (
      billing_month, room_code, electric_index, water_index, note, updated_at
    )
    VALUES (
      p_billing_month,
      v_item->>'room_code',
      NULLIF(v_item->>'electric_index', '')::NUMERIC,
      NULLIF(v_item->>'water_index', '')::NUMERIC,
      CASE WHEN v_item ? 'note' THEN v_item->>'note' ELSE NULL END,
      NOW()
    )
    ON CONFLICT (billing_month, room_code)
    DO UPDATE SET
      electric_index = CASE
        WHEN v_item ? 'electric_index' AND v_item->>'electric_index' IS NOT NULL
          THEN (v_item->>'electric_index')::NUMERIC
        WHEN v_item ? 'electric_index' AND v_item->'electric_index' = 'null'::jsonb
          THEN NULL
        ELSE public.monthly_readings.electric_index
      END,
      water_index = CASE
        WHEN v_item ? 'water_index' AND v_item->>'water_index' IS NOT NULL
          THEN (v_item->>'water_index')::NUMERIC
        WHEN v_item ? 'water_index' AND v_item->'water_index' = 'null'::jsonb
          THEN NULL
        ELSE public.monthly_readings.water_index
      END,
      note = CASE
        WHEN v_item ? 'note' THEN v_item->>'note'
        ELSE public.monthly_readings.note
      END,
      updated_at = NOW();
  END LOOP;
END;
$$;

-- [ADMIN] Thêm hoặc sửa thông tin người ở trọ
CREATE OR REPLACE FUNCTION public.admin_save_tenant(
  p_password TEXT,
  p_tenant JSONB
)
RETURNS public.tenants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_room TEXT;
  v_is_rep BOOLEAN;
  v_count INT;
  v_saved public.tenants;
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  v_id := NULLIF(p_tenant->>'id', '')::UUID;
  v_room := p_tenant->>'room_code';
  v_is_rep := COALESCE((p_tenant->>'is_representative')::BOOLEAN, FALSE);

  SELECT COUNT(*) INTO v_count FROM public.tenants WHERE room_code = v_room;
  IF v_count = 0 THEN
    v_is_rep := TRUE;
  END IF;

  IF v_is_rep THEN
    UPDATE public.tenants SET is_representative = FALSE WHERE room_code = v_room;
  END IF;

  IF v_id IS NOT NULL THEN
    UPDATE public.tenants SET
      room_code = v_room,
      full_name = NULLIF(BTRIM(COALESCE(p_tenant->>'full_name', '')), ''),
      cccd = NULLIF(BTRIM(COALESCE(p_tenant->>'cccd', '')), ''),
      dob = NULLIF(BTRIM(COALESCE(p_tenant->>'dob', '')), ''),
      gender = NULLIF(BTRIM(COALESCE(p_tenant->>'gender', '')), ''),
      phone = NULLIF(BTRIM(COALESCE(p_tenant->>'phone', '')), ''),
      move_in_date = NULLIF(BTRIM(COALESCE(p_tenant->>'move_in_date', '')), ''),
      is_representative = v_is_rep
    WHERE id = v_id
    RETURNING * INTO v_saved;
  ELSE
    INSERT INTO public.tenants (
      room_code, full_name, cccd, dob, gender, phone, move_in_date, is_representative
    ) VALUES (
      v_room,
      NULLIF(BTRIM(COALESCE(p_tenant->>'full_name', '')), ''),
      NULLIF(BTRIM(COALESCE(p_tenant->>'cccd', '')), ''),
      NULLIF(BTRIM(COALESCE(p_tenant->>'dob', '')), ''),
      NULLIF(BTRIM(COALESCE(p_tenant->>'gender', '')), ''),
      NULLIF(BTRIM(COALESCE(p_tenant->>'phone', '')), ''),
      NULLIF(BTRIM(COALESCE(p_tenant->>'move_in_date', '')), ''),
      v_is_rep
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN v_saved;
END;
$$;

-- [ADMIN] Xóa người ở trọ (tự động chuyển đại diện nếu xóa người đại diện)
CREATE OR REPLACE FUNCTION public.admin_delete_tenant(
  p_password TEXT,
  p_tenant_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room TEXT;
  v_was_rep BOOLEAN;
  v_next_id UUID;
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  SELECT room_code, is_representative INTO v_room, v_was_rep
  FROM public.tenants
  WHERE id = p_tenant_id;

  DELETE FROM public.tenants WHERE id = p_tenant_id;

  IF v_was_rep AND v_room IS NOT NULL THEN
    SELECT id INTO v_next_id
    FROM public.tenants
    WHERE room_code = v_room
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_next_id IS NOT NULL THEN
      UPDATE public.tenants SET is_representative = TRUE WHERE id = v_next_id;
    END IF;
  END IF;
END;
$$;

-- [ADMIN] Chuyển quyền người đại diện trong phòng
CREATE OR REPLACE FUNCTION public.admin_set_representative(
  p_password TEXT,
  p_room_code TEXT,
  p_tenant_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  UPDATE public.tenants
  SET is_representative = (id = p_tenant_id)
  WHERE room_code = p_room_code;
END;
$$;

-- [ADMIN] Nhập hàng loạt người ở trọ từ Excel
CREATE OR REPLACE FUNCTION public.admin_batch_upsert_tenants(
  p_password TEXT,
  p_tenants JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
  v_room TEXT;
  v_is_rep BOOLEAN;
  v_count INT;
BEGIN
  PERFORM public.internal_assert_admin(p_password);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_tenants)
  LOOP
    v_room := v_item->>'room_code';
    v_is_rep := COALESCE((v_item->>'is_representative')::BOOLEAN, FALSE);

    SELECT COUNT(*) INTO v_count FROM public.tenants WHERE room_code = v_room;
    IF v_count = 0 THEN
      v_is_rep := TRUE;
    END IF;

    IF v_is_rep THEN
      UPDATE public.tenants SET is_representative = FALSE WHERE room_code = v_room;
    END IF;

    INSERT INTO public.tenants (
      room_code, full_name, cccd, dob, gender, phone, move_in_date, is_representative
    ) VALUES (
      v_room,
      NULLIF(BTRIM(COALESCE(v_item->>'full_name', '')), ''),
      NULLIF(BTRIM(COALESCE(v_item->>'cccd', '')), ''),
      NULLIF(BTRIM(COALESCE(v_item->>'dob', '')), ''),
      NULLIF(BTRIM(COALESCE(v_item->>'gender', '')), ''),
      NULLIF(BTRIM(COALESCE(v_item->>'phone', '')), ''),
      NULLIF(BTRIM(COALESCE(v_item->>'move_in_date', '')), ''),
      v_is_rep
    );
  END LOOP;
END;
$$;

-- Cấp quyền gọi RPC cho anon/authenticated (các hàm admin_* đều kiểm tra mật khẩu bên trong)
GRANT EXECUTE ON FUNCTION public.submit_water_reading(TEXT, TEXT, NUMERIC) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verify_password(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_data(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_settings(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_commit_water_submissions(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_reading(TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_batch_upsert_readings(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_tenant(TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_tenant(TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_representative(TEXT, TEXT, UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_batch_upsert_tenants(TEXT, JSONB) TO anon, authenticated;

-- Kiểm tra nhanh ngay sau khi chạy xong (kết quả đúng: tong_phong = 119, còn lại = 0)
SELECT
  (SELECT COUNT(*) FROM public.rooms) AS tong_phong,
  (SELECT COUNT(*) FROM public.tenants) AS tong_nguoi_o,
  (SELECT COUNT(*) FROM public.water_submissions_temp) AS tong_tam,
  (SELECT COUNT(*) FROM public.monthly_readings) AS tong_chi_so;
