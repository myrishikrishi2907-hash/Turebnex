import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { applyThemeToDocument, getInitialThemeId } from './utils/themeUtils';

// Ensure theme CSS variables and meta color are synchronized immediately on boot.
applyThemeToDocument(getInitialThemeId());

registerSW({
  immediate: true,
  onRegisterError(err) {
    console.warn('PWA service worker registration skipped:', err);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
