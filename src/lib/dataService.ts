import {
  CANONICAL_ROOMS,
  getPreviousBillingMonth,
} from './roomsData';
import { isSupabaseConfigured, supabase } from './supabase';
import type {
  AdminDashboardBundle,
  AppSettings,
  MonthlyReading,
  PendingReadingSync,
  PublicRoomDirectoryItem,
  Tenant,
  WaterSubmissionTemp,
} from '../types';

const LOCAL_DB_KEY = 'nhatro_local_db_v1';
const OFFLINE_QUEUE_KEY = 'nhatro_offline_sync_queue_v1';

interface LocalDatabase {
  settings: AppSettings & { admin_password: string };
  tenants: Tenant[];
  water_submissions_temp: WaterSubmissionTemp[];
  monthly_readings: MonthlyReading[];
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function createInitialLocalDb(): LocalDatabase {
  return {
    settings: {
      portal_open: true,
      announcement: '',
      override_month: '',
      admin_password: '1235',
    },
    tenants: [],
    water_submissions_temp: [],
    monthly_readings: [],
  };
}

function readLocalDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) {
      const initial = createInitialLocalDb();
      localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const defaults = createInitialLocalDb();
    return {
      settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
      tenants: Array.isArray(parsed.tenants) ? parsed.tenants : [],
      water_submissions_temp: Array.isArray(parsed.water_submissions_temp)
        ? parsed.water_submissions_temp
        : [],
      monthly_readings: Array.isArray(parsed.monthly_readings)
        ? parsed.monthly_readings
        : [],
    };
  } catch {
    return createInitialLocalDb();
  }
}

function writeLocalDb(db: LocalDatabase): void {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
}

// ============================================================================
// Offline Reading Sync Queue (localStorage)
// ============================================================================
export function getPendingReadingQueue(): PendingReadingSync[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingReadingQueue(queue: PendingReadingSync[]): void {
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
}

export function enqueuePendingReading(item: Omit<PendingReadingSync, 'key' | 'queued_at'>): PendingReadingSync[] {
  const queue = getPendingReadingQueue();
  const key = `${item.billing_month}__${item.room_code}`;
  const entry: PendingReadingSync = {
    ...item,
    key,
    queued_at: new Date().toISOString(),
  };
  const next = [...queue.filter((q) => q.key !== key), entry];
  savePendingReadingQueue(next);
  return next;
}

export async function flushPendingReadingQueue(
  adminPassword: string
): Promise<{ syncedCount: number; remaining: PendingReadingSync[] }> {
  const queue = getPendingReadingQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, remaining: [] };
  }

  // Group by billing_month for efficient batch upsert
  const byMonth = new Map<string, PendingReadingSync[]>();
  for (const item of queue) {
    const arr = byMonth.get(item.billing_month) ?? [];
    arr.push(item);
    byMonth.set(item.billing_month, arr);
  }

  let syncedCount = 0;
  const failed: PendingReadingSync[] = [];

  for (const [month, items] of byMonth.entries()) {
    try {
      await batchUpsertReadings(
        adminPassword,
        month,
        items.map((it) => ({
          room_code: it.room_code,
          electric_index: it.electric_index,
          water_index: it.water_index,
          note: it.note,
        }))
      );
      syncedCount += items.length;
    } catch {
      failed.push(...items);
    }
  }

  savePendingReadingQueue(failed);
  return { syncedCount, remaining: failed };
}

// ============================================================================
// Public Portal Operations (Safe - Never Exposes CCCD / Phone / Admin Password)
// ============================================================================
export async function fetchPublicPortalData(): Promise<{
  settings: AppSettings;
  rooms: PublicRoomDirectoryItem[];
}> {
  if (isSupabaseConfigured && supabase) {
    const [configRes, dirRes] = await Promise.all([
      supabase.from('public_app_config').select('key, value'),
      supabase
        .from('public_room_directory')
        .select('room_code, zone, room_name, sort_order_a, sort_order_b, representative_name')
        .order('sort_order_a', { ascending: true }),
    ]);

    if (configRes.error) {
      throw new Error(`Không thể tải cấu hình cổng: ${configRes.error.message}`);
    }
    if (dirRes.error) {
      throw new Error(`Không thể tải danh sách phòng: ${dirRes.error.message}`);
    }

    const configMap = new Map<string, string>(
      (configRes.data ?? []).map((row: { key: string; value: string }) => [row.key, row.value ?? ''])
    );

    const settings: AppSettings = {
      portal_open: (configMap.get('portal_open') ?? 'true') !== 'false',
      announcement: configMap.get('announcement') ?? '',
      override_month: configMap.get('override_month') ?? '',
    };

    const rooms: PublicRoomDirectoryItem[] =
      dirRes.data && dirRes.data.length > 0
        ? (dirRes.data as PublicRoomDirectoryItem[])
        : CANONICAL_ROOMS.map((r) => ({ ...r, representative_name: null }));

    return { settings, rooms };
  }

  // Local browser preview mode
  const db = readLocalDb();
  const repMap = new Map<string, string>();
  for (const t of db.tenants) {
    if (t.is_representative && t.full_name?.trim()) {
      repMap.set(t.room_code, t.full_name.trim());
    }
  }
  for (const t of db.tenants) {
    if (!repMap.has(t.room_code) && t.full_name?.trim()) {
      repMap.set(t.room_code, t.full_name.trim());
    }
  }

  return {
    settings: {
      portal_open: db.settings.portal_open,
      announcement: db.settings.announcement,
      override_month: db.settings.override_month,
    },
    rooms: CANONICAL_ROOMS.map((r) => ({
      ...r,
      representative_name: repMap.get(r.room_code) ?? null,
    })),
  };
}

