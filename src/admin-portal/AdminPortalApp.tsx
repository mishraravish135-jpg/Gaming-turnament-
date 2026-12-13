import React from 'react';
import { RefreshCw } from 'lucide-react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AdminAuthProvider, useAdminAuth } from './AdminAuthContext';
import { AdminLoginPortal } from './AdminLoginPortal';
import { AdminWorkspaceShell } from './AdminWorkspaceShell';

function AdminPortalRouter() {
  const { admin, adminLoading, redirectResolving } = useAdminAuth();

  if (adminLoading || redirectResolving) {
    return (
      <div className="min-h-screen bg-[#0B0B0F] flex items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-xl border border-[#F59E0B]/30 bg-[#121218] px-5 py-4 text-xs text-slate-200 shadow-xl">
          <RefreshCw className="h-4 w-4 text-[#D71920] animate-spin" />
          <span>Verifying BOOYAH ARENA ADMIN session...</span>
        </div>
      </div>
    );
  }

  if (!admin) {
    return (
      <AdminLoginPortal
        onAuthenticated={() => {
          const base = window.location.pathname.startsWith('/admin-portal') ? '/admin-portal/' : '/';
          if (window.location.pathname !== base) {
            window.history.replaceState(null, '', base);
          }
        }}
      />
    );
  }

  return <AdminWorkspaceShell />;
}

export function AdminPortalApp() {
  return (
    <ErrorBoundary>
      <AdminAuthProvider>
        <AdminPortalRouter />
      </AdminAuthProvider>
    </ErrorBoundary>
  );
}
