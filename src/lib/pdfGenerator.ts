import { jsPDF } from 'jspdf';
import { showPdfPreview } from './pdfPreview.ts';
import {
  ClientRecord,
  CompanySettings,
  InterventionRecord,
  MaintenancePlan,
  computeMaintenanceHealth,
  OPERATIONAL_STATUS_META,
  OperationalStatus,
  WORK_TYPE_META,
  formatDateDisplay,
  formatHourMeter,
  formatHoursOrNA,
  formatRemainingHours,
} from '../types.ts';

export async function loadImageAsJpegDataUrl(
  src?: string | null
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!src) return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Image load failed'));
      image.src = src;
    });

    const maxW = 900;
    const maxH = 700;
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    const scale = Math.min(1, maxW / w, maxH / h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.85),
      width: w,
      height: h,
    };
  } catch {
    return null;
  }
}

/** Bold status colours used in the reports: green, yellow, red, blue. */
export const STATUS_PDF_COLOR: Record<OperationalStatus, [number, number, number]> = {
  OPERATIVO: [21, 128, 61],
  OPERATIVO_CON_OBSERVACIONES: [202, 138, 4],
  FUERA_DE_SERVICIO: [185, 28, 28],
  EN_MANTENIMIENTO: [29, 78, 216],
};

/** A4 portrait report document (no watermark). */
export function createReportDoc(_companyName?: string | null): jsPDF {
  return new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
}

export function drawSeimcoLogo(doc: jsPDF, x: number, y: number, companyName: string) {
  // Corporate red rounded emblem matching SEIMCO visual identity
  doc.setFillColor(185, 28, 28);
  doc.roundedRect(x, y, 42, 13, 6.5, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text((companyName || 'SEIMCO').toUpperCase(), x + 21, y + 8.4, { align: 'center' });
}

export function addPageFooters(doc: jsPDF, legalName: string, generatedAtStr: string, rightLabel?: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 16, pageWidth - 14, pageHeight - 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(82, 82, 91);
    doc.text(`${legalName} · Fecha de emisión: ${generatedAtStr}`, 14, pageHeight - 10.5);

    const rightText = rightLabel
      ? `${rightLabel} · Página ${i} de ${pageCount}`
      : `Página ${i} de ${pageCount}`;
    doc.text(rightText, pageWidth - 14, pageHeight - 10.5, { align: 'right' });
  }
}

export interface EquipmentPdfPayload {
  internalCode: string;
  name: string;
  clientName: string;
  brand: string;
  model: string;
  serialNumber: string;
  manufactureYear?: number | null;
  currentHourMeter: number;
  /** false = no hour meter (semitrailers): hours print as N/A. */
  hasHourMeter?: boolean;
  operationalStatus: OperationalStatus;
  photoUrl?: string;
  interventions: InterventionRecord[];
  company?: CompanySettings | null;
}

type EquipmentIdentification = Omit<EquipmentPdfPayload, 'interventions' | 'company'>;