export async function submitPublicWaterReading(
  billingMonth: string,
  roomCode: string,
  waterIndex: number
): Promise<WaterSubmissionTemp> {
  if (waterIndex < 0 || !Number.isFinite(waterIndex)) {
    throw new Error('Chỉ số nước phải là số không âm hợp lệ.');
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('submit_water_reading', {
      p_billing_month: billingMonth,
      p_room_code: roomCode,
      p_water_index: waterIndex,
    });
    if (error) {
      throw new Error(error.message || 'Không thể gửi chỉ số nước.');
    }
    return data as WaterSubmissionTemp;
  }

  const db = readLocalDb();
  if (!db.settings.portal_open) {
    throw new Error('Cổng gửi chỉ số nước hiện đang tạm khóa.');
  }
  const record: WaterSubmissionTemp = {
    id: generateUuid(),
    billing_month: billingMonth,
    room_code: roomCode,
    water_index: waterIndex,
    submitted_at: new Date().toISOString(),
  };
  db.water_submissions_temp.push(record);
  writeLocalDb(db);
  return record;
}

// ============================================================================
// Admin Authentication & Operations (Protected via Postgres SECURITY DEFINER RPC)
// ============================================================================
export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_verify_password', {
      p_password: password,
    });
    if (error) {
      throw new Error(`Lỗi xác thực quản trị: ${error.message}`);
    }
    return Boolean(data);
  }

  const db = readLocalDb();
  return password === db.settings.admin_password;
}

export async function fetchAdminDashboardBundle(
  adminPassword: string,
  billingMonth: string
): Promise<AdminDashboardBundle> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_get_dashboard_data', {
      p_password: adminPassword,
      p_billing_month: billingMonth,
    });
    if (error) {
      throw new Error(error.message || 'Không thể tải dữ liệu quản trị.');
    }
    const raw = data as {
      settings: Record<string, string>;
      temp_submissions: WaterSubmissionTemp[];
      current_readings: MonthlyReading[];
      previous_readings: MonthlyReading[];
      tenants: Tenant[];
    };
    return {
      settings: {
        portal_open: (raw.settings?.portal_open ?? 'true') !== 'false',
        announcement: raw.settings?.announcement ?? '',
        override_month: raw.settings?.override_month ?? '',
      },
      temp_submissions: (raw.temp_submissions ?? []).map((item) => ({
        ...item,
        water_index: Number(item.water_index),
      })),
      current_readings: (raw.current_readings ?? []).map((r) => ({
        ...r,
        electric_index: r.electric_index !== null ? Number(r.electric_index) : null,
        water_index: r.water_index !== null ? Number(r.water_index) : null,
      })),
      previous_readings: (raw.previous_readings ?? []).map((r) => ({
        ...r,
        electric_index: r.electric_index !== null ? Number(r.electric_index) : null,
        water_index: r.water_index !== null ? Number(r.water_index) : null,
      })),
      tenants: raw.tenants ?? [],
    };
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }
  const prevMonth = getPreviousBillingMonth(billingMonth);
  return {
    settings: {
      portal_open: db.settings.portal_open,
      announcement: db.settings.announcement,
      override_month: db.settings.override_month,
    },
    temp_submissions: db.water_submissions_temp
      .filter((s) => s.billing_month === billingMonth)
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at)),
    current_readings: db.monthly_readings.filter((r) => r.billing_month === billingMonth),
    previous_readings: db.monthly_readings.filter((r) => r.billing_month === prevMonth),
    tenants: [...db.tenants].sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

