import { useEffect, useRef, useState } from 'react';
import { Download, FileText, FileType, Loader2, X } from 'lucide-react';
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
  const [chooserOpen, setChooserOpen] = useState(false);
  const [wordStatus, setWordStatus] = useState<'idle' | 'building' | 'error'>('idle');

  useEffect(
    () =>
      onPdfPreview((req) => {
        setChooserOpen(false);
        setWordStatus('idle');
        setRequest(req);
      }),
    []
  );

  function downloadPdf() {
    if (!request) return;
    request.doc.save(request.filename);
    setChooserOpen(false);
  }

  async function downloadWord() {
    if (!request?.word) return;
    setWordStatus('building');
    try {
      const blob = await request.word.build();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = request.word.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setWordStatus('idle');
      setChooserOpen(false);
    } catch (err) {
      console.error('Word export failed', err);
      setWordStatus('error');
    }
  }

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
      if (e.key !== 'Escape') return;
      if (chooserOpen) setChooserOpen(false);
      else setRequest(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request, chooserOpen]);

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
              onClick={() => (request.word ? setChooserOpen(true) : downloadPdf())}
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

      {chooserOpen && request.word && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => wordStatus !== 'building' && setChooserOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="download-format-title"
            className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="download-format-title" className="text-base font-bold text-zinc-950">
                  Descargar informe
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">¿En qué formato lo quieres?</p>
              </div>
              <button
                type="button"
                onClick={() => setChooserOpen(false)}
                disabled={wordStatus === 'building'}
                className="p-1.5 -m-1 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg disabled:opacity-40"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={downloadPdf}
                disabled={wordStatus === 'building'}
                className="flex flex-col items-center gap-2 p-4 border border-zinc-200 rounded-xl hover:border-red-300 hover:bg-red-50/50 transition-colors disabled:opacity-40"
              >
                <span className="w-11 h-11 rounded-lg bg-red-700 text-white flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </span>
                <span className="text-sm font-semibold text-zinc-900">PDF</span>
                <span className="text-[11px] text-zinc-500 leading-tight text-center">Listo para enviar o imprimir</span>
              </button>
              <button
                type="button"
                onClick={downloadWord}
                disabled={wordStatus === 'building'}
                className="flex flex-col items-center gap-2 p-4 border border-zinc-200 rounded-xl hover:border-blue-300 hover:bg-blue-50/50 transition-colors disabled:opacity-60"
              >
                <span className="w-11 h-11 rounded-lg bg-blue-700 text-white flex items-center justify-center">
                  {wordStatus === 'building' ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileType className="w-5 h-5" />}
                </span>
                <span className="text-sm font-semibold text-zinc-900">Word</span>
                <span className="text-[11px] text-zinc-500 leading-tight text-center">
                  {wordStatus === 'building' ? 'Generando...' : 'Editable (.docx)'}
                </span>
              </button>
            </div>

            {wordStatus === 'error' && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                No se pudo generar el Word. Intenta de nuevo o descarga el PDF.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
