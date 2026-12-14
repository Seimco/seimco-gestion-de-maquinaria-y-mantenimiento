import { FormEvent, useState } from 'react';
import { X } from 'lucide-react';
import { EquipmentFull, computeMaintenanceHealth, formatHourMeter, formatHoursOrNA } from '../types.ts';

interface MaintenancePlanModalProps {
  equipment: EquipmentFull;
  onClose: () => void;
  onSave: (equipmentId: number, payload: Record<string, unknown>) => Promise<void>;
}

export function MaintenancePlanModal({
  equipment,
  onClose,
  onSave,
}: MaintenancePlanModalProps) {
  const plan = equipment.maintenance;
  const [lastMaintenanceDate, setLastMaintenanceDate] = useState(plan?.lastMaintenanceDate || '');
  const [lastMaintenanceHours, setLastMaintenanceHours] = useState(
    String(plan?.lastMaintenanceHours ?? equipment.currentHourMeter)
  );
  const [intervalHours, setIntervalHours] = useState(String(plan?.intervalHours ?? 250));
  const [isManualNextHours, setIsManualNextHours] = useState(Boolean(plan?.isManualNextHours));
  const [manualNextHours, setManualNextHours] = useState(
    String(plan?.nextMaintenanceHours ?? equipment.currentHourMeter + 250)
  );
  const [warningThresholdHours, setWarningThresholdHours] = useState(
    String(plan?.warningThresholdHours ?? 30)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const nextCalc = isManualNextHours
    ? Number(manualNextHours) || 0
    : (Number(lastMaintenanceHours) || 0) + (Number(intervalHours) || 250);

  const previewHealth = computeMaintenanceHealth(equipment.currentHourMeter, {
    lastMaintenanceDate,
    lastMaintenanceHours: Number(lastMaintenanceHours) || 0,
    intervalHours: Number(intervalHours) || 250,
    nextMaintenanceHours: nextCalc,
    isManualNextHours,
    warningThresholdHours: Number(warningThresholdHours) || 30,
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave(equipment.id, {
        lastMaintenanceDate,
        lastMaintenanceHours: Number(lastMaintenanceHours) || 0,
        intervalHours: Number(intervalHours) || 250,
        isManualNextHours,
        nextMaintenanceHours: nextCalc,
        warningThresholdHours: Number(warningThresholdHours) || 30,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'No se pudo actualizar la pauta preventiva.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 bg-zinc-50">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">
              Configurar Mantención · {equipment.internalCode}
            </h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              {equipment.name} · Horómetro actual: {formatHoursOrNA(equipment.currentHourMeter, equipment.hasHourMeter !== false, ' hrs')}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-sm bg-red-50 border border-red-200 text-red-800 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Fecha Última Mantención
              </label>
              <input
                type="date"
                value={lastMaintenanceDate}
                onChange={(e) => setLastMaintenanceDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Horómetro Última Mantención
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={lastMaintenanceHours}
                onChange={(e) => setLastMaintenanceHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Intervalo Programado (hrs)
              </label>
              <input
                type="number"
                min={10}
                required
                value={intervalHours}
                onChange={(e) => setIntervalHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-zinc-700">Próximo Horómetro</label>
                <label className="inline-flex items-center gap-1 text-xs text-zinc-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isManualNextHours}
                    onChange={(e) => {
                      setIsManualNextHours(e.target.checked);
                      if (e.target.checked) setManualNextHours(String(nextCalc));
                    }}
                  />
                  Manual
                </label>
              </div>
              <input
                type="number"
                step="0.1"
                disabled={!isManualNextHours}
                value={isManualNextHours ? manualNextHours : nextCalc}
                onChange={(e) => setManualNextHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg disabled:bg-zinc-100 focus:outline-none focus:border-red-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Umbral Alerta Amarilla (hrs antes)
              </label>
              <input
                type="number"
                min={1}
                value={warningThresholdHours}
                onChange={(e) => setWarningThresholdHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div className={`p-3 rounded-lg border ${previewHealth.bgClass} ${previewHealth.borderClass}`}>
            <div className={`text-xs font-semibold ${previewHealth.textClass}`}>
              Vista previa del indicador: {previewHealth.label}
            </div>
            <div className={`text-xs mt-0.5 font-mono tabular-nums ${previewHealth.textClass}`}>
              {previewHealth.remainingHours > 0
                ? `Faltan ${formatHourMeter(previewHealth.remainingHours)} hrs para la próxima mantención.`
                : `Excedido por ${formatHourMeter(Math.abs(previewHealth.remainingHours))} hrs.`}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {saving ? 'Guardando...' : 'Guardar planificación'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
