import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { initGlobalErrorCapture } from './lib/aiTelemetry.ts';

initGlobalErrorCapture();

if (
  typeof window !== 'undefined' &&
  !window.location.pathname.startsWith('/admin-portal') &&
  !window.location.hostname.toLowerCase().startsWith('admin.')
) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(<App />);