/** Draws the identification block (photo + specs) and returns the next y. */
async function drawEquipmentIdentification(doc: jsPDF, payload: EquipmentIdentification, startY: number): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const y = startY;
  const photo = await loadImageAsJpegDataUrl(payload.photoUrl);
  const photoBoxW = photo ? 58 : 0;
  const photoBoxH = photo ? 44 : 0;
  const infoWidth = photo ? contentWidth - photoBoxW - 6 : contentWidth;

  if (photo) {
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.3);
    doc.rect(pageWidth - margin - photoBoxW, y, photoBoxW, photoBoxH);
    const ratio = Math.min(photoBoxW / photo.width, photoBoxH / photo.height);
    const drawW = photo.width * ratio;
    const drawH = photo.height * ratio;
    const offsetX = pageWidth - margin - photoBoxW + (photoBoxW - drawW) / 2;
    const offsetY = y + (photoBoxH - drawH) / 2;
    doc.addImage(photo.dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH);
  }

  const opLabel = OPERATIONAL_STATUS_META[payload.operationalStatus]?.label || payload.operationalStatus;
  const specs: Array<[string, string]> = [
    ['Código / ID Activo:', payload.internalCode],
    ['Nombre del equipo:', payload.name],
    ['Cliente propietario:', payload.clientName],
    ['Marca:', payload.brand],
    ['Modelo:', payload.model],
    ['Número de serie:', payload.serialNumber],
    ['Año fabricación:', payload.manufactureYear ? String(payload.manufactureYear) : '—'],
    ['Horómetro actual:', formatHoursOrNA(payload.currentHourMeter, payload.hasHourMeter !== false)],
    ['Estado operativo:', opLabel.toUpperCase()],
  ];

  let specY = y + 3;
  doc.setFontSize(8.5);
  for (const [label, val] of specs) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(82, 82, 91);
    doc.text(label, margin, specY);
    const isStatus = label === 'Estado operativo:';
    doc.setFont('helvetica', isStatus ? 'bold' : 'normal');
    const valColor: [number, number, number] = isStatus
      ? STATUS_PDF_COLOR[payload.operationalStatus] || [24, 24, 27]
      : [24, 24, 27];
    doc.setTextColor(...valColor);
    const wrapped = doc.splitTextToSize(val || '—', infoWidth - 36);
    doc.text(wrapped, margin + 35, specY);
    specY += Math.max(5.2, wrapped.length * 4.2);
  }

  return Math.max(specY + 3, y + photoBoxH + 6);

}

/** Draws the interventions history table and returns the next y. */
function drawInterventionsTable(doc: jsPDF, interventions: InterventionRecord[], startY: number): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = startY;
  // Table columns matching 1.1: Fecha | Folio | Tipo de mantención | Detalle de trabajos | Horómetro
  const colWidths = [22, 26, 28, contentWidth - 22 - 26 - 28 - 22, 22];
  const headers = ['Fecha', 'Folio', 'Tipo', 'Detalle de trabajos realizados', 'Horómetro'];

  const drawTableHeader = (startY: number) => {
    doc.setFillColor(24, 24, 27);
    doc.rect(margin, startY, contentWidth, 7.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    let colX = margin;
    headers.forEach((h, idx) => {
      const align = idx === 4 ? 'right' : 'left';
      const tx = idx === 4 ? colX + colWidths[idx] - 2 : colX + 2;
      doc.text(h, tx, startY + 5, { align });
      colX += colWidths[idx];
    });
    return startY + 7.5;
  };

  if (interventions.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(113, 113, 122);
    doc.text('No hay intervenciones registradas para este equipo.', margin, y + 5);
    y += 9;
  } else {
    y = drawTableHeader(y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);

    for (let idx = 0; idx < interventions.length; idx++) {
      const row = interventions[idx];
      const dateTxt = formatDateDisplay(row.interventionDate);
      const folioTxt = row.folioNumber || '—';
      const typeTxt = WORK_TYPE_META[row.workType]?.shortLabel || row.workType;
      const detailFull = row.finalResult
        ? `${row.description} (Resultado: ${row.finalResult})`
        : row.description;
      const detailLines = doc.splitTextToSize(detailFull || '—', colWidths[3] - 4);
      const hmTxt = `${formatHourMeter(row.hourMeter)} h`;

      const rowHeight = Math.max(7.5, detailLines.length * 4 + 3);

      if (y + rowHeight > pageHeight - 22) {
        doc.addPage();
        y = 16;
        y = drawTableHeader(y);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(250, 250, 250);
        doc.rect(margin, y, contentWidth, rowHeight, 'F');
      }

      doc.setDrawColor(212, 212, 216);
      doc.setLineWidth(0.2);

      let cx = margin;
      for (const w of colWidths) {
        doc.rect(cx, y, w, rowHeight);
        cx += w;
      }

      doc.setTextColor(24, 24, 27);
      doc.setFont('helvetica', 'normal');
      doc.text(dateTxt, margin + 2, y + 4.8);
      doc.setFont('helvetica', 'bold');
      doc.text(folioTxt, margin + colWidths[0] + 2, y + 4.8);
      doc.setFont('helvetica', 'normal');
      doc.text(typeTxt, margin + colWidths[0] + colWidths[1] + 2, y + 4.8);
      doc.text(detailLines, margin + colWidths[0] + colWidths[1] + colWidths[2] + 2, y + 4.6);
      doc.text(hmTxt, margin + contentWidth - 2, y + 4.8, { align: 'right' });

      y += rowHeight;
    }
  }

  return y;
}

