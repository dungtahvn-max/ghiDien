export type ZoneName = 'Dãy trước' | 'Dãy sau' | 'Ki-ốt' | 'Nhà ở';

export interface Room {
  room_code: string;
  zone: ZoneName;
  room_name: string;
  sort_order_a: number;
  sort_order_b: number;
}

export interface PublicRoomDirectoryItem extends Room {
  representative_name: string | null;
}

export interface Tenant {
  id: string;
  room_code: string;
  full_name: string | null;
  cccd: string | null;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  move_in_date: string | null;
  is_representative: boolean;
  created_at: string;
}

export interface WaterSubmissionTemp {
  id: string;
  billing_month: string;
  room_code: string;
  water_index: number;
  submitted_at: string;
}

export interface MonthlyReading {
  id?: string;
  billing_month: string;
  room_code: string;
  electric_index: number | null;
  water_index: number | null;
  note: string | null;
  updated_at?: string;
}

export interface AppSettings {
  portal_open: boolean;
  announcement: string;
  override_month: string;
}

export interface AdminDashboardBundle {
  settings: AppSettings;
  temp_submissions: WaterSubmissionTemp[];
  current_readings: MonthlyReading[];
  previous_readings: MonthlyReading[];
  tenants: Tenant[];
}

export interface PendingReadingSync {
  key: string; // `${billing_month}__${room_code}`
  billing_month: string;
  room_code: string;
  electric_index: number | null;
  water_index: number | null;
  note: string | null;
  queued_at: string;
}

export type RouteMode = 'A' | 'B';

export type AdminTab = 'approve' | 'record' | 'tenants';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}
