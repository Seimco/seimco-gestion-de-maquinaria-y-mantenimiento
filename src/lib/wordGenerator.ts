/**
 * Editable Word (.docx) versions of the reports in pdfGenerator.ts.
 * Same sections and data as the PDFs, laid out with Word tables so the
 * document can be edited after download.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ITableCellBorders,
} from 'docx';
import {
  CompanySettings,
  InterventionRecord,
  OPERATIONAL_STATUS_META,
  WORK_TYPE_META,
  OperationalStatus,
  computeMaintenanceHealth,
  formatDateDisplay,
  formatHourMeter,
  formatHoursOrNA,
  formatRemainingHours,
} from '../types.ts';
import {
  STATUS_PDF_COLOR,
  loadImageAsJpegDataUrl,
  type ClientReportPdfPayload,
  type EquipmentPdfPayload,
  type ServiceReportPdfPayload,
} from './pdfGenerator.ts';

const RED = 'B91C1C';
const DARK = '18181B';
const MUTED = '52525B';
const LIGHT_BG = 'F4F4F5';
const STRIPE_BG = 'FAFAFA';
/** Status text colour (same as the PDF): green, yellow, red, blue. */
const statusHex = (s: OperationalStatus) =>
  (STATUS_PDF_COLOR[s] || [24, 24, 27]).map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
const LINE = 'D4D4D8';
const FONT = 'Calibri';
/** A4 content width in DXA (twentieths of a point) with 14 mm margins. */
const CONTENT_W = 11906 - 2 * 794;
const MARGIN = 794;

type Image = { data: Uint8Array; width: number; height: number };

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function loadImage(src?: string | null): Promise<Image | null> {
  const img = await loadImageAsJpegDataUrl(src);
  return img ? { data: dataUrlToBytes(img.dataUrl), width: img.width, height: img.height } : null;
}

function imageRun(img: Image, maxW: number, maxH: number) {
  const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
  return new ImageRun({
    type: 'jpg',
    data: img.data,
    transformation: { width: Math.round(img.width * ratio), height: Math.round(img.height * ratio) },
  });
}

function run(text: string, opts: { bold?: boolean; italics?: boolean; color?: string; size?: number } = {}) {
  return new TextRun({
    text,
    font: FONT,
    bold: opts.bold,
    italics: opts.italics,
    color: opts.color ?? DARK,
    size: opts.size ?? 18, // half-points: 18 = 9 pt
  });
}

function para(
  children: (TextRun | ImageRun)[],
  opts: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; before?: number; after?: number } = {}
) {
  return new Paragraph({
    children,
    alignment: opts.align,
    spacing: { before: opts.before ?? 0, after: opts.after ?? 0 },
  });
}

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS: ITableCellBorders = { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER };
const THIN = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const THIN_BORDERS: ITableCellBorders = { top: THIN, bottom: THIN, left: THIN, right: THIN };

function cell(
  children: (Paragraph | Table)[],
  opts: { width: number; fill?: string; borders?: ITableCellBorders; columnSpan?: number; valign?: typeof VerticalAlign.TOP | typeof VerticalAlign.CENTER }
) {
  return new TableCell({
    children,
    width: { size: opts.width, type: WidthType.DXA },
    shading: opts.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill } : undefined,
    borders: opts.borders ?? THIN_BORDERS,
    columnSpan: opts.columnSpan,
    verticalAlign: opts.valign ?? VerticalAlign.CENTER,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
  });
}

