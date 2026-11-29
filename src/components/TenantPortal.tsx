import {
  AlertCircle,
  CheckCircle2,
  Droplets,
  KeyRound,
  Loader2,
  Lock,
  Megaphone,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ZONE_OPTIONS,
  formatDateTimeFull,
  formatRoomDisplayName,
  formatRoomDropdownLabel,
  getEffectiveBillingMonth,
  getMonthNumber,
  parseNonNegativeNumber,
} from '../lib/roomsData';
import { submitPublicWaterReading } from '../lib/dataService';
import type {
  AppSettings,
  PublicRoomDirectoryItem,
  WaterSubmissionTemp,
  ZoneName,
} from '../types';

interface TenantPortalProps {
  loading: boolean;
  settings: AppSettings;
  rooms: PublicRoomDirectoryItem[];
  isAdminLoggedIn: boolean;
  onOpenAdmin: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

export function TenantPortal({
  loading,
  settings,
  rooms,
  isAdminLoggedIn,
  onOpenAdmin,
  onNotify,
}: TenantPortalProps) {
  const [selectedZone, setSelectedZone] = useState<ZoneName>('Dãy trước');
  const [selectedRoomCode, setSelectedRoomCode] = useState<string>('');
  const [waterInput, setWaterInput] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string>('');
  const [lastReceipt, setLastReceipt] = useState<{
    submission: WaterSubmissionTemp;
    roomLabel: string;
    zoneLabel: string;
  } | null>(null);

  const effectiveBillingMonth = useMemo(
    () => getEffectiveBillingMonth(settings.override_month),
    [settings.override_month]
  );
  const monthNumber = getMonthNumber(effectiveBillingMonth);

  const filteredRooms = useMemo(
    () =>
      rooms
        .filter((r) => r.zone === selectedZone)
        .sort((a, b) => a.sort_order_a - b.sort_order_a),
    [rooms, selectedZone]
  );

  // Auto-select N001 when "Nhà ở" is selected, otherwise clear invalid selection on zone change
  useEffect(() => {
    if (selectedZone === 'Nhà ở') {
      const house = filteredRooms[0];
      setSelectedRoomCode(house ? house.room_code : 'N001');
    } else if (!filteredRooms.some((r) => r.room_code === selectedRoomCode)) {
      setSelectedRoomCode('');
    }
  }, [selectedZone, filteredRooms, selectedRoomCode]);

  const selectedRoomObj = useMemo(
    () => rooms.find((r) => r.room_code === selectedRoomCode) ?? null,
    [rooms, selectedRoomCode]
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError('');

    if (!selectedRoomCode) {
      setValidationError('Vui lòng chọn phòng của bạn.');
      return;
    }

    const parsedWater = parseNonNegativeNumber(waterInput);
    if (parsedWater === null) {
      setValidationError('Vui lòng nhập chỉ số nước là số không âm hợp lệ (ví dụ: 125 hoặc 125.5).');
      return;
    }

    setSubmitting(true);
    try {
      const saved = await submitPublicWaterReading(
        effectiveBillingMonth,
        selectedRoomCode,
        parsedWater
      );

      const roomLabel = selectedRoomObj
        ? formatRoomDropdownLabel(selectedRoomObj, selectedRoomObj.representative_name)
        : selectedRoomCode;

      setLastReceipt({
        submission: saved,
        roomLabel,
        zoneLabel: selectedRoomObj?.zone ?? selectedZone,
      });
      setWaterInput('');
      onNotify('success', 'Đã gửi chỉ số nước thành công!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Có lỗi xảy ra khi gửi chỉ số nước.';
      setValidationError(msg);
      onNotify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Compact Sticky Mobile Top Bar (<= 56px) */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-sky-700 text-white flex items-center justify-center shrink-0">
              <Droplets className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              Nhà Trọ · Điện Nước
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-950 flex items-center justify-center gap-2 text-sm font-semibold transition-colors shrink-0 whitespace-nowrap"
            aria-label={isAdminLoggedIn ? 'Vào trang quản trị' : 'Đăng nhập quản trị'}
            title={isAdminLoggedIn ? 'Vào trang quản trị' : 'Đăng nhập quản trị'}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isAdminLoggedIn ? 'Trang quản trị' : 'Quản trị'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Responsive Content Canvas */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Column: Prominent Title, Announcement & Instructions */}
          <div className="lg:col-span-5 space-y-5">
            <div>
              <p className="text-xs font-semibold text-sky-700 tracking-wide mb-1.5 tabular-nums">
                Kỳ ghi số {effectiveBillingMonth}
              </p>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 text-balance leading-tight">
                Gửi số nước tháng {monthNumber}
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
                Chọn đúng dãy, số phòng và nhập chỉ số đang hiển thị trên đồng hồ nước của phòng bạn.
              </p>
            </div>

            {settings.announcement.trim() !== '' && (
              <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <Megaphone className="h-5 w-5 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs font-bold text-sky-900">Thông báo từ chủ trọ</p>
                    <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                      {settings.announcement}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="hidden lg:block pt-2 border-t border-slate-200 space-y-2.5 text-sm text-slate-600">
              <p className="font-semibold text-slate-900">Hướng dẫn nhanh</p>
              <p>1. Chọn đúng khu vực phòng trọ (Dãy trước, Dãy sau, Ki-ốt hoặc Nhà ở).</p>
              <p>2. Đối chiếu số phòng và tên người đại diện trong danh sách.</p>
              <p>3. Nhập đúng phần số nguyên hiển thị trên mặt đồng hồ nước và bấm gửi.</p>
            </div>
          </div>

          {/* Right Column: Interactive Submission Card */}
          <div className="lg:col-span-7">
            {loading ? (
              <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 space-y-5 animate-pulse">
                <div className="h-5 w-40 bg-slate-200 rounded" />
                <div className="grid grid-cols-2 gap-3">
                  <div className="h-14 bg-slate-100 rounded-xl" />
                  <div className="h-14 bg-slate-100 rounded-xl" />
                  <div className="h-14 bg-slate-100 rounded-xl" />
                  <div className="h-14 bg-slate-100 rounded-xl" />
                </div>
                <div className="h-12 bg-slate-100 rounded-xl" />
                <div className="h-20 bg-slate-100 rounded-xl" />
                <div className="h-13 bg-slate-200 rounded-xl" />
              </div>
            ) : !settings.portal_open ? (
              <div className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 text-center space-y-4">
                <div className="mx-auto h-14 w-14 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Lock className="h-7 w-7" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl font-bold text-slate-900">
                    Cổng gửi số nước đang tạm khóa
                  </h2>
                  <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                    Chủ trọ đã chốt hoặc tạm đóng cổng nhận chỉ số nước tháng {monthNumber}. Nếu bạn cần báo lại chỉ số, vui lòng liên hệ trực tiếp chủ trọ.
                  </p>
                </div>
              </div>
            ) : lastReceipt ? (
              <div className="rounded-2xl bg-white border border-emerald-200 p-6 sm:p-8 space-y-6">
                <div className="flex items-start gap-4">
                  <div className="h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold text-slate-950">
                      Đã ghi nhận chỉ số nước
                    </h2>
                    <p className="text-sm text-slate-600">
                      Cảm ơn bạn! Chủ trọ sẽ kiểm tra và đối chiếu vào bảng tổng hợp tháng {monthNumber}.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 divide-y divide-slate-200 text-sm">
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-slate-500">Khu vực</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {lastReceipt.zoneLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-slate-500">Phòng</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {lastReceipt.roomLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-slate-500">Chỉ số nước đã gửi</span>
                    <span className="font-mono text-2xl font-bold text-sky-700 tabular-nums">
                      {lastReceipt.submission.water_index}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-slate-500">Thời gian gửi</span>
                    <span className="font-mono text-xs sm:text-sm font-medium text-slate-700 tabular-nums text-right">
                      {formatDateTimeFull(lastReceipt.submission.submitted_at)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setLastReceipt(null)}
                  className="w-full min-h-[50px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Gửi lại hoặc gửi cho phòng khác</span>
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-7 space-y-6"
                noValidate
              >
                {/* Step 1: Select Zone */}
                <fieldset className="space-y-2.5">
                  <legend className="text-sm font-bold text-slate-900">
                    Bước 1. Chọn dãy / khu vực
                  </legend>
                  <div className="grid grid-cols-2 gap-2.5">
                    {ZONE_OPTIONS.map((z) => {
                      const active = selectedZone === z.value;
                      return (
                        <button
                          key={z.value}
                          type="button"
                          onClick={() => {
                            setSelectedZone(z.value);
                            setValidationError('');
                          }}
                          className={`min-h-[58px] px-3.5 py-2.5 rounded-xl border text-left transition-all flex flex-col justify-center ${
                            active
                              ? 'border-sky-700 bg-sky-50 text-sky-950 ring-2 ring-sky-700/20'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span className="text-sm font-bold leading-snug">{z.label}</span>
                          <span className="text-xs text-slate-500 mt-0.5">{z.countLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                {/* Step 2: Select Room */}
                <div className="space-y-2">
                  <label
                    htmlFor="tenant-room-select"
                    className="block text-sm font-bold text-slate-900"
                  >
                    Bước 2. Chọn phòng
                  </label>
                  <select
                    id="tenant-room-select"
                    value={selectedRoomCode}
                    onChange={(e) => {
                      setSelectedRoomCode(e.target.value);
                      setValidationError('');
                    }}
                    className="w-full min-h-[52px] rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-4 focus:ring-sky-600/15"
                  >
                    {selectedZone !== 'Nhà ở' && (
                      <option value="">-- Chọn số phòng --</option>
                    )}
                    {filteredRooms.map((room) => (
                      <option key={room.room_code} value={room.room_code}>
                        {formatRoomDropdownLabel(room, room.representative_name)}
                      </option>
                    ))}
                  </select>
                  {selectedRoomObj && (
                    <p className="text-xs text-slate-500 tabular-nums">
                      Đã chọn: {selectedRoomObj.zone} · {formatRoomDisplayName(selectedRoomObj)} (
                      {selectedRoomObj.room_code})
                      {selectedRoomObj.representative_name
                        ? ` · Đại diện: ${selectedRoomObj.representative_name}`
                        : ''}
                    </p>
                  )}
                </div>

                {/* Step 3: Large Water Index Input */}
                <div className="space-y-2">
                  <label
                    htmlFor="tenant-water-input"
                    className="block text-sm font-bold text-slate-900"
                  >
                    Bước 3. Nhập chỉ số nước (m³)
                  </label>
                  <input
                    id="tenant-water-input"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Ví dụ: 1245"
                    value={waterInput}
                    onChange={(e) => {
                      const next = e.target.value.replace(/[^\d.,\s]/g, '');
                      setWaterInput(next);
                      setValidationError('');
                    }}
                    className="w-full h-20 rounded-2xl border-2 border-slate-300 bg-slate-50/70 px-4 text-center font-mono text-4xl font-bold text-slate-950 tabular-nums placeholder:text-slate-300 placeholder:text-2xl placeholder:font-sans focus:border-sky-700 focus:bg-white focus:outline-none focus:ring-4 focus:ring-sky-700/15 transition-all"
                  />
                  <p className="text-xs text-slate-500">
                    Nếu gửi nhầm, bạn có thể gửi lại — hệ thống sẽ lưu mốc thời gian để chủ trọ chọn bản ghi chuẩn nhất.
                  </p>
                </div>

                {validationError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
                  >
                    <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
                    <span>{validationError}</span>
                  </div>
                )}

                {/* Step 4: Submit CTA */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[54px] rounded-xl bg-sky-700 hover:bg-sky-800 active:scale-[0.99] text-white text-base font-bold flex items-center justify-center gap-2.5 shadow-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      <span>Đang gửi chỉ số...</span>
                    </>
                  ) : (
                    <span>Gửi chỉ số nước</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
