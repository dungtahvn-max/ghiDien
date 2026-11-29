import * as XLSX from 'xlsx';
import {
  CANONICAL_ROOMS,
  ROOM_CODE_SET,
  ROOM_MAP,
  formatRoomDisplayName,
} from './roomsData';
import type { MonthlyReading, Tenant } from '../types';

// ============================================================================
// 1. Export Monthly Electric & Water Report (Standard Order A)
// ============================================================================
export function exportMonthlyReadingsExcel(params: {
  billingMonth: string;
  currentReadings: MonthlyReading[];
  previousReadings: MonthlyReading[];
  tenants: Tenant[];
}): void {
  const { billingMonth, currentReadings, previousReadings, tenants } = params;
  const currMap = new Map(currentReadings.map((r) => [r.room_code, r]));
  const prevMap = new Map(previousReadings.map((r) => [r.room_code, r]));

  const repMap = new Map<string, string>();
  for (const t of tenants) {
    if (t.is_representative && t.full_name?.trim()) {
      repMap.set(t.room_code, t.full_name.trim());
    }
  }
  for (const t of tenants) {
    if (!repMap.has(t.room_code) && t.full_name?.trim()) {
      repMap.set(t.room_code, t.full_name.trim());
    }
  }

  const rows = CANONICAL_ROOMS.map((room) => {
    const curr = currMap.get(room.room_code);
    const prev = prevMap.get(room.room_code);
    const eOld = prev?.electric_index ?? null;
    const eNew = curr?.electric_index ?? null;
    const eDiff = eOld !== null && eNew !== null ? Number((eNew - eOld).toFixed(2)) : '';

    const wOld = prev?.water_index ?? null;
    const wNew = curr?.water_index ?? null;
    const wDiff = wOld !== null && wNew !== null ? Number((wNew - wOld).toFixed(2)) : '';

    return {
      'Mã phòng': room.room_code,
      'Khu vực/Dãy': room.zone,
      'Tên phòng': formatRoomDisplayName(room),
      'Người đại diện': repMap.get(room.room_code) ?? '',
      'Điện cũ': eOld ?? '',
      'Điện mới': eNew ?? '',
      'TT Điện': eDiff,
      'Nước cũ': wOld ?? '',
      'Nước mới': wNew ?? '',
      'TT Nước': wDiff,
      'Ghi chú': curr?.note ?? '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 28 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `DienNuoc_${billingMonth}`);
  XLSX.writeFile(wb, `Dien_Nuoc_Thang_${billingMonth}.xlsx`);
}

// ============================================================================
// 2. Previous Readings Template & Parser
// ============================================================================
export function downloadPreviousReadingsTemplate(prevMonth: string): void {
  const rows = CANONICAL_ROOMS.map((room) => ({
    'Mã phòng': room.room_code,
    'Khu vực/Dãy': room.zone,
    'Tên phòng': formatRoomDisplayName(room),
    'Chỉ số điện cũ': '',
    'Chỉ số nước cũ': '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ChiSoCu');
  XLSX.writeFile(wb, `Mau_Nhap_Chi_So_Cu_${prevMonth}.xlsx`);
}

export interface ParsedReadingImportRow {
  rowIndex: number;
  room_code: string;
  electric_index: number | null;
  water_index: number | null;
  error: string | null;
}

function parseOptionalNumericCell(val: unknown): { value: number | null; valid: boolean } {
  if (val === undefined || val === null || String(val).trim() === '') {
    return { value: null, valid: true };
  }
  const cleaned = String(val).trim().replace(/\s+/g, '').replace(',', '.');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { value: null, valid: false };
  }
  return { value: num, valid: true };
}

export async function parsePreviousReadingsExcel(file: File): Promise<ParsedReadingImportRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const ws = wb.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  const parsed: ParsedReadingImportRow[] = [];
  json.forEach((raw, idx) => {
    const codeRaw = String(
      raw['Mã phòng'] ?? raw['Ma phong'] ?? raw['room_code'] ?? ''
    )
      .trim()
      .toUpperCase();

    const elecRaw =
      raw['Chỉ số điện cũ'] ??
      raw['Điện cũ'] ??
      raw['Điện mới'] ??
      raw['electric_index'] ??
      '';
    const waterRaw =
      raw['Chỉ số nước cũ'] ??
      raw['Nước cũ'] ??
      raw['Nước mới'] ??
      raw['water_index'] ??
      '';

    // Skip completely empty rows
    if (!codeRaw && String(elecRaw).trim() === '' && String(waterRaw).trim() === '') {
      return;
    }

    const elec = parseOptionalNumericCell(elecRaw);
    const water = parseOptionalNumericCell(waterRaw);

    let error: string | null = null;
    if (!codeRaw || !ROOM_CODE_SET.has(codeRaw)) {
      error = `Mã phòng "${codeRaw || '(trống)'}" không hợp lệ`;
    } else if (!elec.valid) {
      error = `Chỉ số điện "${String(elecRaw)}" không hợp lệ`;
    } else if (!water.valid) {
      error = `Chỉ số nước "${String(waterRaw)}" không hợp lệ`;
    } else if (elec.value === null && water.value === null) {
      // Skip rows with no numbers at all without marking error
      return;
    }

    parsed.push({
      rowIndex: idx + 2,
      room_code: codeRaw,
      electric_index: elec.value,
      water_index: water.value,
      error,
    });
  });

  return parsed;
}

// ============================================================================
// 3. Tenant Excel Template, Import Parser & Export
// ============================================================================
export function downloadTenantsTemplate(): void {
  const sampleRows = [
    {
      'Mã phòng': 'A001',
      'Họ và tên': 'Nguyễn Văn A',
      'Số CCCD': '001095012345',
      'Ngày sinh': '15/05/1995',
      'Giới tính': 'Nam',
      'Số điện thoại': '0912345678',
      'Ngày vào ở': '01/01/2025',
      'Là người đại diện (X)': 'X',
    },
    {
      'Mã phòng': 'A001',
      'Họ và tên': 'Trần Thị B',
      'Số CCCD': '001197054321',
      'Ngày sinh': '20/08/1997',
      'Giới tính': 'Nữ',
      'Số điện thoại': '0987654321',
      'Ngày vào ở': '01/01/2025',
      'Là người đại diện (X)': '',
    },
    {
      'Mã phòng': 'B001',
      'Họ và tên': 'Lê Văn C',
      'Số CCCD': '',
      'Ngày sinh': '',
      'Giới tính': 'Nam',
      'Số điện thoại': '0909111222',
      'Ngày vào ở': '',
      'Là người đại diện (X)': 'X',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 24 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 22 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'NguoiOTro');
  XLSX.writeFile(wb, 'Mau_Danh_Sach_Nguoi_O_Tro.xlsx');
}

export interface ParsedTenantImportRow {
  rowIndex: number;
  room_code: string;
  full_name: string | null;
  cccd: string | null;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  move_in_date: string | null;
  is_representative: boolean;
  error: string | null;
}

function cleanTextCell(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  return s === '' ? null : s;
}

export async function parseTenantsExcel(file: File): Promise<ParsedTenantImportRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const ws = wb.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: '',
    raw: false,
  });

  const parsed: ParsedTenantImportRow[] = [];
  json.forEach((raw, idx) => {
    const codeRaw = String(
      raw['Mã phòng'] ?? raw['Ma phong'] ?? raw['room_code'] ?? ''
    )
      .trim()
      .toUpperCase();
    const fullName = cleanTextCell(raw['Họ và tên'] ?? raw['Ho va ten'] ?? raw['full_name']);
    const cccd = cleanTextCell(raw['Số CCCD'] ?? raw['CCCD'] ?? raw['cccd']);
    const dob = cleanTextCell(raw['Ngày sinh'] ?? raw['Ngay sinh'] ?? raw['dob']);
    const gender = cleanTextCell(raw['Giới tính'] ?? raw['Gioi tinh'] ?? raw['gender']);
    const phone = cleanTextCell(raw['Số điện thoại'] ?? raw['SĐT'] ?? raw['phone']);
    const moveIn = cleanTextCell(raw['Ngày vào ở'] ?? raw['Ngay vao o'] ?? raw['move_in_date']);
    const repRaw = String(
      raw['Là người đại diện (X)'] ??
        raw['Người đại diện'] ??
        raw['is_representative'] ??
        ''
    )
      .trim()
      .toUpperCase();

    // Skip totally blank rows
    if (!codeRaw && !fullName && !cccd && !phone) {
      return;
    }

    let error: string | null = null;
    if (!codeRaw || !ROOM_CODE_SET.has(codeRaw)) {
      error = `Mã phòng "${codeRaw || '(trống)'}" không tồn tại trong 119 phòng`;
    }

    parsed.push({
      rowIndex: idx + 2,
      room_code: codeRaw,
      full_name: fullName,
      cccd,
      dob,
      gender,
      phone,
      move_in_date: moveIn,
      is_representative: repRaw === 'X' || repRaw === 'TRUE' || repRaw === '1' || repRaw === 'CÓ',
      error,
    });
  });

  return parsed;
}

export function exportTenantsExcel(tenants: Tenant[]): void {
  const sorted = [...tenants].sort((a, b) => {
    const ra = ROOM_MAP.get(a.room_code)?.sort_order_a ?? 999;
    const rb = ROOM_MAP.get(b.room_code)?.sort_order_a ?? 999;
    if (ra !== rb) return ra - rb;
    if (a.is_representative !== b.is_representative) return a.is_representative ? -1 : 1;
    return a.created_at.localeCompare(b.created_at);
  });

  const rows = sorted.map((t) => {
    const room = ROOM_MAP.get(t.room_code);
    return {
      'Mã phòng': t.room_code,
      'Khu vực/Dãy': room?.zone ?? '',
      'Tên phòng': room ? formatRoomDisplayName(room) : t.room_code,
      'Họ và tên': t.full_name ?? '',
      'Số CCCD': t.cccd ?? '',
      'Ngày sinh': t.dob ?? '',
      'Giới tính': t.gender ?? '',
      'Số điện thoại': t.phone ?? '',
      'Ngày vào ở': t.move_in_date ?? '',
      'Là người đại diện (X)': t.is_representative ? 'X' : '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 14 },
    { wch: 22 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DanhSachNguoiOTro');
  XLSX.writeFile(wb, `Danh_Sach_Nguoi_O_Tro_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