export async function buildEquipmentHistoryPdfDoc(payload: EquipmentPdfPayload): Promise<jsPDF> {
  const doc = createReportDoc(payload.company?.companyName);
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const legalName = payload.company?.legalName || 'SEIMCO ENGINEER GROUP SPA';
  const companyName = payload.company?.companyName || 'SEIMCO';
  const todayStr = formatDateDisplay(new Date().toISOString().slice(0, 10));

  // Header
  drawSeimcoLogo(doc, margin, 12, companyName);
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('FICHA TÉCNICA E HISTORIAL DEL EQUIPO', pageWidth - margin, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(82, 82, 91);
  doc.text(legalName, pageWidth - margin, 22.5, { align: 'right' });
  doc.text(`Generado el ${todayStr}`, pageWidth - margin, 27, { align: 'right' });

  doc.setDrawColor(185, 28, 28);
  doc.setLineWidth(0.8);
  doc.line(margin, 30, pageWidth - margin, 30);

  // Primera sección: Identificación del equipo
  let y = 37;
  doc.setFillColor(244, 244, 245);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 24, 27);
  doc.text('1. IDENTIFICACIÓN DEL EQUIPO', margin + 2.5, y + 4.9);
  y += 10;

  y = await drawEquipmentIdentification(doc, payload, y);

  // Segunda sección: Historial técnico
  doc.setFillColor(244, 244, 245);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(24, 24, 27);
  doc.text('2. HISTORIAL TÉCNICO DE INTERVENCIONES', margin + 2.5, y + 4.9);
  y += 10;

  drawInterventionsTable(doc, payload.interventions, y);

  addPageFooters(doc, legalName, todayStr, `Activo ${payload.internalCode}`);
  return doc;
}

export async function downloadEquipmentHistoryPdf(payload: EquipmentPdfPayload): Promise<void> {
  const doc = await buildEquipmentHistoryPdfDoc(payload);
  showPdfPreview({
    title: `Historial del equipo ${payload.internalCode}`,
    filename: `Historial-${payload.internalCode}.pdf`,
    doc,
    word: {
      filename: `Historial-${payload.internalCode}.docx`,
      build: async () => (await import('./wordGenerator.ts')).buildEquipmentHistoryDocx(payload),
    },
  });
}

export interface ServiceReportPdfPayload {
  intervention: InterventionRecord;
  equipment: {
    internalCode: string;
    name: string;
    clientName: string;
    clientTaxId?: string;
    brand: string;
    model: string;
    serialNumber: string;
  };
  company?: CompanySettings | null;
}