function table(rows: TableRow[], widths: number[]) {
  return new Table({
    rows,
    columnWidths: widths,
    width: { size: CONTENT_W, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
  });
}

/** Full-width bar with the section title (light grey like the PDF, or dark for the service report). */
function sectionBar(title: string, tone: 'light' | 'dark' | 'red' = 'light') {
  const fill = tone === 'dark' ? DARK : tone === 'red' ? RED : LIGHT_BG;
  const color = tone === 'light' ? DARK : 'FFFFFF';
  return [
    para([], { before: 160 }),
    table(
      [new TableRow({ children: [cell([para([run(title, { bold: true, color, size: 19 })])], { width: CONTENT_W, fill, borders: NO_BORDERS })] })],
      [CONTENT_W]
    ),
    para([], { after: 80 }),
  ];
}

/** Report header: red company badge on the left, title lines on the right, red rule below. */
function header(companyName: string, titleLines: { text: string; bold?: boolean; color?: string; size?: number }[]) {
  const leftW = 2600;
  const rightW = CONTENT_W - leftW;
  const badge = table(
    [
      new TableRow({
        children: [
          cell([para([run(companyName.toUpperCase(), { bold: true, color: 'FFFFFF', size: 26 })], { align: AlignmentType.CENTER })], {
            width: 2200,
            fill: RED,
            borders: NO_BORDERS,
          }),
        ],
      }),
    ],
    [2200]
  );
  const redRule = { style: BorderStyle.SINGLE, size: 18, color: RED };
  return [
    new Table({
      columnWidths: [leftW, rightW],
      width: { size: CONTENT_W, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              children: [badge, para([])],
              width: { size: leftW, type: WidthType.DXA },
              borders: { ...NO_BORDERS, bottom: redRule },
              verticalAlign: VerticalAlign.CENTER,
            }),
            new TableCell({
              children: titleLines.map((l) =>
                para([run(l.text, { bold: l.bold, color: l.color ?? MUTED, size: l.size ?? 17 })], { align: AlignmentType.RIGHT })
              ),
              width: { size: rightW, type: WidthType.DXA },
              borders: { ...NO_BORDERS, bottom: redRule },
              margins: { bottom: 100 },
            }),
          ],
        }),
      ],
    }),
  ];
}

function footer(legalName: string, todayStr: string, rightLabel: string) {
  return {
    default: new Footer({
      children: [
        new Paragraph({
          border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E4E4E7', space: 4 } },
          tabStops: [{ type: 'right', position: CONTENT_W }],
          children: [
            run(`${legalName} · Fecha de emisión: ${todayStr}`, { color: MUTED, size: 15 }),
            run(`\t${rightLabel} · Página `, { color: MUTED, size: 15 }),
            new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 15, color: MUTED }),
            run(' de ', { color: MUTED, size: 15 }),
            new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 15, color: MUTED }),
          ],
        }),
      ],
    }),
  };
}

/** Two-column "Label: value" table without borders. */
function labelValueTable(rows: Array<[string, string]>, labelW = 2300, width = CONTENT_W) {
  return new Table({
    columnWidths: [labelW, width - labelW],
    width: { size: width, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    rows: rows.map(
      ([l, v]) =>
        new TableRow({
          children: [
            cell([para([run(l, { bold: true, color: MUTED, size: 17 })])], { width: labelW, borders: NO_BORDERS, valign: VerticalAlign.TOP }),
            cell([para([run(v || '—', { size: 17 })])], { width: width - labelW, borders: NO_BORDERS, valign: VerticalAlign.TOP }),
          ],
        })
    ),
  });
}

type Identification = Omit<EquipmentPdfPayload, 'interventions' | 'company'>;

async function identificationBlock(eq: Identification) {
  const opLabel = OPERATIONAL_STATUS_META[eq.operationalStatus]?.label || eq.operationalStatus;
  const specs: Array<[string, string]> = [
    ['Código / ID Activo:', eq.internalCode],
    ['Nombre del equipo:', eq.name],
    ['Cliente propietario:', eq.clientName],
    ['Marca:', eq.brand],
    ['Modelo:', eq.model],
    ['Número de serie:', eq.serialNumber],
    ['Año fabricación:', eq.manufactureYear ? String(eq.manufactureYear) : '—'],
    ['Horómetro actual:', formatHoursOrNA(eq.currentHourMeter, eq.hasHourMeter !== false)],
    ['Estado operativo:', opLabel.toUpperCase()],
  ];
  const photo = await loadImage(eq.photoUrl);
  if (!photo) return labelValueTable(specs);
  const photoW = 3300;
  const infoW = CONTENT_W - photoW;
  return new Table({
    columnWidths: [infoW, photoW],
    width: { size: CONTENT_W, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        children: [
          cell([labelValueTable(specs, 2200, infoW - 200)], { width: infoW, borders: NO_BORDERS, valign: VerticalAlign.TOP }),
          cell([para([imageRun(photo, 210, 160)], { align: AlignmentType.CENTER })], { width: photoW, valign: VerticalAlign.CENTER }),
        ],
      }),
    ],
  });
}