export async function updateAdminSettings(
  adminPassword: string,
  payload: {
    portal_open: boolean;
    announcement: string;
    override_month: string;
    new_password?: string;
  }
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('admin_update_settings', {
      p_password: adminPassword,
      p_portal_open: payload.portal_open ? 'true' : 'false',
      p_announcement: payload.announcement,
      p_override_month: payload.override_month,
      p_new_password: payload.new_password?.trim() || null,
    });
    if (error) {
      throw new Error(error.message || 'Không thể lưu cài đặt.');
    }
    return;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }
  db.settings.portal_open = payload.portal_open;
  db.settings.announcement = payload.announcement;
  db.settings.override_month = payload.override_month;
  if (payload.new_password?.trim()) {
    db.settings.admin_password = payload.new_password.trim();
  }
  writeLocalDb(db);
}

export async function commitWaterSubmissions(
  adminPassword: string,
  billingMonth: string,
  items: Array<{ room_code: string; water_index: number }>
): Promise<void> {
  if (items.length === 0) return;

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('admin_commit_water_submissions', {
      p_password: adminPassword,
      p_billing_month: billingMonth,
      p_items: items,
    });
    if (error) {
      throw new Error(error.message || 'Không thể đổ dữ liệu chỉ số nước.');
    }
    return;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }

  const now = new Date().toISOString();
  const committedRoomSet = new Set<string>();

  for (const item of items) {
    committedRoomSet.add(item.room_code);
    const existing = db.monthly_readings.find(
      (r) => r.billing_month === billingMonth && r.room_code === item.room_code
    );
    if (existing) {
      existing.water_index = item.water_index;
      existing.updated_at = now;
    } else {
      db.monthly_readings.push({
        id: generateUuid(),
        billing_month: billingMonth,
        room_code: item.room_code,
        electric_index: null,
        water_index: item.water_index,
        note: null,
        updated_at: now,
      });
    }
  }

  // Delete all temp submissions for committed rooms in this month
  db.water_submissions_temp = db.water_submissions_temp.filter(
    (s) => !(s.billing_month === billingMonth && committedRoomSet.has(s.room_code))
  );
  writeLocalDb(db);
}

export async function upsertSingleReading(
  adminPassword: string,
  payload: {
    billing_month: string;
    room_code: string;
    electric_index: number | null;
    water_index: number | null;
    note: string | null;
  }
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('admin_upsert_reading', {
      p_password: adminPassword,
      p_billing_month: payload.billing_month,
      p_room_code: payload.room_code,
      p_electric_index: payload.electric_index,
      p_water_index: payload.water_index,
      p_note: payload.note,
    });
    if (error) {
      throw new Error(error.message || 'Không thể lưu chỉ số phòng.');
    }
    return;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }
  const now = new Date().toISOString();
  const existing = db.monthly_readings.find(
    (r) => r.billing_month === payload.billing_month && r.room_code === payload.room_code
  );
  if (existing) {
    existing.electric_index = payload.electric_index;
    existing.water_index = payload.water_index;
    existing.note = payload.note;
    existing.updated_at = now;
  } else {
    db.monthly_readings.push({
      id: generateUuid(),
      billing_month: payload.billing_month,
      room_code: payload.room_code,
      electric_index: payload.electric_index,
      water_index: payload.water_index,
      note: payload.note,
      updated_at: now,
    });
  }
  writeLocalDb(db);
}

export async function batchUpsertReadings(
  adminPassword: string,
  billingMonth: string,
  items: Array<{
    room_code: string;
    electric_index: number | null;
    water_index: number | null;
    note?: string | null;
  }>
): Promise<void> {
  if (items.length === 0) return;

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('admin_batch_upsert_readings', {
      p_password: adminPassword,
      p_billing_month: billingMonth,
      p_items: items,
    });
    if (error) {
      throw new Error(error.message || 'Không thể nạp hàng loạt chỉ số.');
    }
    return;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }
  const now = new Date().toISOString();
  for (const item of items) {
    const existing = db.monthly_readings.find(
      (r) => r.billing_month === billingMonth && r.room_code === item.room_code
    );
    if (existing) {
      if (item.electric_index !== undefined) existing.electric_index = item.electric_index;
      if (item.water_index !== undefined) existing.water_index = item.water_index;
      if (item.note !== undefined) existing.note = item.note;
      existing.updated_at = now;
    } else {
      db.monthly_readings.push({
        id: generateUuid(),
        billing_month: billingMonth,
        room_code: item.room_code,
        electric_index: item.electric_index ?? null,
        water_index: item.water_index ?? null,
        note: item.note ?? null,
        updated_at: now,
      });
    }
  }
  writeLocalDb(db);
}

