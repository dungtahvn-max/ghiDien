import type { Room, ZoneName } from '../types';

export interface ZoneOption {
  value: ZoneName;
  label: string;
  shortLabel: string;
  countLabel: string;
}

export const ZONE_OPTIONS: ZoneOption[] = [
  {
    value: 'Dãy trước',
    label: 'Dãy trước',
    shortLabel: 'Dãy trước',
    countLabel: '80 phòng',
  },
  {
    value: 'Dãy sau',
    label: 'Dãy sau (dãy cửa kéo / đối diện cửa kéo)',
    shortLabel: 'Dãy sau',
    countLabel: '34 phòng',
  },
  {
    value: 'Ki-ốt',
    label: 'Ki-ốt',
    shortLabel: 'Ki-ốt',
    countLabel: '4 ki-ốt',
  },
  {
    value: 'Nhà ở',
    label: 'Nhà ở',
    shortLabel: 'Nhà ở',
    countLabel: 'Nhà ở Xửu',
  },
];

// Exact 119-room walking route for Mode B
export const ROUTE_B_ORDER: string[] = [
  'K001', 'K002', 'A006', 'A005', 'A004', 'A003', 'A002', 'A001',
  'A007', 'A013', 'A014', 'A008', 'A009', 'A015', 'A016', 'A010',
  'A011', 'A017', 'A018', 'A012', 'A028', 'A029', 'A030', 'A031',
  'A032', 'A033', 'A034', 'A035', 'A036', 'A037', 'A038', 'A039',
  'A040', 'A041', 'A042', 'A043', 'A044', 'A045', 'A046', 'A047',
  'A048', 'A049', 'A050', 'A051', 'A052', 'A053', 'A054', 'A055',
  'A056', 'A057', 'A058', 'A059', 'A060', 'A061', 'A062', 'A063',
  'A064', 'A065', 'A066', 'A067', 'A068', 'A069', 'A070', 'A071',
  'A072', 'A073', 'A074', 'A075', 'A076', 'A077', 'A078', 'A079',
  'A080', 'B016', 'B029', 'B015', 'B028', 'B014', 'B027', 'B013',
  'B026', 'B012', 'B025', 'B011', 'B030', 'B031', 'B032', 'B033',
  'B034', 'B010', 'B024', 'B009', 'B023', 'B008', 'B022', 'B007',
  'B021', 'B006', 'B020', 'B005', 'B019', 'B004', 'B018', 'B003',
  'B017', 'B002', 'B001', 'K004', 'A027', 'A022', 'A026', 'A021',
  'A025', 'A020', 'A024', 'A019', 'K003', 'A023', 'N001',
];

const routeBIndexMap = new Map<string, number>(
  ROUTE_B_ORDER.map((code, idx) => [code, idx + 1])
);

function buildCanonicalRooms(): Room[] {
  const list: Room[] = [];
  let sortA = 1;

  for (let i = 1; i <= 80; i++) {
    const code = `A${String(i).padStart(3, '0')}`;
    list.push({
      room_code: code,
      zone: 'Dãy trước',
      room_name: `Phòng ${i}`,
      sort_order_a: sortA++,
      sort_order_b: routeBIndexMap.get(code) ?? sortA,
    });
  }

  for (let i = 1; i <= 34; i++) {
    const code = `B${String(i).padStart(3, '0')}`;
    list.push({
      room_code: code,
      zone: 'Dãy sau',
      room_name: `Phòng ${i}`,
      sort_order_a: sortA++,
      sort_order_b: routeBIndexMap.get(code) ?? sortA,
    });
  }

  for (let i = 1; i <= 4; i++) {
    const code = `K${String(i).padStart(3, '0')}`;
    list.push({
      room_code: code,
      zone: 'Ki-ốt',
      room_name: `Ki-ốt ${i}`,
      sort_order_a: sortA++,
      sort_order_b: routeBIndexMap.get(code) ?? sortA,
    });
  }

  list.push({
    room_code: 'N001',
    zone: 'Nhà ở',
    room_name: 'Nhà ở Xửu',
    sort_order_a: sortA++,
    sort_order_b: routeBIndexMap.get('N001') ?? sortA,
  });

  return list;
}