function interventionsTable(interventions: InterventionRecord[]) {
  if (interventions.length === 0) {
    return [para([run('No hay intervenciones registradas para este equipo.', { italics: true, color: '71717A' })])];
  }
  const widths = [1250, 1350, 1500, CONTENT_W - 1250 - 1350 - 1500 - 1250, 1250];
  const heads = ['Fecha', 'Folio', 'Tipo', 'Detalle de trabajos realizados', 'Horómetro'];
  const headRow = new TableRow({
    tableHeader: true,
    children: heads.map((h, i) =>
      cell([para([run(h, { bold: true, color: 'FFFFFF', size: 16 })], { align: i === 4 ? AlignmentType.RIGHT : undefined })], {
        width: widths[i],
        fill: DARK,
      })
    ),
  });
  const rows = interventions.map((row, idx) => {
    const detail = row.finalResult ? `${row.description} (Resultado: ${row.finalResult})` : row.description;
    const values = [
      formatDateDisplay(row.interventionDate),
      row.folioNumber || '—',
      WORK_TYPE_META[row.workType]?.shortLabel || row.workType,
      detail || '—',
      `${formatHourMeter(row.hourMeter)} h`,
    ];
    return new TableRow({
      cantSplit: true,
      children: values.map((v, i) =>
        cell([para([run(v, { bold: i === 1, size: 16 })], { align: i === 4 ? AlignmentType.RIGHT : undefined })], {
          width: widths[i],
          fill: idx % 2 === 1 ? STRIPE_BG : undefined,
          valign: VerticalAlign.TOP,
        })
      ),
    });
  });
  return [table([headRow, ...rows], widths)];
}

function makeDocument(children: (Paragraph | Table)[], legalName: string, todayStr: string, rightLabel: string, title: string) {
  return new Document({
    creator: legalName,
    title,
    styles: { default: { document: { run: { font: FONT, size: 18 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 680, bottom: 1000, left: MARGIN, right: MARGIN, footer: 400 },
          },
        },
        footers: footer(legalName, todayStr, rightLabel),
        children,
      },
    ],
  });
}

function companyNames(company?: CompanySettings | null) {
  return {
    legalName: company?.legalName || 'SEIMCO ENGINEER GROUP SPA',
    companyName: company?.companyName || 'SEIMCO',
    todayStr: formatDateDisplay(new Date().toISOString().slice(0, 10)),
  };
}

export async function buildEquipmentHistoryDocx(payload: EquipmentPdfPayload): Promise<Blob> {
  const { legalName, companyName, todayStr } = companyNames(payload.company);
  const children: (Paragraph | Table)[] = [
    ...header(companyName, [
      { text: 'FICHA TÉCNICA E HISTORIAL DEL EQUIPO', bold: true, color: DARK, size: 26 },
      { text: legalName },
      { text: `Generado el ${todayStr}` },
    ]),
    ...sectionBar('1. IDENTIFICACIÓN DEL EQUIPO'),
    await identificationBlock(payload),
    ...sectionBar('2. HISTORIAL TÉCNICO DE INTERVENCIONES'),
    ...interventionsTable(payload.interventions),
  ];
  const doc = makeDocument(children, legalName, todayStr, `Activo ${payload.internalCode}`, `Historial ${payload.internalCode}`);
  return Packer.toBlob(doc);
}

