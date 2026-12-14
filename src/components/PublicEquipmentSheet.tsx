import { useEffect, useState } from 'react';
import { AppFooter } from './AppFooter.tsx';
import { ImageLightbox, LightboxImage } from './ImageLightbox.tsx';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  FileDown,
  ShieldCheck,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  InterventionRecord,
  OPERATIONAL_STATUS_META,
  PublicEquipmentSheetData,
  WORK_TYPE_META,
  computeMaintenanceHealth,
  formatDateDisplay,
  formatHourMeter,
} from '../types.ts';

interface PublicEquipmentSheetProps {
  qrToken: string;
  onBackToAdmin?: () => void;
}

export function PublicEquipmentSheet({ qrToken, onBackToAdmin }: PublicEquipmentSheetProps) {
  const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(null);
  const [data, setData] = useState<PublicEquipmentSheetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingHistory, setDownloadingHistory] = useState(false);
  const [downloadingFolioId, setDownloadingFolioId] = useState<number | null>(null);
  const [detailIntervention, setDetailIntervention] = useState<InterventionRecord | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiRequest<PublicEquipmentSheetData>(`/api/public/qr/${encodeURIComponent(qrToken)}`, {
      requireAuth: false,
    })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err: any) => {
        if (active) setError(err.message || 'No se pudo cargar la ficha digital del equipo.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [qrToken]);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-100 py-8 px-4">
        <div className="max-w-4xl mx-auto space-y-4">
          <div className="h-64 bg-white border border-zinc-200 rounded-xl animate-pulse" />
          <div className="h-44 bg-white border border-zinc-200 rounded-xl animate-pulse" />
          <div className="h-64 bg-white border border-zinc-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-zinc-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-zinc-200 rounded-xl p-6 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-full bg-red-50 border border-red-200 flex items-center justify-center text-red-700">
            <XCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-zinc-900">Ficha de equipo no disponible</h1>
          <p className="text-sm text-zinc-600">
            {error || 'El código QR escaneado no corresponde a un equipo registrado.'}
          </p>
          {onBackToAdmin && (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver al Panel Administrativo
            </button>
          )}
        </div>
      </div>
    );
  }

  const { equipment, maintenance, interventions, company } = data;
  const opMeta =
    OPERATIONAL_STATUS_META[equipment.operationalStatus] || OPERATIONAL_STATUS_META.OPERATIVO;
  const maintHealth = computeMaintenanceHealth(equipment.currentHourMeter, maintenance, equipment.hasHourMeter !== false);

  async function handleDownloadHistoryPdf() {
    setDownloadingHistory(true);
    try {
      const { downloadEquipmentHistoryPdf } = await import('../lib/pdfGenerator.ts');
      await downloadEquipmentHistoryPdf({
        internalCode: equipment.internalCode,
        name: equipment.name,
        clientName: equipment.clientName,
        brand: equipment.brand,
        model: equipment.model,
        serialNumber: equipment.serialNumber,
        manufactureYear: equipment.manufactureYear,
        currentHourMeter: equipment.currentHourMeter,
        hasHourMeter: equipment.hasHourMeter !== false,
        operationalStatus: equipment.operationalStatus,
        photoUrl: equipment.photoUrl,
        interventions,
        company,
      });
    } finally {
      setDownloadingHistory(false);
    }
  }

  async function handleDownloadFolioPdf(row: InterventionRecord) {
    setDownloadingFolioId(row.id);
    try {
      const { downloadServiceReportPdf } = await import('../lib/pdfGenerator.ts');
      await downloadServiceReportPdf({
        intervention: row,
        equipment: {
          internalCode: equipment.internalCode,
          name: equipment.name,
          clientName: equipment.clientName,
          brand: equipment.brand,
          model: equipment.model,
          serialNumber: equipment.serialNumber,
        },
        company,
      });
    } finally {
      setDownloadingFolioId(null);
    }
  }

  function renderStatusIcon() {
    switch (equipment.operationalStatus) {
      case 'OPERATIVO':
        return <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />;
      case 'OPERATIVO_CON_OBSERVACIONES':
        return <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />;
      case 'EN_MANTENIMIENTO':
        return <Wrench className="w-5 h-5 text-blue-700 shrink-0" />;
      case 'FUERA_DE_SERVICIO':
        return <XCircle className="w-5 h-5 text-red-700 shrink-0" />;
    }
  }

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 pb-12">
      {/* Only visible when an authenticated admin opens an in-app preview */}
      {onBackToAdmin && (
        <div className="bg-zinc-950 text-white px-4 py-2.5">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
            <span className="text-xs text-zinc-300">
              Vista previa de ficha pública de solo lectura
            </span>
            <button
              type="button"
              onClick={onBackToAdmin}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded hover:bg-red-800 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver al Panel Admin
            </button>
          </div>
        </div>
      )}

      {/* Corporate Red & Dark Header Bar */}
      <header className="bg-zinc-950 text-white border-b-4 border-red-700">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="bg-red-700 text-white font-display font-extrabold px-3 py-1 rounded text-sm tracking-wide shrink-0">
              {company?.companyName || 'SEIMCO'}
            </div>
            <span className="text-xs sm:text-sm font-medium text-zinc-300 truncate">
              Ficha Digital de Equipo
            </span>
          </div>
          <span className="font-mono text-xs text-zinc-400 shrink-0">
            {equipment.internalCode}
          </span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-5 space-y-5">
        {/* A. IDENTIFICACIÓN DEL EQUIPO */}
        <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
            <div className="md:col-span-5 bg-zinc-100 aspect-4/3 md:aspect-auto md:min-h-[260px] flex items-center justify-center overflow-hidden">
              {equipment.photoUrl ? (
                <button
                  type="button"
                  onClick={() => setLightbox({ images: [{ src: equipment.photoUrl!, caption: equipment.name }], index: 0 })}
                  className="w-full h-full cursor-zoom-in"
                  aria-label="Ver foto en grande"
                >
                  <img loading="lazy" decoding="async"
                    src={equipment.photoUrl}
                    alt={equipment.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ) : (
                <div className="p-8 text-center text-zinc-400 text-sm">
                  Sin fotografía registrada
                </div>
              )}
            </div>

            <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  <span className="font-mono font-bold text-red-700">{equipment.internalCode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{equipment.category}</span>
                  {equipment.manufactureYear && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Año {equipment.manufactureYear}</span>
                    </>
                  )}
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight text-balance">
                  {equipment.name}
                </h1>
                <div className="text-sm text-zinc-600">
                  Propietario:{' '}
                  <span className="font-semibold text-zinc-900">{equipment.clientName}</span>
                </div>
              </div>

              {/* Operational Status & Hour Meter */}
              <div
                className={`border rounded-lg p-3.5 flex items-center justify-between gap-3 ${opMeta.bgClass} ${opMeta.borderClass}`}
              >
                <div className="flex items-center gap-2.5">
                  {renderStatusIcon()}
                  <div>
                    <div className="text-[11px] font-medium text-zinc-600">Estado Operativo</div>
                    <div className={`text-sm sm:text-base font-bold ${opMeta.textClass}`}>
                      {opMeta.label}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-zinc-600">Horómetro Actual</div>
                  <div className="font-mono font-extrabold text-lg sm:text-xl text-zinc-950 tabular-nums">
                    {equipment.hasHourMeter === false ? 'N/A' : formatHourMeter(equipment.currentHourMeter)}{' '}
                    {equipment.hasHourMeter !== false && <span className="text-xs font-normal">h</span>}
                  </div>
                </div>
              </div>

              {/* Download Full History PDF CTA */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleDownloadHistoryPdf}
                  disabled={downloadingHistory}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <FileDown className="w-4 h-4 shrink-0" />
                  {downloadingHistory ? 'Generando...' : 'Informe'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* B. INFORMACIÓN TÉCNICA Y MANTENIMIENTO */}
        <section className="bg-white border border-zinc-200 rounded-xl p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
            <h2 className="text-base font-bold text-zinc-950">
              Información Técnica y Mantenimiento
            </h2>
            <span
              className={`px-2.5 py-1 text-xs font-semibold border rounded ${maintHealth.bgClass} ${maintHealth.textClass} ${maintHealth.borderClass}`}
            >
              {maintHealth.label}
              {maintenance && !maintHealth.noHourMeter && (
                <span className="font-mono tabular-nums ml-1.5">
                  (
                  {maintHealth.remainingHours > 0
                    ? `faltan ${formatHourMeter(maintHealth.remainingHours)} h`
                    : `vencido por ${formatHourMeter(Math.abs(maintHealth.remainingHours))} h`}
                  )
                </span>
              )}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-sm">
            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500">Marca</div>
              <div className="font-semibold text-zinc-900 mt-0.5">{equipment.brand}</div>
            </div>
            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500">Modelo</div>
              <div className="font-semibold text-zinc-900 mt-0.5">{equipment.model}</div>
            </div>
            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500">Número de Serie</div>
              <div className="font-mono font-semibold text-zinc-900 mt-0.5 break-all">
                {equipment.serialNumber}
              </div>
            </div>
            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500">Año</div>
              <div className="font-mono font-semibold text-zinc-900 mt-0.5">
                {equipment.manufactureYear || '—'}
              </div>
            </div>

            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                Última Mantención
              </div>
              <div className="font-mono font-semibold text-zinc-900 mt-0.5">
                {formatDateDisplay(maintenance?.lastMaintenanceDate)}
              </div>
            </div>

            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-zinc-400" />
                Horómetro Últ. Mant.
              </div>
              <div className="font-mono font-semibold text-zinc-900 mt-0.5 tabular-nums">
                {formatHourMeter(maintenance?.lastMaintenanceHours)} h
              </div>
            </div>

            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500">Próx. Horómetro Mant.</div>
              <div className="font-mono font-bold text-zinc-950 mt-0.5 tabular-nums">
                {formatHourMeter(maintenance?.nextMaintenanceHours)} h
              </div>
            </div>

            <div className="bg-zinc-50 border border-zinc-200/80 rounded-lg p-3">
              <div className="text-xs text-zinc-500">Intervalo Pauta</div>
              <div className="font-mono font-semibold text-zinc-900 mt-0.5 tabular-nums">
                Cada {formatHourMeter(maintenance?.intervalHours)} h
              </div>
            </div>
          </div>
        </section>

        {/* C. HISTORIAL DE MANTENIMIENTO E INTERVENCIONES (PLANILLA EXCEL) */}
        <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 sm:px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-zinc-950 tracking-tight">
                HISTORIAL DE MANTENIMIENTO E INTERVENCIONES
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Consulte el detalle de cada intervención o descargue el informe técnico individual por folio
              </p>
            </div>
            <span className="text-xs font-mono text-zinc-600 tabular-nums">
              {interventions.length} {interventions.length === 1 ? 'registro' : 'registros'}
            </span>
          </div>

          {interventions.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500">
              No existen intervenciones registradas para este equipo.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left border-collapse">
                <thead>
                  <tr className="bg-zinc-900 text-white text-xs font-semibold">
                    <th className="py-2.5 px-3 border border-zinc-700 whitespace-nowrap">Fecha</th>
                    <th className="py-2.5 px-3 border border-zinc-700 whitespace-nowrap">Folio</th>
                    <th className="py-2.5 px-3 border border-zinc-700 whitespace-nowrap">
                      Tipo de mantención
                    </th>
                    <th className="py-2.5 px-3 border border-zinc-700">Detalle de trabajos</th>
                    <th className="py-2.5 px-3 border border-zinc-700 text-right whitespace-nowrap">
                      Horómetro
                    </th>
                    <th className="py-2.5 px-3 border border-zinc-700 text-right whitespace-nowrap">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="text-xs sm:text-sm">
                  {interventions.map((row, idx) => {
                    const typeMeta = WORK_TYPE_META[row.workType];
                    const photoCount = row.photos?.length || 0;
                    const isRowDownloading = downloadingFolioId === row.id;

                    return (
                      <tr
                        key={row.id}
                        className={idx % 2 === 1 ? 'bg-zinc-50/80' : 'bg-white'}
                      >
                        <td className="py-2.5 px-3 border border-zinc-300 font-mono text-xs text-zinc-900 whitespace-nowrap tabular-nums align-top">
                          {formatDateDisplay(row.interventionDate)}
                        </td>
                        <td className="py-2.5 px-3 border border-zinc-300 font-mono text-xs font-bold text-zinc-950 whitespace-nowrap align-top">
                          {row.folioNumber}
                        </td>
                        <td className="py-2.5 px-3 border border-zinc-300 whitespace-nowrap align-top">
                          <span
                            className={`inline-block px-2 py-0.5 text-xs font-semibold rounded ${typeMeta.bgClass} ${typeMeta.textClass}`}
                          >
                            {typeMeta.shortLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 border border-zinc-300 text-zinc-800 align-top">
                          <div className="leading-snug">{row.description}</div>
                          {photoCount > 0 && (
                            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 mt-1">
                              <Camera className="w-3 h-3" />
                              {photoCount} {photoCount === 1 ? 'fotografía' : 'fotografías'}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 border border-zinc-300 font-mono text-xs font-semibold text-zinc-950 text-right whitespace-nowrap tabular-nums align-top">
                          {formatHourMeter(row.hourMeter)} h
                        </td>
                        <td className="py-2 px-3 border border-zinc-300 text-right whitespace-nowrap align-top">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailIntervention(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded hover:bg-zinc-100 whitespace-nowrap shrink-0"
                              title={`Ver detalle de la intervención ${row.folioNumber}`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Ver
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadFolioPdf(row)}
                              disabled={downloadingFolioId !== null}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-red-700 rounded hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                              title={`Informe técnico del folio ${row.folioNumber} (PDF o Word)`}
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              {isRowDownloading ? '...' : 'Informe'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Corporate Service Footer */}
        <footer className="bg-white border border-zinc-200 rounded-xl p-6 text-center space-y-2 shadow-xs">
          <div className="inline-flex items-center justify-center bg-red-700 text-white font-display font-extrabold text-xl px-7 py-2 rounded-full tracking-wider">
            {company?.companyName || 'SEIMCO'}
          </div>
          <div className="pt-1">
            <div className="text-sm font-bold text-zinc-950">REPORTE DE SERVICIO</div>
            <div className="text-xs font-semibold text-zinc-700 mt-0.5">
              {company?.legalName || 'SEIMCO ENGINEER GROUP SPA'}
            </div>
            <div className="text-xs text-zinc-500 mt-0.5">
              {company?.businessLine || 'Mantención y reparación de maquinaria pesada'}
            </div>
            {(company?.representativeName || company?.phone || company?.email) && (
              <div className="text-xs text-zinc-600 mt-2 space-y-0.5">
                {company?.representativeName && (
                  <div className="font-medium text-zinc-800">
                    {company.representativeName}
                    {company.representativeTitle ? ` · ${company.representativeTitle}` : ''}
                  </div>
                )}
                <div>
                  {company?.phone && <span>Fono: {company.phone}</span>}
                  {company?.phone && company?.email && <span className="mx-1.5">·</span>}
                  {company?.email && <span>Correo: {company.email}</span>}
                </div>
              </div>
            )}
          </div>
          <div className="pt-2 border-t border-zinc-100 flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
            <ShieldCheck className="w-3.5 h-3.5" />
            Consulta pública de solo lectura vinculada a código QR permanente
          </div>
        </footer>
        <AppFooter className="pt-2" />
      </main>

      {/* Read-Only Intervention Technical Detail & Photo Gallery Modal */}
      {detailIntervention && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-mono font-bold text-red-700">
                  FOLIO {detailIntervention.folioNumber} ·{' '}
                  {formatDateDisplay(detailIntervention.interventionDate)}
                </div>
                <h3 className="text-base font-bold text-zinc-950">
                  {WORK_TYPE_META[detailIntervention.workType]?.label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailIntervention(null)}
                className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto text-sm">
              <div className="grid grid-cols-2 gap-3 text-xs bg-zinc-50 border border-zinc-200 rounded-lg p-3">
                <div>
                  <span className="text-zinc-500">Horómetro registrado:</span>{' '}
                  <strong className="font-mono text-zinc-950">
                    {formatHourMeter(detailIntervention.hourMeter)} h
                  </strong>
                </div>
                <div>
                  <span className="text-zinc-500">Estado final:</span>{' '}
                  <strong className="text-zinc-950">
                    {OPERATIONAL_STATUS_META[detailIntervention.finalEquipmentStatus]?.label}
                  </strong>
                </div>
              </div>

              {detailIntervention.initialDiagnosis && (
                <div>
                  <div className="text-xs font-semibold text-zinc-500">Diagnóstico inicial</div>
                  <p className="text-zinc-800 mt-0.5">{detailIntervention.initialDiagnosis}</p>
                </div>
              )}

              {detailIntervention.faultDescription && (
                <div>
                  <div className="text-xs font-semibold text-zinc-500">Descripción de la falla</div>
                  <p className="text-zinc-800 mt-0.5">{detailIntervention.faultDescription}</p>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-zinc-500">Trabajos realizados</div>
                <p className="text-zinc-900 mt-0.5 leading-relaxed">
                  {detailIntervention.description}
                </p>
              </div>

              {detailIntervention.partsUsed && (
                <div>
                  <div className="text-xs font-semibold text-zinc-500">
                    Repuestos y materiales utilizados
                  </div>
                  <p className="text-zinc-800 mt-0.5">{detailIntervention.partsUsed}</p>
                </div>
              )}

              {detailIntervention.testsPerformed && (
                <div>
                  <div className="text-xs font-semibold text-zinc-500">Pruebas realizadas</div>
                  <p className="text-zinc-800 mt-0.5">{detailIntervention.testsPerformed}</p>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-zinc-500">Resultado final</div>
                <p className="font-medium text-zinc-900 mt-0.5">
                  {detailIntervention.finalResult}
                </p>
              </div>

              {detailIntervention.authorizedBy && (
                <div>
                  <div className="text-xs font-semibold text-zinc-500">
                    Trabajo autorizado / aprobado por
                  </div>
                  <p className="text-zinc-800 mt-0.5">{detailIntervention.authorizedBy}</p>
                </div>
              )}

              {detailIntervention.observations && (
                <div>
                  <div className="text-xs font-semibold text-zinc-500">Observaciones</div>
                  <p className="text-zinc-700 mt-0.5">{detailIntervention.observations}</p>
                </div>
              )}

              {detailIntervention.photos && detailIntervention.photos.length > 0 && (
                <div className="pt-2 border-t border-zinc-200 space-y-2.5">
                  <div className="text-xs font-bold text-zinc-900">
                    REGISTRO FOTOGRÁFICO ({detailIntervention.photos.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {detailIntervention.photos.map((ph, i) => (
                      <button
                        type="button"
                        key={ph.id || i}
                        onClick={() =>
                          setLightbox({
                            images: detailIntervention.photos!.map((p, n) => ({
                              src: p.imageData,
                              caption: p.caption || `Evidencia ${n + 1}`,
                            })),
                            index: i,
                          })
                        }
                        className="block w-full text-left border border-zinc-200 rounded-lg overflow-hidden bg-zinc-50 cursor-zoom-in hover:ring-2 hover:ring-red-600/40 transition"
                        aria-label={`Ver evidencia ${i + 1} en grande`}
                      >
                        <img loading="lazy" decoding="async"
                          src={ph.imageData}
                          alt={ph.caption || `Evidencia ${i + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full aspect-4/3 object-cover"
                        />
                        {ph.caption && (
                          <div className="px-2.5 py-1.5 text-xs text-zinc-600">{ph.caption}</div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          onIndexChange={(index) => setLightbox({ ...lightbox, index })}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