export const CANONICAL_ROOMS: Room[] = buildCanonicalRooms();
export const ROOM_CODE_SET = new Set<string>(CANONICAL_ROOMS.map((r) => r.room_code));
export const ROOM_MAP = new Map<string, Room>(CANONICAL_ROOMS.map((r) => [r.room_code, r]));

export function formatRoomDisplayName(room: Pick<Room, 'room_code' | 'room_name'>): string {
  if (room.room_code.startsWith('A') || room.room_code.startsWith('B')) {
    const num = parseInt(room.room_code.slice(1), 10);
    if (!Number.isNaN(num)) {
      return `Phòng ${String(num).padStart(2, '0')}`;
    }
  }
  return room.room_name;
}

export function formatRoomDropdownLabel(
  room: Pick<Room, 'room_code' | 'room_name'>,
  representativeName: string | null | undefined
): string {
  const base = formatRoomDisplayName(room);
  const cleanRep = representativeName?.trim();
  return cleanRep ? `${base} - ${cleanRep}` : base;
}

/**
 * Automatic Billing Month Rule (YYYY-MM):
 * - Day 28..31 -> current year-month
 * - Day 1..10  -> previous month (Jan -> Dec of previous year)
 * - Day 11..27 -> admin override_month if configured, else current year-month
 */
export function getEffectiveBillingMonth(overrideMonth?: string | null, referenceDate = new Date()): string {
  const trimmedOverride = overrideMonth?.trim() ?? '';
  const isValidOverride = /^\d{4}-\d{2}$/.test(trimmedOverride);

  const day = referenceDate.getDate();
  const month = referenceDate.getMonth() + 1;
  const year = referenceDate.getFullYear();

  if (day >= 28) {
    return `${year}-${String(month).padStart(2, '0')}`;
  }
  if (day >= 1 && day <= 10) {
    if (month === 1) {
      return `${year - 1}-12`;
    }
    return `${year}-${String(month - 1).padStart(2, '0')}`;
  }
  // Day 11..27
  if (isValidOverride) {
    return trimmedOverride;
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getPreviousBillingMonth(billingMonth: string): string {
  const [yearStr, monthStr] = billingMonth.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (Number.isNaN(year) || Number.isNaN(month)) {
    return billingMonth;
  }
  if (month === 1) {
    return `${year - 1}-12`;
  }
  return `${year}-${String(month - 1).padStart(2, '0')}`;
}

export function getNextBillingMonth(billingMonth: string): string {
  const [yearStr, monthStr] = billingMonth.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (Number.isNaN(year) || Number.isNaN(month)) {
    return billingMonth;
  }
  if (month === 12) {
    return `${year + 1}-01`;
  }
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

export function getMonthNumber(billingMonth: string): number {
  const parts = billingMonth.split('-');
  const m = parseInt(parts[1] ?? '', 10);
  return Number.isNaN(m) ? new Date().getMonth() + 1 : m;
}

export function formatBillingMonthShort(billingMonth: string): string {
  const parts = billingMonth.split('-');
  const m = parseInt(parts[1] ?? '', 10);
  if (Number.isNaN(m)) return billingMonth;
  return `tháng ${m}`;
}

export function formatBillingMonthFull(billingMonth: string): string {
  const [y, m] = billingMonth.split('-');
  const monthNum = parseInt(m ?? '', 10);
  if (Number.isNaN(monthNum)) return billingMonth;
  return `Tháng ${monthNum}/${y}`;
}

export function formatDateTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

export function formatDateTimeFull(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${min}:${ss} ngày ${dd}/${mm}/${yyyy}`;
}

export function parseNonNegativeNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function formatIndexValue(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(2)));
}