export async function buildServiceReportDocx(payload: ServiceReportPdfPayload): Promise<Blob> {
  const { intervention, equipment, company } = payload;
  const { legalName, companyName, todayStr } = companyNames(company);
  const workLabel = WORK_TYPE_META[intervention.workType]?.label || intervention.workType;

  const half = CONTENT_W / 2;
  const lw = 1700;
  const idPairs: Array<[string, string, string, string]> = [
    ['N° de Folio:', intervention.folioNumber, 'Fecha intervención:', formatDateDisplay(intervention.interventionDate)],
    [
      'Cliente:',
      equipment.clientName + (equipment.clientTaxId ? ` (${equipment.clientTaxId})` : ''),
      'Horómetro servicio:',
      `${formatHourMeter(intervention.hourMeter)} h`,
    ],
    ['Equipo / Código:', `${equipment.internalCode} · ${equipment.name}`, 'Marca / Modelo:', `${equipment.brand} ${equipment.model}`],
    ['Número de Serie:', equipment.serialNumber, 'Tipo de mantención:', workLabel],
  ];
  const idWidths = [lw, half - lw, lw + 200, half - lw - 200];
  const idTable = table(
    idPairs.map(
      (r) =>
        new TableRow({
          children: r.map((v, i) =>
            cell([para([run(v || '—', { bold: i % 2 === 0, color: i % 2 === 0 ? MUTED : DARK, size: 17 })])], {
              width: idWidths[i],
              borders: {
                top: THIN,
                bottom: THIN,
                left: i % 2 === 0 ? THIN : NO_BORDER,
                right: i % 2 === 1 ? THIN : NO_BORDER,
              },
            })
          ),
        })
    ),
    idWidths
  );

  const techBlocks: Array<{ label: string; value: string }> = [
    { label: 'Tipo de mantención', value: workLabel },
    { label: 'Diagnóstico inicial', value: intervention.initialDiagnosis || 'Sin observaciones iniciales registradas.' },
    ...(intervention.faultDescription ? [{ label: 'Descripción de la falla', value: intervention.faultDescription }] : []),
    { label: 'Trabajos realizados', value: intervention.description || '—' },
    {
      label: 'Estado operativo del equipo',
      value: OPERATIONAL_STATUS_META[intervention.finalEquipmentStatus]?.label || intervention.finalEquipmentStatus,
    },
  ];
  if (intervention.observations) techBlocks.push({ label: 'Observaciones adicionales', value: intervention.observations });

  const techTables: (Paragraph | Table)[] = [];
  for (const b of techBlocks) {
    techTables.push(
      table(
        [
          new TableRow({
            cantSplit: true,
            children: [cell([para([run(b.label.toUpperCase(), { bold: true, color: '3F3F46', size: 16 })])], { width: CONTENT_W, fill: LIGHT_BG })],
          }),
          new TableRow({
            children: [
              cell(
                b.value.split('\n').map((line) => para([run(line, { size: 17 })])),
                { width: CONTENT_W }
              ),
            ],
          }),
        ],
        [CONTENT_W]
      ),
      para([], { after: 80 })
    );
  }

  const photoBlocks: (Paragraph | Table)[] = [];
  const photos = intervention.photos || [];
  if (photos.length > 0) {
    photoBlocks.push(...sectionBar(`C. REGISTRO FOTOGRÁFICO (${photos.length})`, 'dark'));
    const colW = CONTENT_W / 2;
    const rows: TableRow[] = [];
    for (let i = 0; i < photos.length; i += 2) {
      const cells: TableCell[] = [];
      for (let j = 0; j < 2; j++) {
        const p = photos[i + j];
        if (!p) {
          cells.push(cell([para([])], { width: colW, borders: NO_BORDERS }));
          continue;
        }
        const img = await loadImage(p.imageData);
        const caption = p.caption || `Evidencia fotográfica #${i + j + 1}`;
        cells.push(
          cell(
            [
              para(img ? [imageRun(img, 300, 210)] : [run('(imagen no disponible)', { italics: true, color: MUTED })], {
                align: AlignmentType.CENTER,
              }),
              para([run(caption, { color: MUTED, size: 15 })], { align: AlignmentType.CENTER, before: 60 }),
            ],
            { width: colW }
          )
        );
      }
      rows.push(new TableRow({ cantSplit: true, children: cells }));
    }
    photoBlocks.push(table(rows, [colW, colW]));
  }

  const creator = intervention.createdBy?.trim() || '';
  const genericCreator = !creator || /^(seimco servicio t[eé]cnico|administrador( maestro)?)$/i.test(creator);
  const engineerName = genericCreator
    ? (company?.companyRepresentativeName ?? company?.representativeName)?.trim() || 'Responsable técnico'
    : creator;
  const closing = table(
    [
      new TableRow({
        cantSplit: true,
        children: [
          cell(
            [
              para([run('D. CIERRE Y VALIDACIÓN DEL INFORME', { bold: true, size: 17 })], { after: 100 }),
              labelValueTable(
                [
                  ['Fecha:', todayStr],
                  ['Folio del servicio:', intervention.folioNumber],
                  ['Empresa emisora:', legalName],
                  ['Ingeniero:', engineerName],
                  ['Trabajo autorizado por:', intervention.authorizedBy?.trim() || '—'],
                ],
                2400,
                CONTENT_W - 200
              ),
            ],
            { width: CONTENT_W, fill: LIGHT_BG }
          ),
        ],
      }),
    ],
    [CONTENT_W]
  );

  const children: (Paragraph | Table)[] = [
    ...header(companyName, [
      { text: 'INFORME TÉCNICO DE SERVICIO', bold: true, color: DARK, size: 26 },
      { text: `FOLIO N° ${intervention.folioNumber}`, bold: true, color: RED, size: 20 },
      { text: legalName },
    ]),
    ...sectionBar('A. IDENTIFICACIÓN DEL SERVICIO', 'dark'),
    idTable,
    ...sectionBar('B. INFORMACIÓN TÉCNICA DE LA INTERVENCIÓN', 'dark'),
    ...techTables,
    ...photoBlocks,
    para([], { before: 200 }),
    closing,
  ];
  const doc = makeDocument(children, legalName, todayStr, `Folio ${intervention.folioNumber}`, `Informe de servicio ${intervention.folioNumber}`);
  return Packer.toBlob(doc);
}