export async function saveTenantRecord(
  adminPassword: string,
  tenant: {
    id?: string;
    room_code: string;
    full_name: string | null;
    cccd: string | null;
    dob: string | null;
    gender: string | null;
    phone: string | null;
    move_in_date: string | null;
    is_representative: boolean;
  }
): Promise<Tenant> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_save_tenant', {
      p_password: adminPassword,
      p_tenant: tenant,
    });
    if (error) {
      throw new Error(error.message || 'Không thể lưu thông tin người ở trọ.');
    }
    return data as Tenant;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }

  const roomTenants = db.tenants.filter((t) => t.room_code === tenant.room_code);
  const shouldBeRep =
    tenant.is_representative ||
    (roomTenants.length === 0) ||
    (roomTenants.length === 1 && roomTenants[0].id === tenant.id);

  if (shouldBeRep) {
    for (const t of db.tenants) {
      if (t.room_code === tenant.room_code) {
        t.is_representative = false;
      }
    }
  }

  if (tenant.id) {
    const idx = db.tenants.findIndex((t) => t.id === tenant.id);
    if (idx !== -1) {
      const updated: Tenant = {
        ...db.tenants[idx],
        room_code: tenant.room_code,
        full_name: tenant.full_name,
        cccd: tenant.cccd,
        dob: tenant.dob,
        gender: tenant.gender,
        phone: tenant.phone,
        move_in_date: tenant.move_in_date,
        is_representative: shouldBeRep,
      };
      db.tenants[idx] = updated;
      writeLocalDb(db);
      return updated;
    }
  }

  const created: Tenant = {
    id: generateUuid(),
    room_code: tenant.room_code,
    full_name: tenant.full_name,
    cccd: tenant.cccd,
    dob: tenant.dob,
    gender: tenant.gender,
    phone: tenant.phone,
    move_in_date: tenant.move_in_date,
    is_representative: shouldBeRep,
    created_at: new Date().toISOString(),
  };
  db.tenants.push(created);
  writeLocalDb(db);
  return created;
}

export async function deleteTenantRecord(
  adminPassword: string,
  tenantId: string
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('admin_delete_tenant', {
      p_password: adminPassword,
      p_tenant_id: tenantId,
    });
    if (error) {
      throw new Error(error.message || 'Không thể xóa người ở trọ.');
    }
    return;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }

  const target = db.tenants.find((t) => t.id === tenantId);
  db.tenants = db.tenants.filter((t) => t.id !== tenantId);

  if (target?.is_representative) {
    const remainingInRoom = db.tenants.find((t) => t.room_code === target.room_code);
    if (remainingInRoom) {
      remainingInRoom.is_representative = true;
    }
  }
  writeLocalDb(db);
}

export async function setRoomRepresentative(
  adminPassword: string,
  roomCode: string,
  tenantId: string
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('admin_set_representative', {
      p_password: adminPassword,
      p_room_code: roomCode,
      p_tenant_id: tenantId,
    });
    if (error) {
      throw new Error(error.message || 'Không thể đổi người đại diện.');
    }
    return;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }
  for (const t of db.tenants) {
    if (t.room_code === roomCode) {
      t.is_representative = t.id === tenantId;
    }
  }
  writeLocalDb(db);
}

export async function batchInsertTenants(
  adminPassword: string,
  rows: Array<{
    room_code: string;
    full_name: string | null;
    cccd: string | null;
    dob: string | null;
    gender: string | null;
    phone: string | null;
    move_in_date: string | null;
    is_representative: boolean;
  }>
): Promise<void> {
  if (rows.length === 0) return;

  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.rpc('admin_batch_upsert_tenants', {
      p_password: adminPassword,
      p_tenants: rows,
    });
    if (error) {
      throw new Error(error.message || 'Không thể nhập danh sách người ở trọ.');
    }
    return;
  }

  const db = readLocalDb();
  if (adminPassword !== db.settings.admin_password) {
    throw new Error('Mật khẩu quản trị không chính xác.');
  }

  const now = new Date().toISOString();
  for (const row of rows) {
    const existingInRoom = db.tenants.filter((t) => t.room_code === row.room_code);
    const shouldBeRep = row.is_representative || existingInRoom.length === 0;
    if (shouldBeRep) {
      for (const t of db.tenants) {
        if (t.room_code === row.room_code) t.is_representative = false;
      }
    }
    db.tenants.push({
      id: generateUuid(),
      room_code: row.room_code,
      full_name: row.full_name,
      cccd: row.cccd,
      dob: row.dob,
      gender: row.gender,
      phone: row.phone,
      move_in_date: row.move_in_date,
      is_representative: shouldBeRep,
      created_at: now,
    });
  }
  writeLocalDb(db);
}
