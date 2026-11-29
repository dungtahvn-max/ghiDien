import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CloudOff,
  Download,
  Droplets,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  SkipForward,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
  type TouchEvent,
} from 'react';
import {
  downloadPreviousReadingsTemplate,
  exportMonthlyReadingsExcel,
  parsePreviousReadingsExcel,
  type ParsedReadingImportRow,
} from '../lib/excelUtils';
import {
  CANONICAL_ROOMS,
  formatBillingMonthFull,
  formatBillingMonthShort,
  formatIndexValue,
  formatRoomDisplayName,
  getPreviousBillingMonth,
  parseNonNegativeNumber,
} from '../lib/roomsData';
import type { MonthlyReading, RouteMode, Tenant } from '../types';

const ROUTE_MODE_STORAGE_KEY = 'nhatro_record_route_mode';

type MeterType = 'electric' | 'water';
type SaveStatus = 'idle' | 'saving' | 'saved' | 'queued';

interface VisualViewportBox {
  height: number;
  offsetTop: number;
  isKeyboardShrunk: boolean;
}

interface AdminTabRecordProps {
  billingMonth: string;
  currentReadings: MonthlyReading[];
  previousReadings: MonthlyReading[];
  tenants: Tenant[];
  pendingSyncCount: number;
  isOnline: boolean;
  onSaveReading: (payload: {
    room_code: string;
    electric_index: number | null;
    water_index: number | null;
    note: string | null;
  }) => Promise<'saved' | 'queued'>;
  onImportPreviousReadings: (
    prevMonth: string,
    items: Array<{ room_code: string; electric_index: number | null; water_index: number | null }>
  ) => Promise<void>;
  onManualSyncQueue: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

export function AdminTabRecord({
  billingMonth,
  currentReadings,
  previousReadings,
  tenants,
  pendingSyncCount,
  isOnline,
  onSaveReading,
  onImportPreviousReadings,
  onManualSyncQueue,
  onNotify,
}: AdminTabRecordProps) {
  const [routeMode, setRouteMode] = useState<RouteMode>(() => {
    const saved = localStorage.getItem(ROUTE_MODE_STORAGE_KEY);
    return saved === 'B' ? 'B' : 'A';
  });

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [meterType, setMeterType] = useState<MeterType>('electric');
  const [electricDraft, setElectricDraft] = useState<string>('');
  const [waterDraft, setWaterDraft] = useState<string>('');
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [syncingQueue, setSyncingQueue] = useState(false);

  // Keyboard-aware compact viewport state
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isNarrowScreen, setIsNarrowScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [viewportBox, setViewportBox] = useState<VisualViewportBox>(() => {
    const h = typeof window !== 'undefined' ? window.visualViewport?.height ?? window.innerHeight : 700;
    const top = typeof window !== 'undefined' ? window.visualViewport?.offsetTop ?? 0 : 0;
    return { height: h, offsetTop: top, isKeyboardShrunk: false };
  });

  // Previous-month Excel Import Modal state
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedReadingImportRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);

