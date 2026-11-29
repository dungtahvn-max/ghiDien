import {
  AlertTriangle,
  Check,
  CheckCheck,
  Copy,
  DatabaseZap,
  Loader2,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useDebounce } from '../hooks/useDebounce';
import {
  CANONICAL_ROOMS,
  ZONE_OPTIONS,
  formatBillingMonthShort,
  formatDateTimeShort,
  formatIndexValue,
  formatRoomDisplayName,
} from '../lib/roomsData';
import type { MonthlyReading, Tenant, WaterSubmissionTemp } from '../types';
import { ConfirmModal } from './ConfirmModal';

type ApproveFilter = 'all' | 'single' | 'duplicate' | 'missing' | 'committed';

interface AdminTabApproveProps {
  billingMonth: string;
  tempSubmissions: WaterSubmissionTemp[];
  currentReadings: MonthlyReading[];
  previousReadings: MonthlyReading[];
  tenants: Tenant[];
  onCommit: (items: Array<{ room_code: string; water_index: number }>) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

export function AdminTabApprove({
  billingMonth,
  tempSubmissions,
  currentReadings,
  previousReadings,
  tenants,
  onCommit,
  onNotify,
}: AdminTabApproveProps) {
  const [filter, setFilter] = useState<ApproveFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 200);
  const [selectedSubmissionIds, setSelectedSubmissionIds] = useState<Record<string, string>>({});
  const [committingRoom, setCommittingRoom] = useState<string | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkCommitting, setBulkCommitting] = useState(false);

  const repMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) {
      if (t.is_representative && t.full_name?.trim()) {
        map.set(t.room_code, t.full_name.trim());
      }
    }
    for (const t of tenants) {
      if (!map.has(t.room_code) && t.full_name?.trim()) {
        map.set(t.room_code, t.full_name.trim());
      }
    }
    return map;
  }, [tenants]);

  const currMap = useMemo(
    () => new Map(currentReadings.map((r) => [r.room_code, r])),
    [currentReadings]
  );
  const prevMap = useMemo(
    () => new Map(previousReadings.map((r) => [r.room_code, r])),
    [previousReadings]
  );

  // Group temp submissions by room_code (newest first)
  const tempByRoom = useMemo(() => {
    const map = new Map<string, WaterSubmissionTemp[]>();
    for (const s of tempSubmissions) {
      const list = map.get(s.room_code) ?? [];
      list.push(s);
      map.set(s.room_code, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
    }
    return map;
  }, [tempSubmissions]);

  // Default radio selection to newest submission for every room with temp submissions
  useEffect(() => {
    setSelectedSubmissionIds((prev) => {
      const next = { ...prev };
      for (const [roomCode, list] of tempByRoom.entries()) {
        if (list.length > 0 && !list.some((s) => s.id === next[roomCode])) {
          next[roomCode] = list[0].id;
        }
      }
      return next;
    });
  }, [tempByRoom]);

  const enrichedRooms = useMemo(() => {
    return CANONICAL_ROOMS.map((room) => {
      const subs = tempByRoom.get(room.room_code) ?? [];
      const curr = currMap.get(room.room_code);
      const prev = prevMap.get(room.room_code);
      const repName = repMap.get(room.room_code) ?? null;

      const committedWater = curr?.water_index ?? null;
      const prevWater = prev?.water_index ?? null;

      const selectedId = selectedSubmissionIds[room.room_code] ?? subs[0]?.id;
      const selectedSub = subs.find((s) => s.id === selectedId) ?? subs[0] ?? null;

      const isLowerThanPrev =
        selectedSub !== null && prevWater !== null && selectedSub.water_index < prevWater;

      let status: 'single' | 'duplicate' | 'committed' | 'missing';
      if (subs.length > 1) {
        status = 'duplicate';
      } else if (subs.length === 1) {
        status = 'single';
      } else if (committedWater !== null) {
        status = 'committed';
      } else {
        status = 'missing';
      }

      return {
        room,
        repName,
        subs,
        selectedSub,
        committedWater,
        prevWater,
        isLowerThanPrev,
        status,
      };
    });
  }, [tempByRoom, currMap, prevMap, repMap, selectedSubmissionIds]);

  const stats = useMemo(() => {
    let single = 0;
    let duplicate = 0;
    let committed = 0;
    let missing = 0;
    for (const item of enrichedRooms) {
      if (item.status === 'single') single++;
      else if (item.status === 'duplicate') duplicate++;
      else if (item.status === 'committed') committed++;
      else missing++;
    }
    return {
      totalSubmitted: single + duplicate + committed,
      pendingCommit: single + duplicate,
      single,
      duplicate,
      committed,
      missing,
    };
  }, [enrichedRooms]);

  const filteredRooms = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return enrichedRooms.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (!q) return true;
      const displayName = formatRoomDisplayName(item.room).toLowerCase();
      return (
        item.room.room_code.toLowerCase().includes(q) ||
        displayName.includes(q) ||
        item.room.room_name.toLowerCase().includes(q) ||
        item.room.zone.toLowerCase().includes(q) ||
        (item.repName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [enrichedRooms, filter, debouncedSearch]);

  const pendingCommitList = useMemo(() => {
    return enrichedRooms
      .filter((item) => item.selectedSub !== null)
      .map((item) => ({
        room_code: item.room.room_code,
        water_index: item.selectedSub!.water_index,
        isLowerThanPrev: item.isLowerThanPrev,
      }));
  }, [enrichedRooms]);

  const lowerWarningCount = useMemo(
    () => pendingCommitList.filter((i) => i.isLowerThanPrev).length,
    [pendingCommitList]
  );

  const handleCopyMissingList = async () => {
    const missingItems = enrichedRooms.filter((item) => item.status === 'missing');
    if (missingItems.length === 0) {
      onNotify('info', 'Tất cả 119 phòng đều đã có chỉ số nước!');
      return;
    }

    const lines: string[] = [
      `DANH SÁCH PHÒNG CHƯA GỬI SỐ NƯỚC (${formatBillingMonthShort(billingMonth).toUpperCase()})`,
      `Tổng cộng: ${missingItems.length} phòng`,
      '',
    ];

    for (const zoneOpt of ZONE_OPTIONS) {
      const inZone = missingItems.filter((it) => it.room.zone === zoneOpt.value);
      if (inZone.length === 0) continue;
      lines.push(`▸ ${zoneOpt.shortLabel.toUpperCase()} (${inZone.length} phòng):`);
      for (const it of inZone) {
        const roomLabel = formatRoomDisplayName(it.room);
        lines.push(it.repName ? `- ${roomLabel} (${it.repName})` : `- ${roomLabel}`);
      }
      lines.push('');
    }

    const text = lines.join('\n').trim();
    try {
      await navigator.clipboard.writeText(text);
      onNotify('success', `Đã copy danh sách ${missingItems.length} phòng chưa gửi nước vào bộ nhớ tạm.`);
    } catch {
      // Fallback copy method
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      onNotify('success', `Đã copy danh sách ${missingItems.length} phòng chưa gửi nước.`);
    }
  };

  const handleCommitSingle = async (roomCode: string, waterIndex: number) => {
    setCommittingRoom(roomCode);
    try {
      await onCommit([{ room_code: roomCode, water_index: waterIndex }]);
      onNotify('success', `Đã đổ chỉ số nước (${waterIndex}) cho phòng ${roomCode}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi đổ dữ liệu.');
    } finally {
      setCommittingRoom(null);
    }
  };

  const handleCommitAll = async () => {
    if (pendingCommitList.length === 0) return;
    setBulkCommitting(true);
    try {
      await onCommit(
        pendingCommitList.map((i) => ({
          room_code: i.room_code,
          water_index: i.water_index,
        }))
      );
      setBulkModalOpen(false);
      onNotify(
        'success',
        `Đã đổ dữ liệu thành công cho ${pendingCommitList.length} phòng và dọn sạch bảng tạm.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi đổ hàng loạt.');
    } finally {
      setBulkCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Unboxed Clean Summary Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-slate-500">Đã gửi (tổng)</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums">
            {stats.totalSubmitted}
            <span className="text-sm font-medium text-slate-400"> / 119</span>
          </p>
        </div>
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-slate-500">Chưa gửi nước</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {stats.missing}
          </p>
        </div>
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-amber-700">Gửi trùng nhiều lần</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums">
            {stats.duplicate}
          </p>
        </div>
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-emerald-700">Đã đổ vào sổ chính</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
            {stats.committed}
          </p>
        </div>
      </div>

      {/* Action Bar: Copy Missing + Bulk Commit */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={handleCopyMissingList}
          className="min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <Copy className="h-4 w-4 text-slate-600" aria-hidden="true" />
          <span>Copy danh sách phòng chưa gửi ({stats.missing})</span>
        </button>

        <button
          type="button"
          disabled={pendingCommitList.length === 0}
          onClick={() => setBulkModalOpen(true)}
          className="min-h-[46px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed sm:ml-auto"
        >
          <DatabaseZap className="h-4 w-4" aria-hidden="true" />
          <span>
            Đổ tất cả phòng đang chờ ({pendingCommitList.length})
          </span>
        </button>
      </div>

      {/* Filter Segmented Control + Debounced Search */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
          {(
            [
              { id: 'all', label: `Tất cả (119)` },
              { id: 'single', label: `Đã gửi 1 lần (${stats.single})` },
              { id: 'duplicate', label: `Gửi trùng (${stats.duplicate})` },
              { id: 'missing', label: `Chưa gửi (${stats.missing})` },
              { id: 'committed', label: `Đã đổ sổ (${stats.committed})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                filter === tab.id
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative md:w-72 md:ml-auto">
          <Search
            className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm phòng, mã phòng, tên..."
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-700/15"
          />
        </div>
      </div>

      {/* Rooms List */}
      <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
        {filteredRooms.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-1">
            <p className="text-base font-semibold text-slate-700">
              Không có phòng nào phù hợp bộ lọc
            </p>
            <p className="text-sm text-slate-500">
              Thử chuyển sang mục lọc khác hoặc xóa từ khóa tìm kiếm.
            </p>
          </div>
        ) : (
          filteredRooms.map((item) => {
            const { room, repName, subs, selectedSub, committedWater, prevWater, isLowerThanPrev, status } = item;
            const isCommitting = committingRoom === room.room_code;

            return (
              <div key={room.room_code} className="p-4 sm:px-5 sm:py-4 hover:bg-slate-50/50 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  {/* Left: Room Identity & Unboxed Metadata */}
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs font-bold text-slate-500">
                        {room.room_code}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-base font-bold text-slate-950">
                        {room.zone} — {formatRoomDisplayName(room)}
                      </span>
                    </div>

                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs sm:text-sm text-slate-500">
                      <span>{repName ? `Đại diện: ${repName}` : 'Chưa có tên đại diện'}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Tháng trước:{' '}
                        <strong className="font-mono text-slate-700">
                          {formatIndexValue(prevWater)}
                        </strong>
                      </span>
                      {committedWater !== null && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-semibold tabular-nums">
                            Đã đổ sổ: <span className="font-mono">{formatIndexValue(committedWater)}</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Right: Action / State */}
                  <div className="flex items-center gap-3 shrink-0">
                    {status === 'missing' && (
                      <span className="text-xs font-semibold text-slate-500">Chưa gửi nước</span>
                    )}

                    {status === 'committed' && (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                        <CheckCheck className="h-4 w-4" aria-hidden="true" />
                        <span>Đã đổ vào sổ</span>
                      </span>
                    )}

                    {selectedSub && (
                      <button
                        type="button"
                        disabled={isCommitting}
                        onClick={() => handleCommitSingle(room.room_code, selectedSub.water_index)}
                        className="min-h-[42px] px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors disabled:opacity-55 whitespace-nowrap"
                      >
                        {isCommitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Check className="h-4 w-4" />
                        )}
                        <span>Đổ dữ liệu ({selectedSub.water_index})</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Temp Submissions Selection Area (Single or Duplicate) */}
                {subs.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={`font-bold ${
                          subs.length > 1 ? 'text-amber-700' : 'text-sky-800'
                        }`}
                      >
                        {subs.length > 1
                          ? `Người thuê gửi ${subs.length} lần — Chọn 1 chỉ số chuẩn để đổ:`
                          : 'Bản ghi tạm từ người thuê:'}
                      </span>
                      {isLowerThanPrev && (
                        <span className="inline-flex items-center gap-1 font-bold text-red-600">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Nhỏ hơn chỉ số tháng trước!</span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {subs.map((sub, idx) => {
                        const checked = selectedSub?.id === sub.id;
                        const subLower = prevWater !== null && sub.water_index < prevWater;
                        return (
                          <label
                            key={sub.id}
                            className={`flex items-center gap-3 min-h-[46px] px-3.5 py-2 rounded-xl border cursor-pointer transition-colors ${
                              checked
                                ? subLower
                                  ? 'border-red-500 bg-red-50/70'
                                  : 'border-sky-700 bg-sky-50/70'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`sub-${room.room_code}`}
                              checked={checked}
                              onChange={() =>
                                setSelectedSubmissionIds((prev) => ({
                                  ...prev,
                                  [room.room_code]: sub.id,
                                }))
                              }
                              className="h-4 w-4 accent-sky-700 shrink-0"
                            />
                            <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
                              <span
                                className={`font-mono text-lg font-bold tabular-nums ${
                                  subLower ? 'text-red-700' : 'text-slate-950'
                                }`}
                              >
                                {sub.water_index}
                              </span>
                              <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                                {formatDateTimeShort(sub.submitted_at)}
                                {idx === 0 && subs.length > 1 ? ' · Mới nhất' : ''}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Bulk Commit Confirm Modal */}
      <ConfirmModal
        open={bulkModalOpen}
        title="Xác nhận đổ dữ liệu chỉ số nước"
        loading={bulkCommitting}
        confirmLabel={`Đổ ${pendingCommitList.length} phòng`}
        onClose={() => setBulkModalOpen(false)}
        onConfirm={handleCommitAll}
        description={
          <div className="space-y-3">
            <p>
              Hệ thống sẽ ghi chỉ số nước đã chọn của{' '}
              <strong className="text-slate-900">{pendingCommitList.length} phòng</strong> vào sổ
              chính <strong className="text-slate-900">{formatBillingMonthShort(billingMonth)}</strong>{' '}
              và tự động xóa toàn bộ các bản ghi tạm tương ứng.
            </p>
            {lowerWarningCount > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-red-800 text-xs font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <span>
                  Lưu ý: Có <strong>{lowerWarningCount} phòng</strong> có chỉ số nước mới nhỏ hơn
                  chỉ số tháng trước. Bạn vẫn có thể tiếp tục hoặc bấm Hủy để kiểm tra lại.
                </span>
              </div>
            )}
          </div>
        }
      />
    </div>
  );
}
