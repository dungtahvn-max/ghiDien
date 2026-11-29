import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminLoginModal } from './components/AdminLoginModal';
import { TenantPortal } from './components/TenantPortal';
import { ToastContainer } from './components/ToastContainer';
import { fetchPublicPortalData, verifyAdminPassword } from './lib/dataService';
import { CANONICAL_ROOMS } from './lib/roomsData';
import type { AppSettings, PublicRoomDirectoryItem, ToastItem, ToastType } from './types';

const ADMIN_SESSION_KEY = 'nhatro_admin_session_pwd_v1';

export default function App() {
  const [view, setView] = useState<'portal' | 'admin'>('portal');
  const [adminPassword, setAdminPassword] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);

  const [portalLoading, setPortalLoading] = useState<boolean>(true);
  const [publicSettings, setPublicSettings] = useState<AppSettings>({
    portal_open: true,
    announcement: '',
    override_month: '',
  });
  const [publicRooms, setPublicRooms] = useState<PublicRoomDirectoryItem[]>(() =>
    CANONICAL_ROOMS.map((r) => ({ ...r, representative_name: null }))
  );

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((type: ToastType, message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadPublicPortal = useCallback(async () => {
    setPortalLoading(true);
    try {
      const data = await fetchPublicPortalData();
      setPublicSettings(data.settings);
      setPublicRooms(data.rooms);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Không thể tải dữ liệu cổng gửi số nước.'
      );
    } finally {
      setPortalLoading(false);
    }
  }, [notify]);

  // Initial load + restore saved admin session if still valid
  useEffect(() => {
    void loadPublicPortal();

    const savedPwd = localStorage.getItem(ADMIN_SESSION_KEY);
    if (savedPwd) {
      verifyAdminPassword(savedPwd)
        .then((ok) => {
          if (ok) {
            setAdminPassword(savedPwd);
          } else {
            localStorage.removeItem(ADMIN_SESSION_KEY);
          }
        })
        .catch(() => {
          // Keep stored password offline so landlord can still work on cached session
          setAdminPassword(savedPwd);
        });
    }
  }, [loadPublicPortal]);

  const handleOpenAdmin = () => {
    if (adminPassword) {
      setView('admin');
    } else {
      setLoginModalOpen(true);
    }
  };

  const handleLoginSuccess = (pwd: string) => {
    localStorage.setItem(ADMIN_SESSION_KEY, pwd);
    setAdminPassword(pwd);
    setLoginModalOpen(false);
    setView('admin');
    notify('success', 'Đăng nhập quản trị thành công.');
  };

  const handlePasswordChanged = (newPwd: string) => {
    localStorage.setItem(ADMIN_SESSION_KEY, newPwd);
    setAdminPassword(newPwd);
  };

  const handleLogout = () => {
    localStorage.removeItem(ADMIN_SESSION_KEY);
    setAdminPassword(null);
    setView('portal');
    void loadPublicPortal();
    notify('info', 'Đã đăng xuất khỏi trang quản trị.');
  };

  const handleBackToPortal = () => {
    setView('portal');
    void loadPublicPortal();
  };

  return (
    <>
      {view === 'admin' && adminPassword ? (
        <AdminDashboard
          adminPassword={adminPassword}
          initialSettings={publicSettings}
          onPasswordChanged={handlePasswordChanged}
          onBackToPortal={handleBackToPortal}
          onLogout={handleLogout}
          onNotify={notify}
        />
      ) : (
        <TenantPortal
          loading={portalLoading}
          settings={publicSettings}
          rooms={publicRooms}
          isAdminLoggedIn={Boolean(adminPassword)}
          onOpenAdmin={handleOpenAdmin}
          onNotify={notify}
        />
      )}

      <AdminLoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onSuccess={handleLoginSuccess}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
