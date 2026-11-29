import {
  ChevronRight,
  Crown,
  Download,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useDebounce } from '../hooks/useDebounce';
import {
  downloadTenantsTemplate,
  exportTenantsExcel,
  parseTenantsExcel,
  type ParsedTenantImportRow,
} from '../lib/excelUtils';
import {
  CANONICAL_ROOMS,
  ZONE_OPTIONS,
  formatRoomDisplayName,
} from '../lib/roomsData';
import type { Room, Tenant, ZoneName } from '../types';
import { ConfirmModal } from './ConfirmModal';

type ZoneFilter = 'all' | ZoneName;

interface AdminTabTenantsProps {
  tenants: Tenant[];
  onSaveTenant: (tenant: {
    id?: string;
    room_code: string;
    full_name: string | null;
    cccd: string | null;
    dob: string | null;
    gender: string | null;
    phone: string | null;
    move_in_date: string | null;
    is_representative: boolean;
  }) => Promise<void>;
  onDeleteTenant: (tenantId: string) => Promise<void>;
  onSetRepresentative: (roomCode: string, tenantId: string) => Promise<void>;
  onBatchInsertTenants: (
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
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

interface TenantFormState {
  id?: string;
  full_name: string;
  cccd: string;
  dob: string;
  gender: string;
  phone: string;
  move_in_date: string;
  is_representative: boolean;
}

const EMPTY_FORM: TenantFormState = {
  full_name: '',
  cccd: '',
  dob: '',
  gender: '',
  phone: '',
  move_in_date: '',
  is_representative: false,
};

export function AdminTabTenants({
  tenants,
  onSaveTenant,
  onDeleteTenant,
  onSetRepresentative,
  onBatchInsertTenants,
  onNotify,
}: AdminTabTenantsProps) {
  const [zoneFilter, setZoneFilter] = useState<ZoneFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 200);

  // Room detail modal state
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [editingForm, setEditingForm] = useState<TenantFormState | null>(null);
  const [savingTenant, setSavingTenant] = useState(false);
  const [deletingTarget, setDeletingTarget] = useState<Tenant | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [switchingRepId, setSwitchingRepId] = useState<string | null>(null);

  // Excel import modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedTenantImportRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);

  const tenantsByRoom = useMemo(() => {
    const map = new Map<string, Tenant[]>();
    for (const t of tenants) {
      const list = map.get(t.room_code) ?? [];
      list.push(t);
      map.set(t.room_code, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.is_representative !== b.is_representative) return a.is_representative ? -1 : 1;
        return a.created_at.localeCompare(b.created_at);
      });
    }
    return map;
  }, [tenants]);

  const occupiedRoomCount = useMemo(() => {
    let count = 0;
    for (const room of CANONICAL_ROOMS) {
      if ((tenantsByRoom.get(room.room_code)?.length ?? 0) > 0) count++;
    }
    return count;
  }, [tenantsByRoom]);

  const filteredRooms = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return CANONICAL_ROOMS.filter((room) => {
      if (zoneFilter !== 'all' && room.zone !== zoneFilter) return false;
      if (!q) return true;
      const roomTenants = tenantsByRoom.get(room.room_code) ?? [];
      const displayName = formatRoomDisplayName(room).toLowerCase();
      if (
        room.room_code.toLowerCase().includes(q) ||
        displayName.includes(q) ||
        room.room_name.toLowerCase().includes(q)
      ) {
        return true;
      }
      return roomTenants.some(
        (t) =>
          (t.full_name?.toLowerCase().includes(q) ?? false) ||
          (t.phone?.toLowerCase().includes(q) ?? false) ||
          (t.cccd?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [zoneFilter, debouncedSearch, tenantsByRoom]);

  const selectedRoomTenants = useMemo(() => {
    if (!selectedRoom) return [];
    return tenantsByRoom.get(selectedRoom.room_code) ?? [];
  }, [selectedRoom, tenantsByRoom]);

  const openAddForm = () => {
    setEditingForm({
      ...EMPTY_FORM,
      is_representative: selectedRoomTenants.length === 0,
    });
  };

  const openEditForm = (t: Tenant) => {
    setEditingForm({
      id: t.id,
      full_name: t.full_name ?? '',
      cccd: t.cccd ?? '',
      dob: t.dob ?? '',
      gender: t.gender ?? '',
      phone: t.phone ?? '',
      move_in_date: t.move_in_date ?? '',
      is_representative: t.is_representative,
    });
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRoom || !editingForm) return;
    setSavingTenant(true);
    try {
      await onSaveTenant({
        id: editingForm.id,
        room_code: selectedRoom.room_code,
        full_name: editingForm.full_name.trim() || null,
        cccd: editingForm.cccd.trim() || null,
        dob: editingForm.dob.trim() || null,
        gender: editingForm.gender.trim() || null,
        phone: editingForm.phone.trim() || null,
        move_in_date: editingForm.move_in_date.trim() || null,
        is_representative: editingForm.is_representative,
      });
      setEditingForm(null);
      onNotify('success', editingForm.id ? 'Đã cập nhật thông tin người ở.' : 'Đã thêm người ở mới.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi lưu thông tin người ở.');
    } finally {
      setSavingTenant(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    try {
      await onDeleteTenant(deletingTarget.id);
      if (editingForm?.id === deletingTarget.id) {
        setEditingForm(null);
      }
      setDeletingTarget(null);
      onNotify('success', 'Đã xóa thông tin người ở trọ.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi xóa.');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleMakeRep = async (roomCode: string, tenantId: string) => {
    setSwitchingRepId(tenantId);
    try {
      await onSetRepresentative(roomCode, tenantId);
      onNotify('success', 'Đã cập nhật người đại diện cho phòng.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi đổi người đại diện.');
    } finally {
      setSwitchingRepId(null);
    }
  };

  // Excel import handlers
  const handleExcelFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseTenantsExcel(file);
      setImportRows(rows);
      if (rows.length === 0) {
        onNotify('warning', 'File Excel không có dòng dữ liệu nào.');
      }
    } catch {
      onNotify('error', 'Không thể đọc file Excel. Vui lòng kiểm tra định dạng .xlsx/.xls.');
    } finally {
      e.target.value = '';
    }
  };

  const validImportRows = useMemo(
    () => importRows.filter((r) => !r.error),
    [importRows]
  );
  const errorImportCount = importRows.length - validImportRows.length;

  const handleConfirmImportTenants = async () => {
    if (validImportRows.length === 0) return;
    setImporting(true);
    setImportProgress(15);
    try {
      const chunkSize = 40;
      for (let i = 0; i < validImportRows.length; i += chunkSize) {
        const chunk = validImportRows.slice(i, i + chunkSize).map((r) => ({
          room_code: r.room_code,
          full_name: r.full_name,
          cccd: r.cccd,
          dob: r.dob,
          gender: r.gender,
          phone: r.phone,
          move_in_date: r.move_in_date,
          is_representative: r.is_representative,
        }));
        await onBatchInsertTenants(chunk);
        setImportProgress(
          Math.min(100, Math.round(((i + chunk.length) / validImportRows.length) * 100))
        );
      }
      onNotify('success', `Đã nhập thành công ${validImportRows.length} người ở trọ.`);
      setImportOpen(false);
      setImportRows([]);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi nhập danh sách Excel.');
    } finally {
      setImporting(false);
      setImportProgress(0);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Summary & Excel Actions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-6 tabular-nums">
          <div>
            <p className="text-xs font-medium text-slate-500">Phòng có người ở</p>
            <p className="font-mono text-2xl font-bold text-slate-950">
              {occupiedRoomCount}
              <span className="text-sm font-medium text-slate-400"> / 119</span>
            </p>
          </div>
          <div className="h-9 w-px bg-slate-200" aria-hidden="true" />
          <div>
            <p className="text-xs font-medium text-slate-500">Tổng nhân khẩu</p>
            <p className="font-mono text-2xl font-bold text-slate-950">{tenants.length}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadTenantsTemplate()}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>Tải file mẫu</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setImportRows([]);
              setImportOpen(true);
            }}
            className="min-h-[42px] px-3.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Nhập Excel</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportTenantsExcel(tenants);
              onNotify('success', 'Đã xuất file Excel danh sách người ở trọ.');
            }}
            className="min-h-[42px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>Xuất Excel</span>
          </button>
        </div>
      </div>

      {/* Zone Filters + Search */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
          <button
            type="button"
            onClick={() => setZoneFilter('all')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
              zoneFilter === 'all'
                ? 'bg-white text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Tất cả (119)
          </button>
          {ZONE_OPTIONS.map((z) => (
            <button
              key={z.value}
              type="button"
              onClick={() => setZoneFilter(z.value)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                zoneFilter === z.value
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {z.shortLabel}
            </button>
          ))}
        </div>

        <div className="relative md:w-80 md:ml-auto">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm số phòng, họ tên, SĐT, CCCD..."
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-700/15"
          />
        </div>
      </div>

      {/* 119 Rooms Directory */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {filteredRooms.length === 0 ? (
          <div className="col-span-full bg-white border border-slate-200 rounded-2xl py-12 px-4 text-center space-y-1">
            <p className="text-base font-semibold text-slate-700">
              Không tìm thấy phòng phù hợp
            </p>
            <p className="text-sm text-slate-500">
              Kiểm tra lại mã phòng, họ tên hoặc số điện thoại cần tìm.
            </p>
          </div>
        ) : (
          filteredRooms.map((room) => {
            const roomTenants = tenantsByRoom.get(room.room_code) ?? [];
            const rep =
              roomTenants.find((t) => t.is_representative) ?? roomTenants[0] ?? null;

            return (
              <button
                key={room.room_code}
                type="button"
                onClick={() => {
                  setSelectedRoom(room);
                  setEditingForm(null);
                }}
                className="w-full text-left bg-white border border-slate-200 hover:border-sky-500/60 hover:bg-sky-50/20 rounded-2xl p-4 flex items-center justify-between gap-3 transition-colors min-h-[76px]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-700">{room.room_code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{room.zone}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{roomTenants.length} người</span>
                  </div>
                  <p className="text-base font-bold text-slate-950 truncate">
                    {formatRoomDisplayName(room)}
                    {rep?.full_name ? ` — ${rep.full_name}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {rep?.phone
                      ? `SĐT: ${rep.phone}`
                      : roomTenants.length > 0
                        ? 'Chưa cập nhật SĐT'
                        : 'Phòng chưa có dữ liệu người ở'}
                  </p>
                </div>
                <ChevronRight className="h-5 w-5 text-slate-400 shrink-0" aria-hidden="true" />
              </button>
            );
          })
        )}
      </div>

      {/* Room Tenants Drawer / Modal */}
      {selectedRoom && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="room-tenants-title"
        >
          <div className="w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-slate-100 shrink-0">
              <div>
                <p className="font-mono text-xs font-bold text-slate-500">
                  {selectedRoom.room_code} · {selectedRoom.zone}
                </p>
                <h3 id="room-tenants-title" className="text-xl font-extrabold text-slate-950">
                  {formatRoomDisplayName(selectedRoom)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRoom(null);
                  setEditingForm(null);
                }}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-5 space-y-5">
              {editingForm ? (
                <form onSubmit={(e) => void handleSaveForm(e)} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-base font-bold text-slate-900">
                      {editingForm.id ? 'Chỉnh sửa thông tin người ở' : 'Thêm người ở mới'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingForm(null)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                    >
                      Quay lại danh sách
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-xs font-bold text-slate-700">Họ và tên</label>
                      <input
                        type="text"
                        value={editingForm.full_name}
                        onChange={(e) =>
                          setEditingForm((f) => (f ? { ...f, full_name: e.target.value } : f))
                        }
                        placeholder="Ví dụ: Nguyễn Văn A"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">Số CCCD</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editingForm.cccd}
                        onChange={(e) =>
                          setEditingForm((f) => (f ? { ...f, cccd: e.target.value } : f))
                        }
                        placeholder="Có thể bỏ trống"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono text-slate-900 focus:border-sky-700 focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">Số điện thoại</label>
                      <input
                        type="tel"
                        value={editingForm.phone}
                        onChange={(e) =>
                          setEditingForm((f) => (f ? { ...f, phone: e.target.value } : f))
                        }
                        placeholder="Ví dụ: 0912345678"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono text-slate-900 focus:border-sky-700 focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">Ngày sinh</label>
                      <input
                        type="text"
                        value={editingForm.dob}
                        onChange={(e) =>
                          setEditingForm((f) => (f ? { ...f, dob: e.target.value } : f))
                        }
                        placeholder="VD: 15/05/1995"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">Giới tính</label>
                      <select
                        value={editingForm.gender}
                        onChange={(e) =>
                          setEditingForm((f) => (f ? { ...f, gender: e.target.value } : f))
                        }
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                      >
                        <option value="">-- Không chọn --</option>
                        <option value="Nam">Nam</option>
                        <option value="Nữ">Nữ</option>
                        <option value="Khác">Khác</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-xs font-bold text-slate-700">Ngày vào ở</label>
                      <input
                        type="text"
                        value={editingForm.move_in_date}
                        onChange={(e) =>
                          setEditingForm((f) => (f ? { ...f, move_in_date: e.target.value } : f))
                        }
                        placeholder="VD: 01/03/2025"
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editingForm.is_representative}
                      onChange={(e) =>
                        setEditingForm((f) =>
                          f ? { ...f, is_representative: e.target.checked } : f
                        )
                      }
                      className="h-4 w-4 accent-sky-700 rounded"
                    />
                    <span className="text-sm font-semibold text-slate-800">
                      Đặt làm Người đại diện phòng (hiển thị tên khi gửi số nước)
                    </span>
                  </label>

                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={savingTenant}
                      onClick={() => setEditingForm(null)}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingTenant}
                      className="min-h-[44px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
                    >
                      {savingTenant && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>Lưu thông tin</span>
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-600">
                      Danh sách người đang ở ({selectedRoomTenants.length})
                    </p>
                    <button
                      type="button"
                      onClick={openAddForm}
                      className="min-h-[42px] px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Thêm người ở</span>
                    </button>
                  </div>

                  {selectedRoomTenants.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 py-10 px-4 text-center space-y-2">
                      <Users className="h-8 w-8 text-slate-300 mx-auto" aria-hidden="true" />
                      <p className="text-sm font-semibold text-slate-700">
                        Chưa có người ở nào trong phòng này
                      </p>
                      <p className="text-xs text-slate-500">
                        Bấm &ldquo;Thêm người ở&rdquo; để khai báo thông tin; người đầu tiên sẽ tự động là người đại diện.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden">
                      {selectedRoomTenants.map((t) => (
                        <div key={t.id} className="p-4 space-y-2.5 bg-white">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center flex-wrap gap-2">
                                <p className="text-base font-bold text-slate-950">
                                  {t.full_name || '(Chưa ghi họ tên)'}
                                </p>
                                {t.is_representative && (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-800">
                                    <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Người đại diện</span>
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                                {t.phone && <span>SĐT: {t.phone}</span>}
                                {t.cccd && <span>CCCD: {t.cccd}</span>}
                                {t.gender && <span>{t.gender}</span>}
                                {t.dob && <span>SN: {t.dob}</span>}
                                {t.move_in_date && <span>Vào ở: {t.move_in_date}</span>}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditForm(t)}
                                className="min-h-[40px] min-w-[40px] rounded-lg text-slate-600 hover:bg-slate-100 flex items-center justify-center"
                                aria-label="Sửa thông tin"
                                title="Sửa"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingTarget(t)}
                                className="min-h-[40px] min-w-[40px] rounded-lg text-red-600 hover:bg-red-50 flex items-center justify-center"
                                aria-label="Xóa người ở"
                                title="Xóa"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {!t.is_representative && (
                            <button
                              type="button"
                              disabled={switchingRepId === t.id}
                              onClick={() => void handleMakeRep(selectedRoom.room_code, t.id)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900 disabled:opacity-50"
                            >
                              {switchingRepId === t.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
                              <span>Chuyển quyền người đại diện sang người này</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Tenant Confirm Modal */}
      <ConfirmModal
        open={Boolean(deletingTarget)}
        title="Xác nhận xóa người ở trọ"
        destructive
        loading={deletingBusy}
        confirmLabel="Xóa người này"
        onClose={() => setDeletingTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        description={
          <p>
            Bạn có chắc muốn xóa{' '}
            <strong className="text-slate-900">
              {deletingTarget?.full_name || 'người ở này'}
            </strong>{' '}
            khỏi phòng <strong className="font-mono">{deletingTarget?.room_code}</strong>? Nếu đây
            là người đại diện, hệ thống sẽ tự động chuyển quyền đại diện sang người tiếp theo trong
            phòng.
          </p>
        }
      />

      {/* Tenant Excel Import Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-tenants-title"
        >
          <div className="w-full sm:max-w-3xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-slate-100 shrink-0">
              <div>
                <h3 id="import-tenants-title" className="text-lg font-bold text-slate-900">
                  Nhập danh sách người ở trọ từ Excel
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kiểm tra trước các dòng hợp lệ và lỗi mã phòng trước khi lưu vào cơ sở dữ liệu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !importing && setImportOpen(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => downloadTenantsTemplate()}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center gap-2"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Tải file Excel mẫu chuẩn</span>
                </button>

                <label className="min-h-[44px] px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold flex items-center gap-2 cursor-pointer">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Chọn file Excel (.xlsx)</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => void handleExcelFileSelected(e)}
                    className="hidden"
                  />
                </label>
              </div>

              {importRows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 text-sm tabular-nums">
                    <span className="font-semibold text-emerald-700">
                      Hợp lệ: {validImportRows.length} dòng
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={
                        errorImportCount > 0 ? 'font-bold text-red-600' : 'text-slate-500'
                      }
                    >
                      Dòng lỗi (sẽ bỏ qua): {errorImportCount}
                    </span>
                  </div>

                  <div className="max-h-72 overflow-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Dòng</th>
                          <th className="px-3 py-2 font-semibold">Mã phòng</th>
                          <th className="px-3 py-2 font-semibold">Họ và tên</th>
                          <th className="px-3 py-2 font-semibold">SĐT</th>
                          <th className="px-3 py-2 font-semibold">Đại diện</th>
                          <th className="px-3 py-2 font-semibold">Kiểm tra</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {importRows.map((row) => (
                          <tr
                            key={`${row.rowIndex}-${row.room_code}-${row.full_name ?? ''}`}
                            className={row.error ? 'bg-red-50/80' : ''}
                          >
                            <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">
                              {row.rowIndex}
                            </td>
                            <td className="px-3 py-2 font-mono font-bold text-slate-900">
                              {row.room_code || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-900">{row.full_name ?? '—'}</td>
                            <td className="px-3 py-2 font-mono text-slate-700">
                              {row.phone ?? '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {row.is_representative ? 'Có (X)' : ''}
                            </td>
                            <td className="px-3 py-2">
                              {row.error ? (
                                <span className="font-semibold text-red-700">{row.error}</span>
                              ) : (
                                <span className="font-semibold text-emerald-700">Hợp lệ</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {importing && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>Đang lưu hàng loạt danh sách người ở trọ...</span>
                    <span className="font-mono">{importProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-sky-700 transition-all duration-200"
                      style={{ width: `${importProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-slate-100 bg-slate-50/70 shrink-0">
              <button
                type="button"
                disabled={importing}
                onClick={() => setImportOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={importing || validImportRows.length === 0}
                onClick={() => void handleConfirmImportTenants()}
                className="min-h-[44px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
              >
                {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Nhập {validImportRows.length} người hợp lệ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
