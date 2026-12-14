import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, ClipboardPlus, FileDown, QrCode, Wrench, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { ImageLightbox, LightboxImage } from './ImageLightbox.tsx';
import {
  CompanySettings,
  EquipmentFull,
  InterventionRecord,
  OPERATIONAL_STATUS_META,
  WORK_TYPE_META,
  computeMaintenanceHealth,
  formatDateDisplay,
  formatHourMeter,
  formatHoursOrNA,
} from '../types.ts';

interface EquipmentDetailDrawerProps {
  equipment: EquipmentFull;
  company: CompanySettings | null;
  refreshTrigger?: number;
  onClose: () => void;
  onAddIntervention: (equipmentId: number) => void;
  onOpenQrModal: (equipment: EquipmentFull) => void;
  onOpenMaintenanceModal: (equipment: EquipmentFull) => void;
  /** Cliente profile: hide the buttons that change data. */
  readOnly?: boolean;
  /** Place of this equipment in the list it was opened from (0-based). */
  position?: { index: number; total: number };
  /** Go to the previous / next equipment (undefined at the ends of the list). */
  onPrev?: () => void;
  onNext?: () => void;
}

export function EquipmentDetailDrawer({
  equipment,
  company,
  refreshTrigger,
  onClose,
  onAddIntervention,
  onOpenQrModal,
  readOnly = false,
  onOpenMaintenanceModal,
  position,
  onPrev,
  onNext,
}: EquipmentDetailDrawerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const touchRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const [slideFrom, setSlideFrom] = useState<'left' | 'right' | null>(null);
  const [dragX, setDragX] = useState(0);
  const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(null);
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

  // New equipment: start at the top of the panel.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [equipment.id]);

  function goPrev() {
    if (!onPrev) return;
    setSlideFrom('left');
    onPrev();
  }
  function goNext() {
    if (!onNext) return;
    setSlideFrom('right');
    onNext();
  }

  // Arrow keys on desktop (not while the photo viewer is open).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (lightbox) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function handleTouchStart(e: React.TouchEvent) {
    if (lightbox || e.touches.length !== 1) {
      touchRef.current = null;
      return;
    }
    touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }
  function handleTouchMove(e: React.TouchEvent) {
    const start = touchRef.current;
    if (!start || lightbox) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      // Resist when there is nothing in that direction.
      const blocked = (dx > 0 && !onPrev) || (dx < 0 && !onNext);
      setDragX(blocked ? dx * 0.2 : dx * 0.6);
    } else if (dragX !== 0 && Math.abs(dy) > Math.abs(dx)) {
      setDragX(0);
    }
  }
  function handleTouchEnd(e: React.TouchEvent) {
    const start = touchRef.current;
    touchRef.current = null;
    setDragX(0);
    if (!start || lightbox) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const fast = Date.now() - start.t < 300 && Math.abs(dx) > 40;
    if ((Math.abs(dx) > 70 || fast) && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) goNext();
      else goPrev();
    }
  }

  const statusMeta = OPERATIONAL_STATUS_META[equipment.operationalStatus];
  const maintHealth = computeMaintenanceHealth(equipment.currentHourMeter, equipment.maintenance, equipment.hasHourMeter !== false);

  async function handleExportHistory() {
    setExportingHistory(true);
    try {
      const { downloadEquipmentHistoryPdf } = await import('../lib/pdfGenerator.ts');
      await downloadEquipmentHistoryPdf({
        internalCode: equipment.internalCode,
        name: equipment.name,
        clientName: equipment.client?.name || 'Cliente',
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
      setExportingHistory(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-xs">
      <div
        className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-zinc-200 flex flex-col overflow-hidden"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          touchRef.current = null;
          setDragX(0);
        }}
      >
        <div
          className="px-4 sm:px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between gap-4"
          style={{ paddingTop: 'calc(1rem + env(safe-area-inset-top))' }}
        >
          <div className="min-w-0">
            <div className="text-xs font-mono font-semibold text-red-700">
              {equipment.internalCode} · {equipment.client?.name}
            </div>
            <h2 className="text-lg font-bold text-zinc-900 truncate">{equipment.name}</h2>
          </div>
          {position && position.total > 1 && (
            <div className="ml-auto flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={goPrev}
                disabled={!onPrev}
                className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70 transition-colors disabled:opacity-30 disabled:pointer-events-none"
                aria-label="Equipo anterior"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="text-xs font-semibold text-zinc-500 tabular-nums min-w-[3.25rem] text-center">
                {position.index + 1} / {position.total}
              </span>
              <button
                type="button"
                onClick={goNext}
                disabled={!onNext}
                className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70 transition-colors disabled:opacity-30 disabled:pointer-events-none"
                aria-label="Equipo siguiente"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-200/70 transition-colors"
            aria-label="Cerrar panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          ref={scrollRef}
          key={equipment.id}
          className={`flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-6 ${
            dragX === 0 && slideFrom === 'right' ? 'drawer-slide-from-right' : ''
          } ${dragX === 0 && slideFrom === 'left' ? 'drawer-slide-from-left' : ''}`}
          style={{
            paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))',
            transform: dragX ? `translateX(${dragX}px)` : undefined,
            touchAction: 'pan-y',
          }}
          onAnimationEnd={() => setSlideFrom(null)}
        >
          {/* Top summary */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="w-full sm:w-64 h-52 sm:h-48 shrink-0 bg-zinc-100 border border-zinc-200 rounded-lg overflow-hidden flex items-center justify-center">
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
                  <span className="text-xs text-zinc-500">Sin fotografía</span>
                )}
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                  <div className="min-w-0">
                    <div className="text-zinc-500">Marca / Modelo</div>
                    <div className="font-semibold text-zinc-900 break-words">
                      {equipment.brand} {equipment.model}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-zinc-500">N° de Serie</div>
                    <div className="font-mono font-semibold text-zinc-900 break-all">
                      {equipment.serialNumber}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-zinc-500">Categoría / Año</div>
                    <div className="font-medium text-zinc-900 break-words">
                      {equipment.category} · {equipment.manufactureYear || '—'}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-zinc-500">Horómetro Actual</div>
                    <div className="font-mono font-bold text-base text-zinc-950 tabular-nums">
                      {formatHoursOrNA(equipment.currentHourMeter, equipment.hasHourMeter !== false)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2 mt-auto">
                  <span
                    className={`flex w-full items-center justify-center px-2.5 py-1 text-xs font-semibold border rounded ${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`}
                  >
                    {statusMeta.label}
                  </span>
                  <span
                    className={`flex w-full items-center justify-center px-2.5 py-1 text-xs font-semibold border rounded ${maintHealth.bgClass} ${maintHealth.textClass} ${maintHealth.borderClass}`}
                  >
                    {maintHealth.label}
                  </span>
                </div>
              </div>
            </div>

            <div className={`grid grid-cols-1 gap-2 ${readOnly ? '' : 'sm:grid-cols-3'}`}>
              <button
                type="button"
                hidden={readOnly}
                onClick={() => onAddIntervention(equipment.id)}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 text-sm font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 whitespace-nowrap"
              >
                <ClipboardPlus className="w-4 h-4" />
                Registrar intervención
              </button>
              <button
                type="button"
                onClick={() => onOpenQrModal(equipment)}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 text-sm font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 whitespace-nowrap"
              >
                <QrCode className="w-4 h-4" />
                Código QR
              </button>
              <button
                type="button"
                hidden={readOnly}
                onClick={() => onOpenMaintenanceModal(equipment)}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 text-sm font-medium bg-white border border-zinc-300 text-zinc-800 rounded-lg hover:bg-zinc-50 whitespace-nowrap"
              >
                <Wrench className="w-4 h-4" />
                Pauta mantención
              </button>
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
                  {maintHealth.noHourMeter
                    ? 'N/A'
                    : maintHealth.remainingHours > 0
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
                disabled={exportingHistory || loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                {exportingHistory ? 'Generando...' : loading ? 'Cargando...' : 'Informe'}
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
                            onClick={async () => {
                              const { downloadServiceReportPdf } = await import('../lib/pdfGenerator.ts');
                              await downloadServiceReportPdf({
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
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-zinc-300 text-zinc-800 rounded hover:bg-zinc-100 whitespace-nowrap"
                            title="Informe de servicio (PDF o Word)"
                          >
                            <FileDown className="w-3 h-3" />
                            Informe
                          </button>
                        </div>
                      </div>

                      <p className="text-sm text-zinc-800">{item.description}</p>

                      {item.photos && item.photos.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {item.photos.map((ph, i) => (
                            <button
                              type="button"
                              key={ph.id || i}
                              onClick={() =>
                                setLightbox({
                                  images: item.photos!.map((p, n) => ({
                                    src: p.imageData,
                                    caption: p.caption || `Folio ${item.folioNumber} · Foto ${n + 1}`,
                                  })),
                                  index: i,
                                })
                              }
                              className="w-20 h-16 rounded border border-zinc-200 overflow-hidden bg-zinc-100 cursor-zoom-in hover:ring-2 hover:ring-red-600/40 transition"
                              aria-label={`Ver foto ${i + 1} en grande`}
                            >
                              <img loading="lazy" decoding="async"
                                src={ph.imageData}
                                alt={ph.caption || `Foto ${i + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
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