export async function buildClientReportDocx(payload: ClientReportPdfPayload): Promise<Blob> {
  const { legalName, companyName, todayStr } = companyNames(payload.company);
  const { client } = payload;

  const children: (Paragraph | Table)[] = [
    ...header(companyName, [
      { text: 'INFORME TÉCNICO DE EQUIPOS', bold: true, color: DARK, size: 26 },
      { text: legalName },
      { text: `Generado el ${todayStr}` },
    ]),
    ...sectionBar('1. DATOS DEL CLIENTE'),
    labelValueTable([
      ['Cliente:', client.name],
      ['RUT:', client.taxId || '—'],
      ['Contacto:', client.contactName || '—'],
      ['Correo:', client.contactEmail || '—'],
      ['Teléfono:', client.contactPhone || '—'],
      ['Dirección:', client.address || '—'],
    ]),
    ...sectionBar(`2. RESUMEN DE EQUIPOS (${payload.equipment.length})`),
  ];

  const widths = [1300, CONTENT_W - 1300 - 1250 - 2150 - 1600 - 800, 1250, 2150, 1600, 800];
  const heads = ['Código', 'Equipo', 'Horómetro', 'Estado operativo', 'Horas restantes', 'Interv.'];
  const summaryRows = [
    new TableRow({
      tableHeader: true,
      children: heads.map((h, i) => cell([para([run(h, { bold: true, color: 'FFFFFF', size: 16 })])], { width: widths[i], fill: DARK })),
    }),
    ...payload.equipment.map((eq, idx) => {
      const hasHours = eq.hasHourMeter !== false;
      const health = computeMaintenanceHealth(eq.currentHourMeter, eq.maintenance, hasHours);
      const overdue = hasHours && !!eq.maintenance && health.remainingHours <= 0;
      const values = [
        eq.internalCode,
        `${eq.name} · ${eq.brand} ${eq.model}`.trim(),
        formatHoursOrNA(eq.currentHourMeter, hasHours),
        (OPERATIONAL_STATUS_META[eq.operationalStatus]?.label || eq.operationalStatus).toUpperCase(),
        formatRemainingHours(health, !!eq.maintenance),
        String(eq.interventions.length),
      ];
      return new TableRow({
        cantSplit: true,
        children: values.map((v, i) =>
          cell([para([run(v || '—', {
            bold: i === 0 || i === 3 || (i === 4 && overdue),
            color: i === 3 ? statusHex(eq.operationalStatus) : i === 4 && overdue ? RED : DARK,
            size: 16,
          })])], {
            width: widths[i],
            fill: idx % 2 === 1 ? STRIPE_BG : undefined,
            valign: VerticalAlign.TOP,
          })
        ),
      });
    }),
  ];
  children.push(table(summaryRows, widths));

  const rep = payload.company;
  if (rep?.representativeName) {
    children.push(...sectionBar('RESPONSABLE TÉCNICO'));
    children.push(para([run(rep.representativeName, { bold: true })]));
    const extra = [rep.representativeTitle, rep.phone, rep.email].filter(Boolean).join(' · ');
    if (extra) children.push(para([run(extra, { color: MUTED, size: 17 })]));
  }

  for (let i = 0; i < payload.equipment.length; i++) {
    const eq = payload.equipment[i];
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(
      table(
        [
          new TableRow({
            children: [
              cell([para([run(`EQUIPO ${i + 1} DE ${payload.equipment.length} · ${eq.internalCode}`, { bold: true, color: 'FFFFFF', size: 21 })])], {
                width: CONTENT_W,
                fill: RED,
                borders: NO_BORDERS,
              }),
            ],
          }),
        ],
        [CONTENT_W]
      )
    );
    children.push(...sectionBar('IDENTIFICACIÓN DEL EQUIPO'));
    children.push(await identificationBlock({ ...eq, clientName: client.name }));
    children.push(...sectionBar('PLAN DE MANTENCIÓN PREVENTIVA'));
    if (!eq.maintenance) {
      children.push(para([run('Sin pauta de mantención asignada.', { italics: true, color: '71717A' })]));
    } else {
      const m = eq.maintenance;
      const hasHours = eq.hasHourMeter !== false;
      const health = computeMaintenanceHealth(eq.currentHourMeter, m, hasHours);
      children.push(
        labelValueTable([
          ['Última mantención:', `${formatDateDisplay(m.lastMaintenanceDate)} · ${formatHoursOrNA(m.lastMaintenanceHours, hasHours)}`],
          ['Intervalo:', hasHours ? `Cada ${formatHourMeter(m.intervalHours)} h` : 'N/A'],
          [
            'Próxima mantención:',
            hasHours
              ? `${formatHourMeter(m.nextMaintenanceHours)} h${m.estimatedNextDate ? ` (estimada ${formatDateDisplay(m.estimatedNextDate)})` : ''}`
              : 'N/A',
          ],
          ['Horas restantes:', formatRemainingHours(health, true)],
        ])
      );
    }
    children.push(...sectionBar(`HISTORIAL DE INTERVENCIONES (${eq.interventions.length})`));
    children.push(...interventionsTable(eq.interventions));
  }

  const doc = makeDocument(children, legalName, todayStr, client.name, `Informe ${client.name}`);
  return Packer.toBlob(doc);
}
