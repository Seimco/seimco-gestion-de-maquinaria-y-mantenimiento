import { useEffect, useRef, useState } from 'react';
import { Download, FileText, Loader2, X } from 'lucide-react';
import { onPdfPreview, PdfPreviewRequest } from '../lib/pdfPreview.ts';

/**
 * Global PDF preview modal. Any call to showPdfPreview() opens it.
 * Pages are rendered with pdf.js onto canvases, so the preview works the same
 * on desktop and mobile browsers (iOS Safari only shows page 1 in an iframe).
 */
export function PdfPreviewHost() {
  const [request, setRequest] = useState<PdfPreviewRequest | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const pagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => onPdfPreview((req) => setRequest(req)), []);

  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    setStatus('loading');
    const container = pagesRef.current;
    if (container) container.innerHTML = '';

    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
        const data = request.doc.output('arraybuffer');
        const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
        const width = Math.min((container?.clientWidth || 800) - 2, 900);
        const dpr = window.devicePixelRatio || 1;
        for (let n = 1; n <= pdf.numPages; n++) {
          if (cancelled || !container) return;
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: (width / base.width) * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = `${viewport.width / dpr}px`;
          canvas.className = 'block mx-auto bg-white shadow-md rounded-sm max-w-full h-auto';
          container.appendChild(canvas);
          await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
          if (n === 1 && !cancelled) setStatus('ready');
        }
      } catch (err) {
        console.error('PDF preview failed', err);
        if (!cancelled) setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRequest(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);

  if (!request) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-0 sm:p-4">
      <div className="w-full h-full sm:h-[92vh] sm:max-w-4xl bg-zinc-100 sm:rounded-xl overflow-hidden flex flex-col shadow-2xl">
        <div className="px-4 py-3 bg-white border-b border-zinc-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-red-700 shrink-0" />
            <h2 className="text-sm font-bold text-zinc-950 truncate">{request.title}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => request.doc.save(request.filename)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800"
            >
              <Download className="w-4 h-4" />
              Descargar
            </button>
            <button
              type="button"
              onClick={() => setRequest(null)}
              className="p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg"
              aria-label="Cerrar vista previa"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-6">
          {status === 'loading' && (
            <div className="py-16 flex flex-col items-center gap-2 text-sm text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin text-red-700" />
              Generando vista previa...
            </div>
          )}
          {status === 'error' && (
            <div className="py-16 text-center text-sm text-zinc-600">
              No se pudo mostrar la vista previa. Puede descargar el PDF con el botón de arriba.
            </div>
          )}
          <div ref={pagesRef} className="space-y-4" />
        </div>
      </div>
    </div>
  );
}
