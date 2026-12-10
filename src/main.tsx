import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { PdfPreviewHost } from './components/PdfPreviewHost.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PdfPreviewHost />
  </>
);
