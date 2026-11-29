import { AlertCircle, KeyRound, Loader2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { verifyAdminPassword } from '../lib/dataService';

interface AdminLoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (password: string) => void;
}

export function AdminLoginModal({ open, onClose, onSuccess }: AdminLoginModalProps) {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!password.trim()) {
      setError('Vui lòng nhập mật khẩu quản trị.');
      return;
    }

    setLoading(true);
    try {
      const ok = await verifyAdminPassword(password.trim());
      if (!ok) {
        setError('Mật khẩu không chính xác. Vui lòng thử lại.');
        return;
      }
      const validPassword = password.trim();
      setPassword('');
      onSuccess(validPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xác thực mật khẩu.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
    >
      <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 id="admin-login-title" className="text-lg font-bold text-slate-900">
              Đăng nhập Quản trị
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-password-input"
              className="block text-sm font-semibold text-slate-700"
            >
              Mật khẩu chủ trọ
            </label>
            <input
              id="admin-password-input"
              type="password"
              inputMode="numeric"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError('');
              }}
              placeholder="Nhập mật khẩu (mặc định: 1235)"
              className="w-full min-h-[50px] rounded-xl border border-slate-300 px-4 text-center font-mono text-xl tracking-widest text-slate-950 focus:border-sky-700 focus:outline-none focus:ring-4 focus:ring-sky-700/15"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[50px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Vào bảng điều khiển</span>
          </button>
        </form>
      </div>
    </div>
  );
}