export async function buildServiceReportPdfDoc(payload: ServiceReportPdfPayload): Promise<jsPDF> {
  const { intervention, equipment, company } = payload;
  const doc = createReportDoc(payload.company?.companyName);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const legalName = company?.legalName || 'SEIMCO ENGINEER GROUP SPA';
  const companyName = company?.companyName || 'SEIMCO';
  const todayStr = formatDateDisplay(new Date().toISOString().slice(0, 10));

  const ensureSpace = (needed: number, currentY: number): number => {
    if (currentY + needed > pageHeight - 22) {
      doc.addPage();
      return 16;
    }
    return currentY;
  };

  // Header & Logo SEIMCO
  drawSeimcoLogo(doc, margin, 12, companyName);
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('INFORME TÉCNICO DE SERVICIO', pageWidth - margin, 16.5, { align: 'right' });
  doc.setFontSize(10);
  doc.setTextColor(185, 28, 28);
  doc.text(`FOLIO N° ${intervention.folioNumber}`, pageWidth - margin, 22, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(82, 82, 91);
  doc.text(legalName, pageWidth - margin, 27, { align: 'right' });

  doc.setDrawColor(185, 28, 28);
  doc.setLineWidth(0.8);
  doc.line(margin, 30, pageWidth - margin, 30);

  let y = 36;

  // A. Identificación del servicio
  doc.setFillColor(24, 24, 27);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('A. IDENTIFICACIÓN DEL SERVICIO', margin + 2.5, y + 4.8);
  y += 9;

  const idRows: Array<[string, string, string, string]> = [
    [
      'N° de Folio:',
      intervention.folioNumber,
      'Fecha intervención:',
      formatDateDisplay(intervention.interventionDate),
    ],
    [
      'Cliente:',
      equipment.clientName + (equipment.clientTaxId ? ` (${equipment.clientTaxId})` : ''),
      'Horómetro servicio:',
      `${formatHourMeter(intervention.hourMeter)} h`,
    ],
    [
      'Equipo / Código:',
      `${equipment.internalCode} · ${equipment.name}`,
      'Marca / Modelo:',
      `${equipment.brand} ${equipment.model}`,
    ],
    [
      'Número de Serie:',
      equipment.serialNumber,
      'Tipo de mantención:',
      WORK_TYPE_META[intervention.workType]?.label || intervention.workType,
    ],
  ];

  doc.setFontSize(8.5);
  for (const [l1, v1, l2, v2] of idRows) {
    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.2);
    const half = contentWidth / 2;
    doc.rect(margin, y, half, 8);
    doc.rect(margin + half, y, half, 8);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(82, 82, 91);
    doc.text(l1, margin + 2, y + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(24, 24, 27);
    doc.text(String(v1 || '—').slice(0, 38), margin + 30, y + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(82, 82, 91);
    doc.text(l2, margin + half + 2, y + 5.2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(24, 24, 27);
    doc.text(String(v2 || '—').slice(0, 36), margin + half + 34, y + 5.2);

    y += 8;
  }

  y += 5;

  // B. Información técnica
  y = ensureSpace(20, y);
  doc.setFillColor(24, 24, 27);
  doc.rect(margin, y, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('B. INFORMACIÓN TÉCNICA DE LA INTERVENCIÓN', margin + 2.5, y + 4.8);
  y += 10;

  const techBlocks: Array<{ label: string; value: string }> = [
    {
      label: 'Tipo de mantención',
      value: WORK_TYPE_META[intervention.workType]?.label || intervention.workType,
    },
    {
      label: 'Diagnóstico inicial',
      value: intervention.initialDiagnosis || 'Sin observaciones iniciales registradas.',
    },
    ...(intervention.faultDescription
      ? [{ label: 'Descripción de la falla', value: intervention.faultDescription }]
      : []),
    {
      label: 'Trabajos realizados',
      value: intervention.description || '—',
    },
    {
      label: 'Estado operativo del equipo',
      value:
        OPERATIONAL_STATUS_META[intervention.finalEquipmentStatus]?.label ||
        intervention.finalEquipmentStatus,
    },
  ];

  if (intervention.observations) {
    techBlocks.push({ label: 'Observaciones adicionales', value: intervention.observations });
  }

  for (const block of techBlocks) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(block.value, contentWidth - 6);
    const boxHeight = 6 + lines.length * 4.2 + 3;
    y = ensureSpace(boxHeight + 2, y);

    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.25);
    doc.rect(margin, y, contentWidth, boxHeight);

    doc.setFillColor(244, 244, 245);
    doc.rect(margin, y, contentWidth, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(63, 63, 70);
    doc.text(block.label.toUpperCase(), margin + 2.5, y + 3.9);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(24, 24, 27);
    doc.text(lines, margin + 2.5, y + 9.5);

    y += boxHeight + 2.5;
  }

  // C. Registro fotográfico
  const photos = intervention.photos || [];
  if (photos.length > 0) {
    y += 2;
    y = ensureSpace(62, y);
    doc.setFillColor(24, 24, 27);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text(`C. REGISTRO FOTOGRÁFICO (${photos.length})`, margin + 2.5, y + 4.8);
    y += 10;

    const colW = (contentWidth - 6) / 2;
    const imgBoxH = 54;

    for (let i = 0; i < photos.length; i += 2) {
      y = ensureSpace(imgBoxH + 12, y);
      for (let j = 0; j < 2; j++) {
        const photoItem = photos[i + j];
        if (!photoItem) continue;
        const x = margin + j * (colW + 6);
        doc.setDrawColor(212, 212, 216);
        doc.setLineWidth(0.25);
        doc.rect(x, y, colW, imgBoxH + 7);

        const loaded = await loadImageAsJpegDataUrl(photoItem.imageData);
        if (loaded) {
          const ratio = Math.min((colW - 4) / loaded.width, (imgBoxH - 4) / loaded.height);
          const dw = loaded.width * ratio;
          const dh = loaded.height * ratio;
          doc.addImage(
            loaded.dataUrl,
            'JPEG',
            x + (colW - dw) / 2,
            y + 2 + (imgBoxH - 4 - dh) / 2,
            dw,
            dh
          );
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(82, 82, 91);
        const cap = photoItem.caption ? photoItem.caption.slice(0, 48) : `Evidencia fotográfica #${i + j + 1}`;
        doc.text(cap, x + colW / 2, y + imgBoxH + 4.2, { align: 'center' });
      }
      y += imgBoxH + 11;
    }
  }

  // D. Cierre y validación del informe
  // The engineer is whoever registered the service, not whoever downloads the report.
  // Generic creators (sample data, master account) fall back to the company's saved responsible.
  const creator = intervention.createdBy?.trim() || '';
  const genericCreator = !creator || /^(seimco servicio t[eé]cnico|administrador( maestro)?)$/i.test(creator);
  const engineerName = genericCreator
    ? (company?.companyRepresentativeName ?? company?.representativeName)?.trim() || 'Responsable técnico'
    : creator;
  const authorizedText = intervention.authorizedBy?.trim() || '—';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const authLines = doc.splitTextToSize(`Trabajo autorizado por: ${authorizedText}`, contentWidth - 6);
  const sectionDBoxHeight = 22 + authLines.length * 4.2 + 2;

  y = ensureSpace(sectionDBoxHeight + 4, y + 2);
  doc.setFillColor(244, 244, 245);
  doc.setDrawColor(212, 212, 216);
  doc.rect(margin, y, contentWidth, sectionDBoxHeight, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(24, 24, 27);
  doc.text('D. CIERRE Y VALIDACIÓN DEL INFORME', margin + 3, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(63, 63, 70);
  doc.text(`Fecha: ${todayStr}`, margin + 3, y + 11);
  doc.text(`Folio del servicio: ${intervention.folioNumber}`, margin + 88, y + 11);
  doc.text(`Empresa emisora: ${legalName}`, margin + 3, y + 16.5);
  doc.text(`Ingeniero: ${engineerName}`, margin + 88, y + 16.5);
  doc.setTextColor(24, 24, 27);
  doc.text(authLines, margin + 3, y + 22);

  addPageFooters(doc, legalName, todayStr, `Folio ${intervention.folioNumber}`);
  return doc;
}

export async function downloadServiceReportPdf(payload: ServiceReportPdfPayload): Promise<void> {
  const doc = await buildServiceReportPdfDoc(payload);
  showPdfPreview({
    title: `Informe de servicio · Folio ${payload.intervention.folioNumber}`,
    filename: `Informe-Servicio-${payload.intervention.folioNumber}-${payload.equipment.internalCode}.pdf`,
    doc,
    word: {
      filename: `Informe-Servicio-${payload.intervention.folioNumber}-${payload.equipment.internalCode}.docx`,
      build: async () => (await import('./wordGenerator.ts')).buildServiceReportDocx(payload),
    },
  });
}

export interface ClientReportEquipment extends EquipmentIdentification {
  maintenance: MaintenancePlan | null;
  interventions: InterventionRecord[];
}

export interface ClientReportPdfPayload {
  client: ClientRecord;
  equipment: ClientReportEquipment[];
  company?: CompanySettings | null;
}

/** Full client report: client data, fleet summary and one section per selected equipment. */
export async function buildClientReportPdfDoc(payload: ClientReportPdfPayload): Promise<jsPDF> {
  const doc = createReportDoc(payload.company?.companyName);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const legalName = payload.company?.legalName || 'SEIMCO ENGINEER GROUP SPA';
  const companyName = payload.company?.companyName || 'SEIMCO';
  const todayStr = formatDateDisplay(new Date().toISOString().slice(0, 10));
  const { client } = payload;

  const sectionBar = (title: string, y: number) => {
    doc.setFillColor(244, 244, 245);
    doc.rect(margin, y, contentWidth, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(24, 24, 27);
    doc.text(title, margin + 2.5, y + 4.9);
    return y + 10;
  };
  const ensureSpace = (y: number, needed: number) => {
    if (y + needed > pageHeight - 22) {
      doc.addPage();
      return 16;
    }
    return y;
  };

  // Header
  drawSeimcoLogo(doc, margin, 12, companyName);
  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('INFORME TÉCNICO DE EQUIPOS', pageWidth - margin, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(82, 82, 91);
  doc.text(legalName, pageWidth - margin, 22.5, { align: 'right' });
  doc.text(`Generado el ${todayStr}`, pageWidth - margin, 27, { align: 'right' });
  doc.setDrawColor(185, 28, 28);
  doc.setLineWidth(0.8);
  doc.line(margin, 30, pageWidth - margin, 30);

  // 1. Client
  let y = sectionBar('1. DATOS DEL CLIENTE', 37) + 3;
  const clientRows: Array<[string, string]> = [
    ['Cliente:', client.name],
    ['RUT:', client.taxId || '—'],
    ['Contacto:', client.contactName || '—'],
    ['Correo:', client.contactEmail || '—'],
    ['Teléfono:', client.contactPhone || '—'],
    ['Dirección:', client.address || '—'],
  ];
  doc.setFontSize(8.5);
  for (const [label, val] of clientRows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(82, 82, 91);
    doc.text(label, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(24, 24, 27);
    const wrapped = doc.splitTextToSize(val, contentWidth - 30);
    doc.text(wrapped, margin + 28, y);
    y += Math.max(5.2, wrapped.length * 4.2);
  }
  y += 3;

  // 2. Summary table
  y = sectionBar(`2. RESUMEN DE EQUIPOS (${payload.equipment.length})`, y);
  // Código | Equipo | Horómetro | Estado operativo | Horas restantes | Intervenciones
  const cols = [24, contentWidth - 24 - 22 - 38 - 28 - 14, 22, 38, 28, 14];
  const heads = ['Código', 'Equipo', 'Horómetro', 'Estado operativo', 'Horas restantes', 'Interv.'];
  const drawHead = (startY: number) => {
    doc.setFillColor(24, 24, 27);
    doc.rect(margin, startY, contentWidth, 7.5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    let x = margin;
    heads.forEach((h, idx) => {
      doc.text(h, x + 2, startY + 5);
      x += cols[idx];
    });
    return startY + 7.5;
  };
  y = drawHead(y);
  payload.equipment.forEach((eq, idx) => {
    const hasHours = eq.hasHourMeter !== false;
    const health = computeMaintenanceHealth(eq.currentHourMeter, eq.maintenance, hasHours);
    const overdue = hasHours && Boolean(eq.maintenance) && health.remainingHours <= 0;
    const cells = [
      eq.internalCode,
      `${eq.name} · ${eq.brand} ${eq.model}`.trim(),
      formatHoursOrNA(eq.currentHourMeter, hasHours),
      (OPERATIONAL_STATUS_META[eq.operationalStatus]?.label || eq.operationalStatus).toUpperCase(),
      formatRemainingHours(health, Boolean(eq.maintenance)),
      String(eq.interventions.length),
    ];
    doc.setFontSize(8);
    const wrapped = cells.map((c, ci) => doc.splitTextToSize(c || '—', cols[ci] - 4) as string[]);
    const h = Math.max(7.5, Math.max(...wrapped.map((w) => w.length)) * 4 + 3);
    if (y + h > pageHeight - 22) {
      doc.addPage();
      y = drawHead(16);
    }
    if (idx % 2 === 1) {
      doc.setFillColor(250, 250, 250);
      doc.rect(margin, y, contentWidth, h, 'F');
    }
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.2);
    let x = margin;
    wrapped.forEach((w, ci) => {
      doc.rect(x, y, cols[ci], h);
      const statusCol = ci === 3;
      doc.setFont('helvetica', ci === 0 || statusCol || (ci === 4 && overdue) ? 'bold' : 'normal');
      const color: [number, number, number] = statusCol
        ? STATUS_PDF_COLOR[eq.operationalStatus] || [24, 24, 27]
        : ci === 4 && overdue
          ? [185, 28, 28]
          : [24, 24, 27];
      doc.setTextColor(...color);
      doc.text(w, x + 2, y + 4.8);
      x += cols[ci];
    });
    y += h;
  });
  y += 6;

  // Responsible technician
  const rep = payload.company;
  if (rep?.representativeName) {
    y = ensureSpace(y, 24);
    y = sectionBar('RESPONSABLE TÉCNICO', y) + 3;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(24, 24, 27);
    doc.text(rep.representativeName, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(82, 82, 91);
    const extra = [rep.representativeTitle, rep.phone, rep.email].filter(Boolean).join(' · ');
    if (extra) doc.text(extra, margin, y + 5);
  }

  // One section per equipment
  for (let i = 0; i < payload.equipment.length; i++) {
    const eq = payload.equipment[i];
    doc.addPage();
    let ey = 16;
    doc.setFillColor(185, 28, 28);
    doc.rect(margin, ey, contentWidth, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`EQUIPO ${i + 1} DE ${payload.equipment.length} · ${eq.internalCode}`, margin + 3, ey + 6.2);
    ey += 14;

    ey = sectionBar('IDENTIFICACIÓN DEL EQUIPO', ey);
    ey = await drawEquipmentIdentification(doc, { ...eq, clientName: client.name }, ey);

    ey = ensureSpace(ey, 30);
    ey = sectionBar('PLAN DE MANTENCIÓN PREVENTIVA', ey) + 3;
    doc.setFontSize(8.5);
    if (!eq.maintenance) {
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(113, 113, 122);
      doc.text('Sin pauta de mantención asignada.', margin, ey);
      ey += 8;
    } else {
      const m = eq.maintenance;
      const hasHours = eq.hasHourMeter !== false;
      const health = computeMaintenanceHealth(eq.currentHourMeter, m, hasHours);
      const mRows: Array<[string, string]> = [
        ['Última mantención:', `${formatDateDisplay(m.lastMaintenanceDate)} · ${formatHoursOrNA(m.lastMaintenanceHours, hasHours)}`],
        ['Intervalo:', hasHours ? `Cada ${formatHourMeter(m.intervalHours)} h` : 'N/A'],
        ['Próxima mantención:', hasHours ? `${formatHourMeter(m.nextMaintenanceHours)} h${m.estimatedNextDate ? ` (estimada ${formatDateDisplay(m.estimatedNextDate)})` : ''}` : 'N/A'],
        ['Horas restantes:', formatRemainingHours(health, true)],
      ];
      for (const [label, val] of mRows) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(82, 82, 91);
        doc.text(label, margin, ey);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(24, 24, 27);
        doc.text(val, margin + 35, ey);
        ey += 5.2;
      }
      ey += 3;
    }

    ey = ensureSpace(ey, 20);
    ey = sectionBar(`HISTORIAL DE INTERVENCIONES (${eq.interventions.length})`, ey);
    drawInterventionsTable(doc, eq.interventions, ey);
  }

  addPageFooters(doc, legalName, todayStr, client.name);
  return doc;
}

export async function downloadClientReportPdf(payload: ClientReportPdfPayload): Promise<void> {
  const doc = await buildClientReportPdfDoc(payload);
  const safe = payload.client.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  showPdfPreview({
    title: `Informe del cliente ${payload.client.name}`,
    filename: `Informe-${safe || 'cliente'}.pdf`,
    doc,
    word: {
      filename: `Informe-${safe || 'cliente'}.docx`,
      build: async () => (await import('./wordGenerator.ts')).buildClientReportDocx(payload),
    },
  });
}
