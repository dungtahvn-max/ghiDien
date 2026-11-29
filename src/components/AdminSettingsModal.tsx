import { Loader2, Save, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { getEffectiveBillingMonth } from '../lib/roomsData';
import type { AppSettings } from '../types';

interface AdminSettingsModalProps {
  open: boolean;
  settings: AppSettings;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    portal_open: boolean;
    announcement: string;
    override_month: string;
    new_password?: string;
  }) => Promise<void>;
}

export function AdminSettingsModal({
  open,
  settings,
  saving,
  onClose,
  onSave,
}: AdminSettingsModalProps) {
  const [portalOpen, setPortalOpen] = useState(settings.portal_open);
  const [announcement, setAnnouncement] = useState(settings.announcement);
  const [overrideMonth, setOverrideMonth] = useState(settings.override_month);
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (open) {
      setPortalOpen(settings.portal_open);
      setAnnouncement(settings.announcement);
      setOverrideMonth(settings.override_month);
      setNewPassword('');
    }
  }, [open, settings]);

  if (!open) return null;

  const autoPreviewMonth = getEffectiveBillingMonth(overrideMonth);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSave({
      portal_open: portalOpen,
      announcement: announcement.trim(),
      override_month: overrideMonth.trim(),
      new_password: newPassword.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-slate-100 shrink-0">
          <h2 id="settings-modal-title" className="text-lg font-bold text-slate-900">
            Cài đặt cổng gửi số & thông báo
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-5">
          {/* Portal Open/Close Toggle */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 bg-slate-50/70">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900">
                Cổng gửi số nước cho người thuê
              </p>
              <p className="text-xs text-slate-600">
                {portalOpen
                  ? 'Đang mở — Người thuê có thể gửi chỉ số nước.'
                  : 'Đang khóa — Người thuê sẽ thấy thông báo tạm khóa.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={portalOpen}
              onClick={() => setPortalOpen((prev) => !prev)}
              className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                portalOpen ? 'bg-sky-700' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                  portalOpen ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Announcement Editor */}
          <div className="space-y-1.5">
            <label
              htmlFor="settings-announcement"
              className="block text-sm font-bold text-slate-900"
            >
              Thông báo chung trên trang người thuê
            </label>
            <textarea
              id="settings-announcement"
              rows={3}
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              placeholder="Nhập nhắc nhở gửi số nước, lịch thu tiền... (để trống nếu không hiện)"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-700/15"
            />
          </div>

          {/* Override Billing Month (for day 11..27) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="settings-override-month"
                className="block text-sm font-bold text-slate-900"
              >
                Kỳ tháng cấu hình (áp dụng ngày 11–27)
              </label>
              {overrideMonth && (
                <button
                  type="button"
                  onClick={() => setOverrideMonth('')}
                  className="text-xs font-semibold text-sky-700 hover:underline"
                >
                  Đặt về tự động
                </button>
              )}
            </div>
            <input
              id="settings-override-month"
              type="month"
              value={overrideMonth}
              onChange={(e) => setOverrideMonth(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-700/15"
            />
            <p className="text-xs text-slate-500">
              Quy tắc tự động: Ngày 28–31 lấy tháng hiện tại; Ngày 1–10 lấy tháng trước; Ngày 11–27 lấy tháng hiện tại hoặc kỳ tháng bạn chọn ở đây. Kỳ đang áp dụng cho trang công khai:{' '}
              <span className="font-mono font-semibold text-slate-800">{autoPreviewMonth}</span>.
            </p>
          </div>

          {/* Optional Change Admin Password */}
          <div className="space-y-1.5 pt-2 border-t border-slate-100">
            <label
              htmlFor="settings-new-password"
              className="block text-sm font-bold text-slate-900"
            >
              Đổi mật khẩu Admin (tùy chọn)
            </label>
            <input
              id="settings-new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Để trống nếu giữ nguyên mật khẩu hiện tại"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-700/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[46px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[46px] px-5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>Lưu cài đặt</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
