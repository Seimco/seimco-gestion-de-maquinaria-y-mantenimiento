import type { jsPDF } from 'jspdf';

export interface PdfPreviewRequest {
  title: string;
  filename: string;
  doc: jsPDF;
}

type Listener = (req: PdfPreviewRequest) => void;
let listener: Listener | null = null;

/** Registered by <PdfPreviewHost/>; returns an unsubscribe function. */
export function onPdfPreview(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

/** Shows the PDF in the preview modal; falls back to a direct download. */
export function showPdfPreview(req: PdfPreviewRequest): void {
  if (listener) listener(req);
  else req.doc.save(req.filename);
}
