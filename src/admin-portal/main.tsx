import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AdminPortalApp } from './AdminPortalApp';
import './admin.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const isPathScopedAdmin =
      window.location.pathname === '/admin-portal' ||
      window.location.pathname.startsWith('/admin-portal/');
    const swUrl = isPathScopedAdmin ? '/admin-portal/sw.js' : '/sw.js';
    const swScope = isPathScopedAdmin ? '/admin-portal/' : '/';
    void navigator.serviceWorker
      .register(swUrl, { scope: swScope })
      .catch(() => {
        // Admin SW registration failure is non-fatal in restricted browser modes
      });
  });
}

createRoot(document.getElementById('admin-root')!).render(
  <StrictMode>
    <AdminPortalApp />
  </StrictMode>
);
