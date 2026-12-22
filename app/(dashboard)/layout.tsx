'use client';

import { useAuth } from '@/hooks/useAuth';
import { useToastProvider } from '@/hooks/useToast';
import { PermisosProvider } from '@/hooks/usePermisos';
import ToastContainer from '@/components/ToastContainer';
import AppShell from '@/components/AppShell';
import CapturaErrores from '@/components/CapturaErrores';
import { DialogosRaiz } from '@/components/Dialogos';
import AyudaTactil from '@/components/AyudaTactil';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, userName, loading, sinSenal } = useAuth(true);
  const { toasts, removeToast } = useToastProvider();

  if (loading) {
    return (
      <div style={{ height: '100svh', display: 'flex', flexDirection: 'column', gap: 14, padding: 24, alignItems: 'center', justifyContent: 'center', textAlign: 'center', background: 'var(--bg)' }}>
        <div style={{ width: 28, height: 28, border: '2px solid var(--border2)', borderTop: '2px solid var(--y-brand)', borderRadius: '50%' }} className="iv-spin" />
        {sinSenal && <p role="status" style={{ margin: 0, maxWidth: 320, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Sin conexión. Apenas vuelva la señal, sigues donde estabas: no hace falta entrar de nuevo.</p>}
      </div>
    );
  }

  return (
    <PermisosProvider userId={user?.id ?? null}>
      <AppShell userName={userName} userId={user?.id ?? null} onLogout={logout}>{children}</AppShell>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
      <DialogosRaiz />
      <AyudaTactil />
      {user && <CapturaErrores />}
    </PermisosProvider>
  );
}
