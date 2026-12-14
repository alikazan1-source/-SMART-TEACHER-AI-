import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { applyAppearanceToDocument, loadAppearanceSettings } from './services/appearanceService';

applyAppearanceToDocument(loadAppearanceSettings());

// Register PWA Service Worker in production only; unregister any stale dev SW so it never intercepts Firestore/API streams
if (import.meta.env.PROD) {
  const updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkUpdate = () => {
        if (document.visibilityState === 'visible') {
          void registration.update().catch(() => undefined);
        }
      };
      window.addEventListener('focus', checkUpdate);
      document.addEventListener('visibilitychange', checkUpdate);
      window.setInterval(checkUpdate, 3 * 60 * 1000);
    },
    onNeedRefresh() {
      window.dispatchEvent(new CustomEvent('smartteacher:pwa-need-refresh', { detail: { updateSW } }));
    },
    onOfflineReady() {
      window.dispatchEvent(new CustomEvent('smartteacher:pwa-offline-ready'));
    },
    onRegisterError(err) {
      console.warn('PWA service worker registration skipped:', err);
    },
  });
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        void reg.unregister();
      });
    })
    .catch(() => {
      // Ignore if SW API is restricted in embedded frame
    });
}

createRoot(document.getElementById('root')!).render(<App />);
