import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  Gauge,
  Lock,
  LockOpen,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  batchInsertTenants,
  batchUpsertReadings,
  commitWaterSubmissions,
  deleteTenantRecord,
  enqueuePendingReading,
  fetchAdminDashboardBundle,
  flushPendingReadingQueue,
  getPendingReadingQueue,
  saveTenantRecord,
  setRoomRepresentative,
  updateAdminSettings,
  upsertSingleReading,
} from '../lib/dataService';
import {
  formatBillingMonthFull,
  getEffectiveBillingMonth,
  getNextBillingMonth,
  getPreviousBillingMonth,
} from '../lib/roomsData';
import type {
  AdminDashboardBundle,
  AdminTab,
  AppSettings,
  MonthlyReading,
} from '../types';
import { AdminSettingsModal } from './AdminSettingsModal';
import { AdminTabApprove } from './AdminTabApprove';
import { AdminTabRecord } from './AdminTabRecord';
import { AdminTabTenants } from './AdminTabTenants';

interface AdminDashboardProps {
  adminPassword: string;
  initialSettings: AppSettings;
  onPasswordChanged: (newPassword: string) => void;
  onBackToPortal: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

export function AdminDashboard({
  adminPassword,
  initialSettings,
  onPasswordChanged,
  onBackToPortal,
  onLogout,
  onNotify,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('approve');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [billingMonth, setBillingMonth] = useState<string>(() =>
    getEffectiveBillingMonth(initialSettings.override_month)
  );
  const [bundle, setBundle] = useState<AdminDashboardBundle>({
    settings: initialSettings,
    temp_submissions: [],
    current_readings: [],
    previous_readings: [],
    tenants: [],
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [togglingPortal, setTogglingPortal] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => getPendingReadingQueue().length
  );

  const loadDashboard = useCallback(
    async (monthToLoad: string, showSpinner = true) => {
      if (showSpinner) setLoading(true);
      else setRefreshing(true);
      try {
        const data = await fetchAdminDashboardBundle(adminPassword, monthToLoad);

        // Merge any unsynced offline readings for this month into local view
        const queue = getPendingReadingQueue().filter(
          (q) => q.billing_month === monthToLoad
        );
        if (queue.length > 0) {
          const map = new Map(data.current_readings.map((r) => [r.room_code, r]));
          for (const q of queue) {
            map.set(q.room_code, {
              billing_month: q.billing_month,
              room_code: q.room_code,
              electric_index: q.electric_index,
              water_index: q.water_index,
              note: q.note,
              updated_at: q.queued_at,
            });
          }
          data.current_readings = Array.from(map.values());
        }

        setBundle(data);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị.';
        onNotify('error', msg);
        if (msg.toLowerCase().includes('mật khẩu')) {
          onLogout();
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [adminPassword, onNotify, onLogout]
  );

  useEffect(() => {
    void loadDashboard(billingMonth, true);
  }, [billingMonth, loadDashboard]);

  // Close sidebar on Escape key
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  const handleSyncQueue = useCallback(async () => {
    const queue = getPendingReadingQueue();
    if (queue.length === 0) {
      setPendingSyncCount(0);
      return;
    }
    const { syncedCount, remaining } = await flushPendingReadingQueue(adminPassword);
    setPendingSyncCount(remaining.length);
    if (syncedCount > 0) {
      onNotify('success', `Đã tự động đồng bộ ${syncedCount} bản ghi lưu tạm lên máy chủ.`);
      await loadDashboard(billingMonth, false);
    } else if (remaining.length > 0) {
      onNotify('warning', `Vẫn còn ${remaining.length} bản ghi chưa thể đồng bộ.`);
    }
  }, [adminPassword, billingMonth, loadDashboard, onNotify]);

  // Listen for browser online/offline transitions
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void handleSyncQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
      onNotify(
        'warning',
        'Mất kết nối mạng — Chỉ số ghi mới sẽ được lưu tạm và tự đồng bộ khi có mạng lại.'
      );
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncQueue, onNotify]);

  const handleQuickTogglePortal = async () => {
    setTogglingPortal(true);
    try {
      const nextOpen = !bundle.settings.portal_open;
      await updateAdminSettings(adminPassword, {
        portal_open: nextOpen,
        announcement: bundle.settings.announcement,
        override_month: bundle.settings.override_month,
      });
      setBundle((prev) => ({
        ...prev,
        settings: { ...prev.settings, portal_open: nextOpen },
      }));
      onNotify(
        'success',
        nextOpen
          ? 'Đã MỞ cổng gửi chỉ số nước cho người thuê.'
          : 'Đã KHÓA cổng gửi chỉ số nước của người thuê.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể đổi trạng thái cổng.');
    } finally {
      setTogglingPortal(false);
    }
  };

  const handleSaveSettings = async (payload: {
    portal_open: boolean;
    announcement: string;
    override_month: string;
    new_password?: string;
  }) => {
    setSavingSettings(true);
    try {
      await updateAdminSettings(adminPassword, payload);
      if (payload.new_password) {
        onPasswordChanged(payload.new_password);
      }
      setBundle((prev) => ({
        ...prev,
        settings: {
          portal_open: payload.portal_open,
          announcement: payload.announcement,
          override_month: payload.override_month,
        },
      }));
      setSettingsOpen(false);
      onNotify('success', 'Đã lưu cài đặt hệ thống.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi lưu cài đặt.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCommitWater = async (
    items: Array<{ room_code: string; water_index: number }>
  ) => {
    await commitWaterSubmissions(adminPassword, billingMonth, items);
    await loadDashboard(billingMonth, false);
  };

  const handleSaveReading = async (payload: {
    room_code: string;
    electric_index: number | null;
    water_index: number | null;
    note: string | null;
  }): Promise<'saved' | 'queued'> => {
    const optimisticReading: MonthlyReading = {
      billing_month: billingMonth,
      room_code: payload.room_code,
      electric_index: payload.electric_index,
      water_index: payload.water_index,
      note: payload.note,
      updated_at: new Date().toISOString(),
    };

    // Immediately reflect in local UI state
    setBundle((prev) => {
      const exists = prev.current_readings.some((r) => r.room_code === payload.room_code);
      const nextReadings = exists
        ? prev.current_readings.map((r) =>
            r.room_code === payload.room_code ? optimisticReading : r
          )
        : [...prev.current_readings, optimisticReading];
      return { ...prev, current_readings: nextReadings };
    });

    if (!navigator.onLine) {
      const nextQ = enqueuePendingReading({
        billing_month: billingMonth,
        ...payload,
      });
      setPendingSyncCount(nextQ.length);
      return 'queued';
    }

    try {
      await upsertSingleReading(adminPassword, {
        billing_month: billingMonth,
        ...payload,
      });
      return 'saved';
    } catch {
      const nextQ = enqueuePendingReading({
        billing_month: billingMonth,
        ...payload,
      });
      setPendingSyncCount(nextQ.length);
      onNotify('warning', 'Kết nối không ổn định — Đã lưu tạm chỉ số vào bộ nhớ máy.');
      return 'queued';
    }
  };

  const handleImportPreviousReadings = async (
    prevMonth: string,
    items: Array<{ room_code: string; electric_index: number | null; water_index: number | null }>
  ) => {
    await batchUpsertReadings(adminPassword, prevMonth, items);
    await loadDashboard(billingMonth, false);
  };

  const handleSaveTenant = async (tenant: {
    id?: string;
    room_code: string;
    full_name: string | null;
    cccd: string | null;
    dob: string | null;
    gender: string | null;
    phone: string | null;
    move_in_date: string | null;
    is_representative: boolean;
  }) => {
    await saveTenantRecord(adminPassword, tenant);
    await loadDashboard(billingMonth, false);
  };

  const handleDeleteTenant = async (tenantId: string) => {
    await deleteTenantRecord(adminPassword, tenantId);
    await loadDashboard(billingMonth, false);
  };

  const handleSetRepresentative = async (roomCode: string, tenantId: string) => {
    await setRoomRepresentative(adminPassword, roomCode, tenantId);
    await loadDashboard(billingMonth, false);
  };

  const handleBatchInsertTenants = async (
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
  ) => {
    await batchInsertTenants(adminPassword, rows);
    await loadDashboard(billingMonth, false);
  };

  const pendingApproveCount = new Set(bundle.temp_submissions.map((s) => s.room_code)).size;

  const activeTabTitle =
    activeTab === 'approve'
      ? 'Duyệt & đổ số nước'
      : activeTab === 'record'
        ? 'Ghi điện nước'
        : 'Quản lý người ở trọ';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Single Floating Menu Icon Trigger when Sidebar is hidden */}
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        aria-label="Mở menu quản trị"
        title="Mở menu quản trị"
        className="fixed top-3 left-3 z-30 h-11 w-11 rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-sm text-slate-800 hover:bg-slate-100 hover:text-slate-950 active:scale-95 flex items-center justify-center transition-all"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      {/* Collapsible Slide-Over Sidebar Drawer */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu quản trị"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />

          {/* Sidebar Panel */}
          <aside className="relative z-10 w-76 max-w-[86vw] h-full bg-white border-r border-slate-200 shadow-2xl flex flex-col">
            {/* Sidebar Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100 shrink-0">
              <div className="min-w-0">
                <p className="text-base font-extrabold tracking-tight text-slate-950 truncate">
                  Quản trị Nhà Trọ
                </p>
                <p className="text-xs font-medium text-slate-500 tabular-nums">
                  {formatBillingMonthFull(billingMonth)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="min-h-[44px] min-w-[44px] -mr-1.5 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                aria-label="Đóng menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Sidebar Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
              {/* Section 1: 3 Primary Tabs */}
              <nav className="space-y-1" aria-label="Phân khu quản trị">
                <p className="px-2.5 pb-1 text-xs font-semibold text-slate-400">
                  Chức năng chính
                </p>
                {(
                  [
                    {
                      id: 'approve' as const,
                      label: 'Duyệt nước',
                      sub: pendingApproveCount > 0 ? `${pendingApproveCount} phòng chờ` : '119 phòng',
                      Icon: ClipboardCheck,
                    },
                    {
                      id: 'record' as const,
                      label: 'Ghi điện nước',
                      sub: 'Đi bộ ghi số nhanh',
                      Icon: Gauge,
                    },
                    {
                      id: 'tenants' as const,
                      label: 'Người ở trọ',
                      sub: `${bundle.tenants.length} nhân khẩu`,
                      Icon: Users,
                    },
                  ]
                ).map(({ id, label, sub, Icon }) => {
                  const active = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setActiveTab(id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full min-h-[50px] px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
                      }`}
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold leading-tight truncate">{label}</p>
                        <p
                          className={`text-xs mt-0.5 truncate tabular-nums ${
                            active ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {sub}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </nav>

              {/* Section 2: Billing Month Switcher */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <p className="px-1 text-xs font-semibold text-slate-400">Kỳ tháng đang xem</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setBillingMonth((m) => getPreviousBillingMonth(m))}
                    className="min-h-[42px] min-w-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 shrink-0"
                    aria-label="Tháng trước"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <input
                    type="month"
                    aria-label="Chọn kỳ tháng"
                    value={billingMonth}
                    onChange={(e) => {
                      if (e.target.value) setBillingMonth(e.target.value);
                    }}
                    className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-mono font-bold text-slate-950 focus:border-sky-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setBillingMonth((m) => getNextBillingMonth(m))}
                    className="min-h-[42px] min-w-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 shrink-0"
                    aria-label="Tháng sau"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => {
                    void loadDashboard(billingMonth, false);
                    setSidebarOpen(false);
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>Tải lại dữ liệu</span>
                </button>
              </div>

              {/* Section 3: Portal Lock/Unlock & Settings */}
              <div className="pt-4 border-t border-slate-100 space-y-2">
                <p className="px-1 text-xs font-semibold text-slate-400">
                  Cổng người thuê & Hệ thống
                </p>

                <button
                  type="button"
                  disabled={togglingPortal}
                  onClick={() => void handleQuickTogglePortal()}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border text-sm font-bold flex items-center gap-2.5 transition-colors disabled:opacity-55 ${
                    bundle.settings.portal_open
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                  }`}
                >
                  {bundle.settings.portal_open ? (
                    <>
                      <LockOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Cổng đang mở (Bấm để khóa)</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Cổng đang khóa (Bấm để mở)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-semibold flex items-center gap-2.5 transition-colors"
                >
                  <Settings className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <span>Cài đặt cổng & thông báo</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    onBackToPortal();
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl text-slate-700 hover:bg-slate-100 text-sm font-semibold flex items-center gap-2.5 transition-colors"
                >
                  <ExternalLink className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <span>Xem trang người thuê</span>
                </button>
              </div>
            </div>

            {/* Sidebar Footer: Logout */}
            <div className="p-3.5 border-t border-slate-100 shrink-0 pb-safe">
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  onLogout();
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl text-red-700 hover:bg-red-50 text-sm font-bold flex items-center gap-2.5 transition-colors"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Container (clean spacing around the single Menu icon) */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 pt-3 pb-8 space-y-4">
        {/* Quiet context heading aligned beside the single floating Menu icon */}
        <div className="min-h-[44px] pl-13 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold text-slate-950 truncate leading-tight">
              {activeTabTitle}
            </h1>
            <p className="text-xs text-slate-500 tabular-nums truncate">
              {formatBillingMonthFull(billingMonth)} ·{' '}
              {bundle.settings.portal_open ? 'Cổng gửi nước đang mở' : 'Cổng gửi nước đang khóa'}
            </p>
          </div>
        </div>

        {/* Active Tab Viewport */}
        {loading ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-24 rounded-2xl bg-white border border-slate-200" />
            <div className="h-80 rounded-2xl bg-white border border-slate-200" />
          </div>
        ) : activeTab === 'approve' ? (
          <AdminTabApprove
            billingMonth={billingMonth}
            tempSubmissions={bundle.temp_submissions}
            currentReadings={bundle.current_readings}
            previousReadings={bundle.previous_readings}
            tenants={bundle.tenants}
            onCommit={handleCommitWater}
            onNotify={onNotify}
          />
        ) : activeTab === 'record' ? (
          <AdminTabRecord
            billingMonth={billingMonth}
            currentReadings={bundle.current_readings}
            previousReadings={bundle.previous_readings}
            tenants={bundle.tenants}
            pendingSyncCount={pendingSyncCount}
            isOnline={isOnline}
            onSaveReading={handleSaveReading}
            onImportPreviousReadings={handleImportPreviousReadings}
            onManualSyncQueue={handleSyncQueue}
            onNotify={onNotify}
          />
        ) : (
          <AdminTabTenants
            tenants={bundle.tenants}
            onSaveTenant={handleSaveTenant}
            onDeleteTenant={handleDeleteTenant}
            onSetRepresentative={handleSetRepresentative}
            onBatchInsertTenants={handleBatchInsertTenants}
            onNotify={onNotify}
          />
        )}
      </main>

      {/* Settings Modal */}
      <AdminSettingsModal
        open={settingsOpen}
        settings={bundle.settings}
        saving={savingSettings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />
    </div>
  );
}
