import type { jsPDF } from 'jspdf';

export interface PdfPreviewRequest {
  title: string;
  filename: string;
  doc: jsPDF;
  /** When present, "Descargar" asks for PDF or Word and uses this for the .docx. */
  word?: { filename: string; build: () => Promise<Blob> };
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

let wordAllowed = true;

/** The Cliente profile downloads reports only as PDF; this turns the Word option off for the session. */
export function setWordExportAllowed(allowed: boolean): void {
  wordAllowed = allowed;
}

/** Shows the PDF in the preview modal; falls back to a direct download. */
export function showPdfPreview(req: PdfPreviewRequest): void {
  if (!wordAllowed) req = { ...req, word: undefined };
  if (listener) listener(req);
  else req.doc.save(req.filename);
}
