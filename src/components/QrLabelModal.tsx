import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, FileText, X } from 'lucide-react';
import { CompanySettings, EquipmentFull } from '../types.ts';

interface QrLabelModalProps {
  equipment: EquipmentFull;
  company: CompanySettings | null;
  onClose: () => void;
  onPreviewPublicSheet: (qrToken: string) => void;
}

export function QrLabelModal({
  equipment,
  company,
  onClose,
  onPreviewPublicSheet,
}: QrLabelModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState<'png' | 'pdf' | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const qrToken = equipment.qrCode?.qrToken || '';
  const publicUrl = `${window.location.origin}/ficha/${qrToken}`;
  const brandName = company?.companyName || 'SEIMCO';
  const legalName = company?.legalName || 'SEIMCO ENGINEER GROUP SPA';

  useEffect(() => {
    if (!qrToken) return;
    QRCode.toDataURL(publicUrl, {
      width: 520,
      margin: 2,
      color: {
        dark: '#09090b',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'H',
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('QR generation failed:', err));
  }, [publicUrl, qrToken]);

  async function renderLabelCanvas(): Promise<HTMLCanvasElement> {
    const canvas = document.createElement('canvas');
    const width = 1200;
    const height = 620;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el lienzo de etiqueta.');

    // White industrial sticker background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Outer technical frame
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, width - 40, height - 40);

    // Top corporate red stripe
    ctx.fillStyle = '#c81e1e';
    ctx.fillRect(24, 24, width - 48, 84);

    // Brand name on top stripe
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 40px "Outfit", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandName.toUpperCase(), 54, 66);

    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#fecaca';
    const legalText = legalName.toUpperCase();
    const legalWidth = ctx.measureText(legalText).width;
    ctx.fillText(legalText, width - 54 - legalWidth, 66);

    // QR Code on left side
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, publicUrl, {
      width: 420,
      margin: 1,
      color: { dark: '#09090b', light: '#ffffff' },
      errorCorrectionLevel: 'H',
    });
    ctx.drawImage(qrCanvas, 58, 138, 420, 420);

    // Subtle frame around QR
    ctx.strokeStyle = '#e4e4e7';
    ctx.lineWidth = 2;
    ctx.strokeRect(58, 138, 420, 420);

    // Right side technical details
    const rightX = 524;
    ctx.fillStyle = '#09090b';
    ctx.font = '800 44px "Outfit", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText('REPORTE DE EQUIPO', rightX, 148);

    // Divider line
    ctx.fillStyle = '#e4e4e7';
    ctx.fillRect(rightX, 208, 610, 3);

    // Code
    ctx.fillStyle = '#52525b';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('CÓDIGO INTERNO:', rightX, 234);
    ctx.fillStyle = '#09090b';
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillText(equipment.internalCode, rightX + 230, 228);

    // Equipment Name (wrap safely if long)
    ctx.fillStyle = '#52525b';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('EQUIPO:', rightX, 294);
    ctx.fillStyle = '#09090b';
    ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
    const equipTitle = `${equipment.name}`.slice(0, 34);
    ctx.fillText(equipTitle, rightX + 115, 290);

    // Brand & Model
    ctx.fillStyle = '#52525b';
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`MARCA / MODELO: ${equipment.brand} ${equipment.model}`.slice(0, 46), rightX, 346);
    ctx.fillText(`N° SERIE: ${equipment.serialNumber}`.slice(0, 44), rightX, 382);

    // High contrast black CTA bar ("ESCANEÁ") matching reference label
    ctx.fillStyle = '#09090b';
    ctx.fillRect(rightX, 446, 610, 88);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 34px "Outfit", sans-serif';
    const scanText = 'ESCANEÁ PARA VER FICHA TÉCNICA';
    const scanW = ctx.measureText(scanText).width;
    ctx.textBaseline = 'middle';
    ctx.fillText(scanText, rightX + (610 - scanW) / 2, 490);

    // Footer permanent notice
    ctx.fillStyle = '#71717a';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.fillText(`ID PERMANENTE: ${qrToken}`, rightX, 550);

    canvasRef.current = canvas;
    return canvas;
  }

  async function handleDownloadPng() {
    try {
      setDownloading('png');
      const canvas = await renderLabelCanvas();
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `Etiqueta-QR-${equipment.internalCode}.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setDownloading(null);
    }
  }

  async function handleDownloadPdf() {
    try {
      setDownloading('pdf');
      const canvas = await renderLabelCanvas();
      const imgData = canvas.toDataURL('image/png');
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: [150, 85],
      });
      pdf.addImage(imgData, 'PNG', 5, 5, 140, 72.3);
      pdf.save(`Etiqueta-QR-${equipment.internalCode}.pdf`);
    } finally {
      setDownloading(null);
    }
  }

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 bg-zinc-50">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">Código QR Permanente y Etiqueta</h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              Enlace fijo de solo lectura · Se actualiza automáticamente con los registros de Cloud SQL
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70 transition-colors"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Printable Label Visual Preview */}
          <div className="border-2 border-zinc-900 bg-white overflow-hidden w-[551.654419px] h-[260.323517px]">
            <div className="bg-red-700 text-white px-4 py-2.5 flex items-center justify-between gap-4 w-[550.301453px] h-[40.97794px]">
              <span className="font-display font-extrabold tracking-wide text-lg">{brandName}</span>
              <span className="text-[11px] font-bold font-[system-ui] tracking-wide text-red-100 truncate">
                {legalName}
              </span>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center w-[561.301453px] h-[219.033081px]">
              <div className="sm:col-span-5 flex justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Código QR de ${equipment.internalCode}`}
                    className="w-44 h-44 border border-zinc-200 bg-white p-1"
                  />
                ) : (
                  <div className="w-44 h-44 bg-zinc-100 animate-pulse border border-zinc-200" />
                )}
              </div>

              <div className="sm:col-span-7 space-y-3">
                <div className="border-b border-zinc-200 pb-2">
                  <div className="text-xl font-display font-extrabold text-zinc-950 tracking-tight text-center">
                    REPORTE DE EQUIPO
                  </div>
                </div>

                <div className="space-y-1.5 text-sm">
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-zinc-500">CÓDIGO:</span>
                    <span className="font-mono font-bold text-base text-zinc-950">
                      {equipment.internalCode}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-zinc-500">EQUIPO:</span>
                    <span className="font-bold text-zinc-900">{equipment.name}</span>
                  </div>
                  <div className="text-xs text-zinc-600">
                    {equipment.brand} {equipment.model} · Serie {equipment.serialNumber}
                  </div>
                </div>

                <div className="bg-zinc-950 text-white text-center pt-[5px] pb-2.5 px-3 font-display font-bold tracking-wide text-sm w-[268.768372px] h-[49.963234px]">
                  ESCANEÁ PARA CONSULTAR HISTORIAL
                </div>
              </div>
            </div>
          </div>

          {/* Permanent Link Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-zinc-50 border border-zinc-200 rounded-lg p-3">
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium text-zinc-500">Enlace permanente de ficha pública</div>
              <div className="font-mono text-xs text-zinc-800 truncate mt-0.5">{publicUrl}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-zinc-300 rounded-lg text-zinc-800 hover:bg-zinc-100 transition-colors whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copiado' : 'Copiar URL'}
              </button>
              <button
                type="button"
                onClick={() => onPreviewPublicSheet(qrToken)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir ficha
              </button>
            </div>
          </div>

          {/* Download Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-zinc-200">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!qrDataUrl || downloading !== null}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-white border border-zinc-300 text-zinc-900 rounded-lg hover:bg-zinc-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              {downloading === 'png' ? 'Generando PNG...' : 'Descargar etiqueta PNG'}
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!qrDataUrl || downloading !== null}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileText className="w-4 h-4" />
              {downloading === 'pdf' ? 'Generando PDF...' : 'Descargar etiqueta PDF'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
