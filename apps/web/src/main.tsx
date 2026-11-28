import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/b612/400.css';
import '@fontsource/b612/700.css';
import './styles.css';
import { App } from './App';

import { hydrate } from './store';

// Restore saved data from IndexedDB first (bounded wait), then start the UI.
Promise.race([hydrate(), new Promise((r) => setTimeout(r, 800))]).finally(() => {
  createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
});

// Offline support (PWA): register the build-generated service worker in production builds only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* e.g. inside a sandboxed iframe */ }); });
}
