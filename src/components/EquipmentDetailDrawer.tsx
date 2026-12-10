import { useEffect, useState } from 'react';
import { Camera, ClipboardPlus, FileDown, Pencil, QrCode, Trash2, Wrench, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { downloadEquipmentHistoryPdf, downloadServiceReportPdf } from '../lib/pdfGenerator.ts';
import {
  CompanySettings,
  EquipmentFull,
  InterventionRecord,
  OPERATIONAL_STATUS_META,
  WORK_TYPE_META,
  computeMaintenanceHealth,
  formatDateDisplay,
  formatHourMeter,
} from '../types.ts';

interface EquipmentDetailDrawerProps {
  equipment: EquipmentFull;
  company: CompanySettings | null;
  refreshTrigger?: number;
  onClose: () => void;
  onAddIntervention: (equipmentId: number) => void;
  onEditIntervention: (item: InterventionRecord) => void;
  onDeleteIntervention: (item: InterventionRecord) => void;
  onOpenQrModal: (equipment: EquipmentFull) => void;
  onOpenMaintenanceModal: (equipment: EquipmentFull) => void;
}

export function EquipmentDetailDrawer({
  equipment,
  company,
  refreshTrigger,
  onClose,
  onAddIntervention,
  onEditIntervention,
  onDeleteIntervention,
  onOpenQrModal,
  onOpenMaintenanceModal,
}: EquipmentDetailDrawerProps) {
  const [interventions, setInterventions] = useState<InterventionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingHistory, setExportingHistory] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<InterventionRecord[]>(`/api/admin/equipment/${equipment.id}/interventions`)
      .then((rows) => {
        if (active) setInterventions(rows);
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [equipment.id, equipment.interventionsCount, equipment.updatedAt, refreshTrigger]);

  const statusMeta = OPERATIONAL_STATUS_META[equipment.operationalStatus];
  const maintHealth = computeMaintenanceHealth(equipment.currentHourMeter, equipment.maintenance);

  async function handleExportHistory() {
    setExportingHistory(true);
    try {
      await downloadEquipmentHistoryPdf({
        internalCode: equipment.internalCode,
        name: equipment.name,
        clientName: equipment.client?.name || 'Cliente',
        brand: equipment.brand,
        model: equipment.model,
        serialNumber: equipment.serialNumber,
        manufactureYear: equipment.manufactureYear,
        currentHourMeter: equipment.currentHourMeter,
        operationalStatus: equipment.operationalStatus,
        photoUrl: equipment.photoUrl,
        interventions,
        company,
      });
    } finally {
      setExportingHistory(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-zinc-200 flex flex-col">
        <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-mono font-semibold text-red-700">
              {equipment.internalCode} · {equipment.client?.name}
            </div>
            <h2 className="text-lg font-bold text-zinc-900 truncate">{equipment.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70 transition-colors"
            aria-label="Cerrar panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Top summary */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
            <div className="sm:col-span-5 aspect-4/3 bg-zinc-100 border border-zinc-200 rounded-lg overflow-hidden flex items-center justify-center">
              {equipment.photoUrl ? (
                <img
                  src={equipment.photoUrl}
                  alt={equipment.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs text-zinc-500">Sin fotografía</span>
              )}
            </div>

            <div className="sm:col-span-7 flex flex-col justify-between gap-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-zinc-500">Marca / Modelo</div>
                  <div className="font-semibold text-zinc-900">
                    {equipment.brand} {equipment.model}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">N° de Serie</div>
                  <div className="font-mono font-semibold text-zinc-900">
                    {equipment.serialNumber}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Categoría / Año</div>
                  <div className="font-medium text-zinc-900">
                    {equipment.category} · {equipment.manufactureYear || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Horómetro Actual</div>
                  <div className="font-mono font-bold text-base text-zinc-950 tabular-nums">
                    {formatHourMeter(equipment.currentHourMeter)} h
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <span
                  className={`inline-flex items-center px-2.5 py-1 text-xs font-semibold border rounded ${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`}
                >
                  {statusMeta.label}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-1 text-xs font-semibold border rounded ${maintHealth.bgClass} ${maintHealth.textClass} ${maintHealth.borderClass}`}
                >
                  {maintHealth.label}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onAddIntervention(equipment.id)}
                  className="inline-flex items-center justify-center gap-1.5 w-[170.154404px] h-[25px] px-3 py-0 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 whitespace-nowrap shrink-0"
                >
                  <ClipboardPlus className="w-3.5 h-3.5" />
                  Registrar intervención
                </button>
                <button
                  type="button"
                  onClick={() => onOpenQrModal(equipment)}
                  className="inline-flex items-center justify-center gap-1.5 h-[25px] px-3 py-0 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 whitespace-nowrap shrink-0"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Código QR
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMaintenanceModal(equipment)}
                  className="inline-flex items-center justify-center gap-1.5 w-[149.669113px] h-[18px] px-3 py-0 text-xs font-medium bg-white border border-zinc-300 text-zinc-800 rounded-lg hover:bg-zinc-50 whitespace-nowrap shrink-0"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Pauta mantención
                </button>
              </div>
            </div>
          </div>

          {/* Maintenance Schedule Summary */}
          <div className="border border-zinc-200 rounded-lg p-4 bg-zinc-50/70">
            <div className="text-xs font-semibold text-zinc-900 mb-3">
              Control de Mantenimiento Preventivo
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-zinc-500">Última mantención</div>
                <div className="font-mono font-semibold text-zinc-900">
                  {formatDateDisplay(equipment.maintenance?.lastMaintenanceDate)}
                </div>
                <div className="font-mono text-zinc-600 tabular-nums">
                  {formatHourMeter(equipment.maintenance?.lastMaintenanceHours)} h
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Intervalo</div>
                <div className="font-mono font-semibold text-zinc-900 tabular-nums">
                  Cada {formatHourMeter(equipment.maintenance?.intervalHours)} h
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Próximo horómetro</div>
                <div className="font-mono font-bold text-zinc-950 tabular-nums">
                  {formatHourMeter(equipment.maintenance?.nextMaintenanceHours)} h
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Margen restante</div>
                <div className={`font-mono font-bold tabular-nums ${maintHealth.textClass}`}>
                  {maintHealth.remainingHours > 0
                    ? `${formatHourMeter(maintHealth.remainingHours)} h`
                    : `Vencido (${formatHourMeter(Math.abs(maintHealth.remainingHours))} h)`}
                </div>
              </div>
            </div>
          </div>

          {/* Chronological Interventions */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Historial de Intervenciones ({interventions.length})
              </h3>
              <button
                type="button"
                onClick={handleExportHistory}
                disabled={exportingHistory}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingHistory ? 'Generando...' : 'DESCARGAR HISTORIAL DEL EQUIPO (PDF)'}
              </button>
            </div>

            {loading ? (
              <div className="space-y-2">
                <div className="h-16 bg-zinc-100 rounded-lg animate-pulse" />
                <div className="h-16 bg-zinc-100 rounded-lg animate-pulse" />
              </div>
            ) : interventions.length === 0 ? (
              <div className="border border-dashed border-zinc-300 rounded-lg p-6 text-center text-sm text-zinc-500">
                Este equipo aún no registra intervenciones técnicas.
              </div>
            ) : (
              <div className="space-y-3">
                {interventions.map((item) => {
                  const typeMeta = WORK_TYPE_META[item.workType];
                  return (
                    <div
                      key={item.id}
                      className="border border-zinc-200 rounded-lg p-4 bg-white space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-zinc-900">
                            {formatDateDisplay(item.interventionDate)}
                          </span>
                          <span aria-hidden="true" className="text-zinc-400">
                            ·
                          </span>
                          <span className="font-mono text-zinc-700">Folio {item.folioNumber}</span>
                          <span aria-hidden="true" className="text-zinc-400">
                            ·
                          </span>
                          <span className="font-mono text-zinc-700 tabular-nums">
                            {formatHourMeter(item.hourMeter)} h
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 text-xs font-semibold rounded ${typeMeta.bgClass} ${typeMeta.textClass}`}
                          >
                            {typeMeta.shortLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              downloadServiceReportPdf({
                                intervention: item,
                                equipment: {
                                  internalCode: equipment.internalCode,
                                  name: equipment.name,
                                  clientName: equipment.client?.name || 'Cliente',
                                  clientTaxId: equipment.client?.taxId,
                                  brand: equipment.brand,
                                  model: equipment.model,
                                  serialNumber: equipment.serialNumber,
                                },
                                company,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-zinc-300 text-zinc-800 rounded hover:bg-zinc-100 whitespace-nowrap"
                            title="Generar Informe de Servicio PDF"
                          >
                            <FileDown className="w-3 h-3" />
                            Informe PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteIntervention(item)}
                            className="p-1.5 text-zinc-500 hover:text-red-700 rounded hover:bg-red-50 transition-colors"
                            title="Eliminar registro de intervención"
                            aria-label="Eliminar registro de intervención"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditIntervention(item)}
                            className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded hover:bg-zinc-100"
                            title="Editar intervención"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-sm text-zinc-800">{item.description}</p>

                      {item.photos && item.photos.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {item.photos.map((ph, i) => (
                            <div
                              key={ph.id || i}
                              className="w-20 h-16 rounded border border-zinc-200 overflow-hidden bg-zinc-100"
                            >
                              <img
                                src={ph.imageData}
                                alt={ph.caption || `Foto ${i + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="text-xs text-zinc-600 pt-1 border-t border-zinc-100 flex flex-wrap justify-between gap-2">
                        <span>
                          <strong className="text-zinc-800">Resultado:</strong> {item.finalResult}
                        </span>
                        <span className="font-medium text-zinc-700">
                          Estado final: {OPERATIONAL_STATUS_META[item.finalEquipmentStatus]?.label}
                        </span>
                      </div>

                      {item.authorizedBy && (
                        <div className="text-xs text-zinc-600">
                          <strong className="text-zinc-800">Autorizado / Aprobado por:</strong>{' '}
                          {item.authorizedBy}
                        </div>
                      )}

                      {item.observations && (
                        <div className="text-xs text-zinc-500">Obs: {item.observations}</div>
                      )}

                      {item.photos && item.photos.length > 0 && (
                        <div className="text-[11px] text-zinc-500 inline-flex items-center gap-1">
                          <Camera className="w-3 h-3" />
                          {item.photos.length} fotografía(s) adjunta(s)
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
