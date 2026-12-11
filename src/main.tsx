import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { PdfPreviewHost } from './components/PdfPreviewHost.tsx';
import { UpdateNotice } from './components/UpdateNotice.tsx';
import './index.css';

// A phone that kept an older version open asks for files of that version, which no
// longer exist after a new deploy ("text/html is not a valid JavaScript MIME type").
// Reload once to pick up the current version instead of showing the error.
window.addEventListener('vite:preloadError', (event) => {
  const KEY = 'seimco_reloaded_for_update';
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last < 30000) return; // already tried: let the error show
  event.preventDefault();
  sessionStorage.setItem(KEY, String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PdfPreviewHost />
    <UpdateNotice />
  </>
);