  const mainInputRef = useRef<HTMLInputElement | null>(null);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const lastSavedKeyRef = useRef<string>('');
  const keepKeyboardOpenRef = useRef<boolean>(false);
  const maxViewportHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerHeight : 800
  );

  // Track exact visible viewport area above mobile soft keyboard via VisualViewport API
  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      const winH = window.innerHeight;
      if (winH > maxViewportHeightRef.current) {
        maxViewportHeightRef.current = winH;
      }
      setIsNarrowScreen(window.innerWidth < 1024);

      if (vv) {
        const baseline = Math.max(winH, maxViewportHeightRef.current);
        const shrunk = baseline - vv.height > 110;
        setViewportBox({
          height: Math.max(200, Math.round(vv.height)),
          offsetTop: Math.max(0, Math.round(vv.offsetTop)),
          isKeyboardShrunk: shrunk,
        });
      } else {
        setViewportBox({
          height: winH,
          offsetTop: 0,
          isKeyboardShrunk: false,
        });
      }
    };

    updateViewport();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);

    return () => {
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, []);

  // Activate compact full-room layout whenever numeric keypad is open OR input is focused on mobile/tablet
  const isKeyboardCompact = isInputFocused && (viewportBox.isKeyboardShrunk || isNarrowScreen);

  // Lock background page scroll while compact keyboard mode is active so room stays cleanly framed
  useEffect(() => {
    if (!isKeyboardCompact) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isKeyboardCompact]);

  const orderedRooms = useMemo(() => {
    return [...CANONICAL_ROOMS].sort((a, b) =>
      routeMode === 'A' ? a.sort_order_a - b.sort_order_a : a.sort_order_b - b.sort_order_b
    );
  }, [routeMode]);

  const activeRoom = orderedRooms[activeIndex] ?? orderedRooms[0];

  const currMap = useMemo(
    () => new Map(currentReadings.map((r) => [r.room_code, r])),
    [currentReadings]
  );
  const prevMap = useMemo(
    () => new Map(previousReadings.map((r) => [r.room_code, r])),
    [previousReadings]
  );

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

  // Persist route mode in localStorage while keeping current room selected
  const handleSwitchRouteMode = (nextMode: RouteMode) => {
    if (nextMode === routeMode) return;
    const currentCode = activeRoom?.room_code;
    localStorage.setItem(ROUTE_MODE_STORAGE_KEY, nextMode);
    setRouteMode(nextMode);
    if (currentCode) {
      const nextList = [...CANONICAL_ROOMS].sort((a, b) =>
        nextMode === 'A' ? a.sort_order_a - b.sort_order_a : a.sort_order_b - b.sort_order_b
      );
      const foundIdx = nextList.findIndex((r) => r.room_code === currentCode);
      if (foundIdx >= 0) setActiveIndex(foundIdx);
    }
  };

  // Sync draft inputs whenever activeRoom or billingMonth or server reading changes
  const activeReading = activeRoom ? currMap.get(activeRoom.room_code) : undefined;
  const prevReading = activeRoom ? prevMap.get(activeRoom.room_code) : undefined;

  useEffect(() => {
    if (!activeRoom) return;
    const eVal = activeReading?.electric_index;
    const wVal = activeReading?.water_index;
    const nVal = activeReading?.note ?? '';

    const eStr = eVal !== null && eVal !== undefined ? String(eVal) : '';
    const wStr = wVal !== null && wVal !== undefined ? String(wVal) : '';

    setElectricDraft(eStr);
    setWaterDraft(wStr);
    setNoteDraft(nVal);
    setSaveStatus('idle');
    lastSavedKeyRef.current = `${billingMonth}|${activeRoom.room_code}|${eStr}|${wStr}|${nVal}`;
  }, [
    billingMonth,
    activeRoom?.room_code,
    activeReading?.electric_index,
    activeReading?.water_index,
    activeReading?.note,
  ]);

  // Progress counts
  const progress = useMemo(() => {
    let elecDone = 0;
    let waterDone = 0;
    for (const r of CANONICAL_ROOMS) {
      const rec = currMap.get(r.room_code);
      if (rec && rec.electric_index !== null && rec.electric_index !== undefined) elecDone++;
      if (rec && rec.water_index !== null && rec.water_index !== undefined) waterDone++;
    }
    return { elecDone, waterDone };
  }, [currMap]);

  // Save current room if changed
  const persistCurrentDraft = useCallback(
    async (override?: { electric?: string; water?: string; note?: string }) => {
      if (!activeRoom) return true;

      const rawE = (override?.electric ?? electricDraft).trim();
      const rawW = (override?.water ?? waterDraft).trim();
      const rawN = (override?.note ?? noteDraft).trim();

      const parsedE = rawE === '' ? null : parseNonNegativeNumber(rawE);
      const parsedW = rawW === '' ? null : parseNonNegativeNumber(rawW);

      if (rawE !== '' && parsedE === null) {
        onNotify('error', 'Chỉ số điện phải là số không âm hợp lệ.');
        return false;
      }
      if (rawW !== '' && parsedW === null) {
        onNotify('error', 'Chỉ số nước phải là số không âm hợp lệ.');
        return false;
      }

      const normalizedE = parsedE !== null ? String(parsedE) : '';
      const normalizedW = parsedW !== null ? String(parsedW) : '';
      const sig = `${billingMonth}|${activeRoom.room_code}|${normalizedE}|${normalizedW}|${rawN}`;

      if (sig === lastSavedKeyRef.current) {
        return true;
      }

      setSaveStatus('saving');
      try {
        const result = await onSaveReading({
          room_code: activeRoom.room_code,
          electric_index: parsedE,
          water_index: parsedW,
          note: rawN || null,
        });
        lastSavedKeyRef.current = sig;
        setSaveStatus(result === 'queued' ? 'queued' : 'saved');
        return true;
      } catch (err) {
        setSaveStatus('idle');
        onNotify('error', err instanceof Error ? err.message : 'Lỗi khi lưu chỉ số.');
        return false;
      }
    },
    [activeRoom, billingMonth, electricDraft, waterDraft, noteDraft, onSaveReading, onNotify]
  );

  const focusInputSoon = useCallback(() => {
    window.setTimeout(() => {
      const el = mainInputRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        el.select();
      }
      keepKeyboardOpenRef.current = false;
    }, 25);
  }, []);

  const preventInputBlur = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    keepKeyboardOpenRef.current = true;
  };

  const navigateToIndex = async (targetIdx: number, shouldFocus = false) => {
    const clamped = Math.max(0, Math.min(orderedRooms.length - 1, targetIdx));
    if (clamped === activeIndex) {
      keepKeyboardOpenRef.current = false;
      return;
    }
    if (shouldFocus) {
      keepKeyboardOpenRef.current = true;
    }
    const ok = await persistCurrentDraft();
    if (!ok) {
      keepKeyboardOpenRef.current = false;
      return;
    }
    setActiveIndex(clamped);
    if (shouldFocus) {
      focusInputSoon();
    }
  };

  const handleJumpNextUnrecorded = async (keepKeyboard = false) => {
    if (keepKeyboard) keepKeyboardOpenRef.current = true;
    const ok = await persistCurrentDraft();
    if (!ok) {
      keepKeyboardOpenRef.current = false;
      return;
    }

    const isMissing = (code: string) => {
      const rec = currMap.get(code);
      if (meterType === 'electric') {
        return !rec || rec.electric_index === null || rec.electric_index === undefined;
      }
      return !rec || rec.water_index === null || rec.water_index === undefined;
    };

    for (let offset = 1; offset <= orderedRooms.length; offset++) {
      const idx = (activeIndex + offset) % orderedRooms.length;
      if (isMissing(orderedRooms[idx].room_code)) {
        setActiveIndex(idx);
        focusInputSoon();
        return;
      }
    }

    keepKeyboardOpenRef.current = false;
    onNotify(
      'success',
      meterType === 'electric'
        ? 'Tuyệt vời! Tất cả 119 phòng đều đã ghi chỉ số Điện.'
        : 'Tuyệt vời! Tất cả 119 phòng đều đã ghi chỉ số Nước.'
    );
  };

  const handleSwitchMeter = async (nextMeter: MeterType) => {
    if (nextMeter === meterType) return;
    keepKeyboardOpenRef.current = true;
    await persistCurrentDraft();
    setMeterType(nextMeter);
    focusInputSoon();
  };

  const handleInputKeyDown = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      keepKeyboardOpenRef.current = true;
      const ok = await persistCurrentDraft();
      if (!ok) {
        keepKeyboardOpenRef.current = false;
        return;
      }
      if (activeIndex < orderedRooms.length - 1) {
        setActiveIndex((prev) => prev + 1);
        focusInputSoon();
      } else {
        keepKeyboardOpenRef.current = false;
        onNotify('success', 'Đã hoàn thành phòng cuối cùng trong lộ trình!');
      }
    }
  };

  const handleExitKeyboardMode = async () => {
    keepKeyboardOpenRef.current = false;
    await persistCurrentDraft();
    setIsInputFocused(false);
    mainInputRef.current?.blur();
  };

  // Horizontal touch swipe left/right to switch Electric <-> Water
  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchStartY.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const endY = e.changedTouches[0]?.clientY ?? touchStartY.current;
    const dx = endX - touchStartX.current;
    const dy = endY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;

    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && meterType === 'electric') {
        void handleSwitchMeter('water');
      } else if (dx > 0 && meterType === 'water') {
        void handleSwitchMeter('electric');
      }
    }
  };

  // Realtime consumption diff & anomaly check
  const activeDraftValue = meterType === 'electric' ? electricDraft : waterDraft;
  const parsedCurrent = parseNonNegativeNumber(activeDraftValue);
  const prevValue =
    meterType === 'electric'
      ? (prevReading?.electric_index ?? null)
      : (prevReading?.water_index ?? null);
  const consumption =
    parsedCurrent !== null && prevValue !== null
      ? Number((parsedCurrent - prevValue).toFixed(2))
      : null;

  const isNegativeDiff = consumption !== null && consumption < 0;
  const isAbnormalSpike =
    consumption !== null &&
    ((meterType === 'electric' && consumption > 500) ||
      (meterType === 'water' && consumption > 50));

  // Previous-month Excel Import handlers
  const prevBillingMonth = getPreviousBillingMonth(billingMonth);

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parsePreviousReadingsExcel(file);
      setImportRows(rows);
      if (rows.length === 0) {
        onNotify('warning', 'Không tìm thấy dòng dữ liệu nào có chỉ số trong file Excel.');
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

  const handleConfirmImportPrev = async () => {
    if (validImportRows.length === 0) return;
    setImporting(true);
    setImportProgress(25);
    try {
      const chunkSize = 40;
      for (let i = 0; i < validImportRows.length; i += chunkSize) {
        const chunk = validImportRows.slice(i, i + chunkSize).map((r) => ({
          room_code: r.room_code,
          electric_index: r.electric_index,
          water_index: r.water_index,
        }));
        await onImportPreviousReadings(prevBillingMonth, chunk);
        setImportProgress(
          Math.min(100, Math.round(((i + chunk.length) / validImportRows.length) * 100))
        );
      }
      onNotify(
        'success',
        `Đã nạp thành công chỉ số kỳ trước (${prevBillingMonth}) cho ${validImportRows.length} phòng.`
      );
      setImportModalOpen(false);
      setImportRows([]);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi nạp file chỉ số cũ.');
    } finally {
      setImporting(false);
      setImportProgress(0);
    }
  };

  const handleSyncNow = async () => {
    setSyncingQueue(true);
    try {
      await onManualSyncQueue();
    } finally {
      setSyncingQueue(false);
    }
  };

  const activeRepName = activeRoom ? repMap.get(activeRoom.room_code) : undefined;

  return (
    <div className="space-y-4">
      {/* Progress & Offline Queue Bar (hidden behind compact overlay while typing on phone) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center flex-wrap gap-x-4 gap-y-1 text-sm font-bold text-slate-900 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <span>Điện: {progress.elecDone}/119</span>
            </span>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <span className="inline-flex items-center gap-1.5">
              <Droplets className="h-4 w-4 text-sky-700" aria-hidden="true" />
              <span>Nước: {progress.waterDone}/119</span>
            </span>
          </div>

          {(!isOnline || pendingSyncCount > 0) && (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-lg tabular-nums">
                <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {!isOnline ? 'Ngoại tuyến' : 'Chờ đồng bộ'}: {pendingSyncCount}
                </span>
              </span>
              {isOnline && pendingSyncCount > 0 && (
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={syncingQueue}
                  className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingQueue ? 'animate-spin' : ''}`} />
                  <span>Đồng bộ</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Dual Progress Bars */}
        <div className="grid grid-cols-2 gap-3">
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-amber-500 rounded-full transition-all duration-300"
              style={{ width: `${(progress.elecDone / 119) * 100}%` }}
            />
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-sky-600 rounded-full transition-all duration-300"
              style={{ width: `${(progress.waterDone / 119) * 100}%` }}
            />
          </div>
        </div>

        {/* Route Toggle + Quick Jump Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-1">
          <div className="md:col-span-5 flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => handleSwitchRouteMode('A')}
              className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                routeMode === 'A'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chế độ A · Thứ tự chuẩn
            </button>
            <button
              type="button"
              onClick={() => handleSwitchRouteMode('B')}
              className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                routeMode === 'B'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chế độ B · Lộ trình đi bộ
            </button>
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Chọn nhanh phòng"
              value={activeIndex}
              onChange={(e) => void navigateToIndex(Number(e.target.value), true)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-sky-700 focus:outline-none"
            >
              {orderedRooms.map((r, idx) => {
                const rec = currMap.get(r.room_code);
                const hasE = rec?.electric_index !== null && rec?.electric_index !== undefined;
                const hasW = rec?.water_index !== null && rec?.water_index !== undefined;
                const mark = hasE && hasW ? '✓ ' : hasE ? '⚡ ' : hasW ? '💧 ' : '';
                const rep = repMap.get(r.room_code);
                return (
                  <option key={r.room_code} value={idx}>
                    {idx + 1}. {mark}
                    {r.room_code} · {r.zone} - {formatRoomDisplayName(r)}
                    {rep ? ` (${rep})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="button"
              onClick={() => void handleJumpNextUnrecorded(false)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-sky-700/30 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Phòng chưa ghi tiếp</span>
            </button>
          </div>
        </div>
      </div>

      {/* CENTRAL FOCUS CARD — Morphs seamlessly into full remaining viewport above numeric keyboard without unmounting the input */}
      {activeRoom && (
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          style={
            isKeyboardCompact
              ? {
                  top: `${viewportBox.offsetTop}px`,
                  height: `${viewportBox.height}px`,
                }
              : undefined
          }
          className={
            isKeyboardCompact
              ? 'fixed inset-x-0 z-40 bg-white flex flex-col justify-between px-3.5 py-2.5 overflow-hidden shadow-2xl border-b border-slate-200'
              : 'bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-xs max-w-2xl mx-auto space-y-5'
          }
        >
          {/* Card Header (Compact single block when keyboard is open, spacious otherwise) */}
          <div
            className={
              isKeyboardCompact
                ? 'flex items-center justify-between gap-2 pb-2 border-b border-slate-100 shrink-0'
                : 'flex items-start justify-between gap-3 pb-4 border-b border-slate-100'
            }
          >
            <div className="min-w-0 flex-1">
              {isKeyboardCompact ? (
                <>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 tabular-nums truncate">
                    <span className="font-mono font-bold text-slate-900">
                      {activeRoom.room_code}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeIndex + 1}/119 ({routeMode})
                    </span>
                    {saveStatus === 'saving' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500 ml-1 shrink-0" />
                    )}
                    {saveStatus === 'saved' && (
                      <Check className="h-3.5 w-3.5 text-emerald-700 ml-1 shrink-0" />
                    )}
                    {saveStatus === 'queued' && (
                      <CloudOff className="h-3.5 w-3.5 text-amber-700 ml-1 shrink-0" />
                    )}
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-950 tracking-tight truncate leading-snug">
                    {activeRoom.zone} — {formatRoomDisplayName(activeRoom)}
                    {activeRepName ? (
                      <span className="font-semibold text-slate-500 text-sm">
                        {' '}
                        · {activeRepName}
                      </span>
                    ) : null}
                  </h2>
                </>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-500 tabular-nums">
                    <span className="font-mono text-slate-900">{activeRoom.room_code}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Lộ trình {routeMode}: {activeIndex + 1} / 119
                    </span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 tracking-tight leading-tight">
                    {activeRoom.zone} — {formatRoomDisplayName(activeRoom)}
                  </h2>
                  <p className="text-sm font-medium text-slate-600 truncate">
                    {activeRepName
                      ? `Người đại diện: ${activeRepName}`
                      : 'Chưa có thông tin người đại diện'}
                  </p>
                </div>
              )}
            </div>

            {/* Right Header Slot: "Xong" button in compact keyboard mode, or Save State in full mode */}
            <div className="shrink-0 text-right">
              {isKeyboardCompact ? (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleExitKeyboardMode()}
                  className="min-h-[36px] px-3 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold whitespace-nowrap"
                >
                  Xong
                </button>
              ) : (
                <>
                  {saveStatus === 'saving' && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Đang lưu...</span>
                    </span>
                  )}
                  {saveStatus === 'saved' && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                      <Check className="h-4 w-4" />
                      <span>Đã lưu</span>
                    </span>
                  )}
                  {saveStatus === 'queued' && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700">
                      <CloudOff className="h-3.5 w-3.5" />
                      <span>Lưu tạm offline</span>
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Center Meter Area: Reference + Consumption + Giant Input + Switch Arrow */}
          <div className={isKeyboardCompact ? 'space-y-2 my-auto py-1' : 'space-y-3'}>
            {/* Meter Label & Realtime Prev / Consumption Summary */}
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm tabular-nums">
              <div className="flex items-center gap-1.5 min-w-0">
                {meterType === 'electric' ? (
                  <span className="inline-flex items-center gap-1 font-extrabold text-amber-700 whitespace-nowrap">
                    <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{isKeyboardCompact ? 'ĐIỆN' : 'CHỈ SỐ ĐIỆN (kWh)'}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-extrabold text-sky-700 whitespace-nowrap">
                    <Droplets className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{isKeyboardCompact ? 'NƯỚC' : 'CHỈ SỐ NƯỚC (m³)'}</span>
                  </span>
                )}

                {isKeyboardCompact && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-slate-600 whitespace-nowrap">
                      Cũ: <strong className="font-mono text-slate-900">{formatIndexValue(prevValue)}</strong>
                    </span>
                  </>
                )}
              </div>

              {isKeyboardCompact ? (
                <span
                  className={`font-bold whitespace-nowrap ${
                    isNegativeDiff || isAbnormalSpike
                      ? 'text-red-600'
                      : consumption !== null
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                  }`}
                >
                  TT:{' '}
                  <span className="font-mono">
                    {consumption !== null
                      ? `${consumption >= 0 ? '+' : ''}${consumption} ${meterType === 'electric' ? 'kWh' : 'm³'}`
                      : '—'}
                  </span>
                </span>
              ) : (
                <span className="text-xs text-slate-500 whitespace-nowrap">
                  {meterType === 'electric'
                    ? `Nước tháng này: ${waterDraft || 'chưa có'}`
                    : `Điện tháng này: ${electricDraft || 'chưa có'}`}
                </span>
              )}
            </div>

            {/* Numeric Input + Left/Right Meter Switch Arrow (Single stable input — never unmounts!) */}
            <div className="flex items-center gap-2 sm:gap-3">
              {meterType === 'water' && (
                <button
                  type="button"
                  onMouseDown={preventInputBlur}
                  onClick={() => void handleSwitchMeter('electric')}
                  className={`${
                    isKeyboardCompact ? 'h-16 w-14' : 'min-h-[84px] w-14 sm:w-16'
                  } rounded-2xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 flex flex-col items-center justify-center gap-0.5 shrink-0 transition-colors active:scale-95`}
                  aria-label="Quay lại nhập chỉ số Điện"
                >
                  <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  <span className="text-[11px] font-bold">Điện</span>
                </button>
              )}

              <input
                ref={mainInputRef}
                type="text"
                inputMode="decimal"
                enterKeyHint="next"
                autoComplete="off"
                aria-label={
                  meterType === 'electric'
                    ? `Chỉ số điện phòng ${activeRoom.room_code}`
                    : `Chỉ số nước phòng ${activeRoom.room_code}`
                }
                placeholder={meterType === 'electric' ? 'Nhập số điện' : 'Nhập số nước'}
                value={activeDraftValue}
                onFocus={() => {
                  setIsInputFocused(true);
                }}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^\d.,\s]/g, '');
                  if (meterType === 'electric') {
                    setElectricDraft(cleaned);
                  } else {
                    setWaterDraft(cleaned);
                  }
                  setSaveStatus('idle');
                }}
                onBlur={() => {
                  void persistCurrentDraft();
                  if (!keepKeyboardOpenRef.current) {
                    setIsInputFocused(false);
                  }
                }}
                onKeyDown={(e) => void handleInputKeyDown(e)}
                className={`flex-1 min-w-0 rounded-2xl border-2 px-3 text-center font-mono font-bold tabular-nums placeholder:text-slate-300 placeholder:font-sans focus:outline-none focus:ring-4 transition-all ${
                  isKeyboardCompact
                    ? 'h-16 text-3xl placeholder:text-lg'
                    : 'h-22 sm:h-24 text-4xl sm:text-5xl placeholder:text-xl'
                } ${
                  meterType === 'electric'
                    ? 'border-amber-400 bg-amber-50/40 text-slate-950 focus:border-amber-600 focus:bg-white focus:ring-amber-500/20'
                    : 'border-sky-400 bg-sky-50/40 text-slate-950 focus:border-sky-700 focus:bg-white focus:ring-sky-600/20'
                }`}
              />

              {meterType === 'electric' && (
                <button
                  type="button"
                  onMouseDown={preventInputBlur}
                  onClick={() => void handleSwitchMeter('water')}
                  className={`${
                    isKeyboardCompact ? 'h-16 w-14' : 'min-h-[84px] w-14 sm:w-16'
                  } rounded-2xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 flex flex-col items-center justify-center gap-0.5 shrink-0 transition-colors active:scale-95`}
                  aria-label="Chuyển sang nhập chỉ số Nước"
                >
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  <span className="text-[11px] font-bold">Nước</span>
                </button>
              )}
            </div>

            {/* Full-mode Reference & Consumption Strip (in compact mode this is already displayed above the input) */}
            {!isKeyboardCompact && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm tabular-nums">
                <span className="text-slate-600">
                  Tháng trước:{' '}
                  <strong className="font-mono text-slate-900">
                    {formatIndexValue(prevValue)}
                  </strong>
                </span>

                <span
                  className={`font-bold ${
                    isNegativeDiff || isAbnormalSpike
                      ? 'text-red-600'
                      : consumption !== null
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                  }`}
                >
                  TT:{' '}
                  <span className="font-mono">
                    {consumption !== null
                      ? `${consumption >= 0 ? '+' : ''}${consumption} ${meterType === 'electric' ? 'kWh' : 'm³'}`
                      : '—'}
                  </span>
                </span>
              </div>
            )}

            {/* Compact secondary line in keyboard mode: other meter + anomaly warning */}
            {isKeyboardCompact && (
              <div className="flex items-center justify-between gap-2 text-xs tabular-nums min-h-[20px]">
                {isNegativeDiff || isAbnormalSpike ? (
                  <span className="inline-flex items-center gap-1 font-bold text-red-600 truncate">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {isNegativeDiff
                        ? 'Nhỏ hơn tháng trước (vẫn lưu được)'
                        : meterType === 'electric'
                          ? 'Điện tăng bất thường (> 500 kWh)'
                          : 'Nước tăng bất thường (> 50 m³)'}
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-500 truncate">
                    {meterType === 'electric'
                      ? `Nước tháng này: ${waterDraft || 'chưa có'}`
                      : `Điện tháng này: ${electricDraft || 'chưa có'}`}
                  </span>
                )}
                <span className="text-slate-400 whitespace-nowrap shrink-0">
                  Vuốt ↔ đổi số
                </span>
              </div>
            )}

            {/* Full-mode Warning Banner */}
            {!isKeyboardCompact && (isNegativeDiff || isAbnormalSpike) && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-red-700"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isNegativeDiff
                    ? 'Cảnh báo: Chỉ số mới nhỏ hơn chỉ số tháng trước (vẫn cho phép lưu).'
                    : meterType === 'electric'
                      ? 'Cảnh báo: Điện tiêu thụ tăng bất thường (> 500 kWh). Vui lòng kiểm tra lại.'
                      : 'Cảnh báo: Nước tiêu thụ tăng bất thường (> 50 m³). Vui lòng kiểm tra lại.'}
                </span>
              </div>
            )}
          </div>

          {/* Optional Room Note (hidden while compact numeric keypad is open so all critical room info fits) */}
          {!isKeyboardCompact && (
            <div>
              <input
                type="text"
                value={noteDraft}
                onChange={(e) => {
                  setNoteDraft(e.target.value);
                  setSaveStatus('idle');
                }}
                onBlur={() => void persistCurrentDraft()}
                placeholder="Ghi chú phòng (tùy chọn: Phòng trống, Hỏng đồng hồ...)"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          {/* Thumb Navigation Buttons — Keep keyboard continuously open on tap! */}
          <div
            className={
              isKeyboardCompact
                ? 'grid grid-cols-12 gap-2 pt-1.5 border-t border-slate-100 shrink-0'
                : 'grid grid-cols-2 gap-3 pt-1'
            }
          >
            <button
              type="button"
              disabled={activeIndex <= 0}
              onMouseDown={preventInputBlur}
              onClick={() => void navigateToIndex(activeIndex - 1, true)}
              className={`${
                isKeyboardCompact ? 'col-span-4 min-h-[46px] text-xs rounded-xl' : 'min-h-[54px] text-sm sm:text-base rounded-2xl'
              } border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-900 font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 whitespace-nowrap`}
            >
              <ArrowUp className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isKeyboardCompact ? 'Trước' : 'Phòng trước'}</span>
            </button>

            {isKeyboardCompact && (
              <button
                type="button"
                onMouseDown={preventInputBlur}
                onClick={() => void handleJumpNextUnrecorded(true)}
                className="col-span-3 min-h-[46px] rounded-xl border border-sky-200 bg-sky-50 text-sky-900 text-xs font-bold flex items-center justify-center gap-1 active:scale-[0.98] whitespace-nowrap"
                title="Nhảy đến phòng chưa ghi tiếp theo"
              >
                <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Chưa ghi</span>
              </button>
            )}

            <button
              type="button"
              disabled={activeIndex >= orderedRooms.length - 1}
              onMouseDown={preventInputBlur}
              onClick={() => void navigateToIndex(activeIndex + 1, true)}
              className={`${
                isKeyboardCompact ? 'col-span-5 min-h-[46px] text-xs rounded-xl' : 'min-h-[54px] text-sm sm:text-base rounded-2xl'
              } bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 whitespace-nowrap`}
            >
              <span>{isKeyboardCompact ? 'Phòng tiếp' : 'Phòng tiếp theo'}</span>
              <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </div>

          {!isKeyboardCompact && (
            <p className="text-center text-xs text-slate-400">
              Mẹo: Nhấn <strong className="text-slate-600">Enter / Next</strong> trên bàn phím để tự động lưu và nhảy ngay sang phòng kế tiếp. Vuốt ngang để đổi Điện / Nước.
            </p>
          )}
        </div>
      )}

      {/* Excel Export & Import Previous Month Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-slate-900">Công cụ Excel Điện Nước</p>
          <p className="text-xs text-slate-500">
            Xuất file .xlsx chuẩn 119 phòng (Thứ tự A) hoặc nạp nhanh chỉ số kỳ trước ({prevBillingMonth}).
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setImportRows([]);
              setImportModalOpen(true);
            }}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>Import chỉ số cũ ({prevBillingMonth})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              exportMonthlyReadingsExcel({
                billingMonth,
                currentReadings,
                previousReadings,
                tenants,
              });
              onNotify(
                'success',
                `Đã xuất file Excel điện nước ${formatBillingMonthShort(billingMonth)}.`
              );
            }}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>Xuất Excel {formatBillingMonthShort(billingMonth)}</span>
          </button>
        </div>
      </div>

      {/* Previous Readings Import Modal */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-prev-title"
        >
          <div className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-slate-100 shrink-0">
              <div>
                <h3 id="import-prev-title" className="text-lg font-bold text-slate-900">
                  Import chỉ số cũ ({formatBillingMonthFull(prevBillingMonth)})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dữ liệu sẽ được lưu làm chỉ số mốc của kỳ {prevBillingMonth} để tự động tính TT.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !importing && setImportModalOpen(false)}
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
                  onClick={() => downloadPreviousReadingsTemplate(prevBillingMonth)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center gap-2"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Tải file Excel mẫu (119 phòng)</span>
                </button>

                <label className="min-h-[44px] px-4 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold flex items-center gap-2 cursor-pointer">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Chọn file Excel (.xlsx)</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => void handleImportFileChange(e)}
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
                      Lỗi: {errorImportCount} dòng
                    </span>
                  </div>

                  <div className="max-h-64 overflow-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Dòng</th>
                          <th className="px-3 py-2 font-semibold">Mã phòng</th>
                          <th className="px-3 py-2 font-semibold text-right">Điện cũ</th>
                          <th className="px-3 py-2 font-semibold text-right">Nước cũ</th>
                          <th className="px-3 py-2 font-semibold">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {importRows.map((row) => (
                          <tr
                            key={`${row.rowIndex}-${row.room_code}`}
                            className={row.error ? 'bg-red-50/80' : ''}
                          >
                            <td className="px-3 py-2 font-mono text-slate-500">{row.rowIndex}</td>
                            <td className="px-3 py-2 font-mono font-bold text-slate-900">
                              {row.room_code || '—'}
                            </td>
                            <td className="px-3 py-2 font-mono text-right">
                              {formatIndexValue(row.electric_index)}
                            </td>
                            <td className="px-3 py-2 font-mono text-right">
                              {formatIndexValue(row.water_index)}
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
                    <span>Đang nạp dữ liệu chỉ số kỳ trước...</span>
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
                onClick={() => setImportModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={importing || validImportRows.length === 0}
                onClick={() => void handleConfirmImportPrev()}
                className="min-h-[44px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
              >
                {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Lưu {validImportRows.length} dòng hợp lệ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
