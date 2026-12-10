import { ChangeEvent, FormEvent, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { ClientRecord, EquipmentFull, OperationalStatus } from '../types.ts';

interface EquipmentFormModalProps {
  clients: ClientRecord[];
  initialEquipment: EquipmentFull | null;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>, id?: number) => Promise<void>;
}

const PRESET_PHOTOS = [
  { label: 'Grúa Horquilla', url: '/src/assets/images/equip_forklift_komatsu_1796778923076.jpg' },
  { label: 'Excavadora', url: '/src/assets/images/equip_excavator_cat_1796778923741.jpg' },
  { label: 'Generador', url: '/src/assets/images/equip_generator_diesel_1796778923963.jpg' },
  { label: 'Cargador Frontal', url: '/src/assets/images/equip_loader_wheel_1796778923828.jpg' },
];

export function EquipmentFormModal({
  clients,
  initialEquipment,
  onClose,
  onSave,
}: EquipmentFormModalProps) {
  const isEdit = Boolean(initialEquipment);

  const [clientId, setClientId] = useState<number>(
    initialEquipment?.clientId || clients[0]?.id || 0
  );
  const [internalCode, setInternalCode] = useState(initialEquipment?.internalCode || '');
  const [name, setName] = useState(initialEquipment?.name || '');
  const [category, setCategory] = useState(initialEquipment?.category || 'Grúa Horquilla');
  const [brand, setBrand] = useState(initialEquipment?.brand || '');
  const [model, setModel] = useState(initialEquipment?.model || '');
  const [serialNumber, setSerialNumber] = useState(initialEquipment?.serialNumber || '');
  const [manufactureYear, setManufactureYear] = useState(
    initialEquipment?.manufactureYear ? String(initialEquipment.manufactureYear) : ''
  );
  const [photoUrl, setPhotoUrl] = useState(initialEquipment?.photoUrl || '');
  const [currentHourMeter, setCurrentHourMeter] = useState(
    String(initialEquipment?.currentHourMeter ?? 0)
  );
  const [operationalStatus, setOperationalStatus] = useState<OperationalStatus>(
    initialEquipment?.operationalStatus || 'OPERATIVO'
  );

  // Preventive maintenance fields
  const [lastMaintenanceDate, setLastMaintenanceDate] = useState(
    initialEquipment?.maintenance?.lastMaintenanceDate || ''
  );
  const [lastMaintenanceHours, setLastMaintenanceHours] = useState(
    String(initialEquipment?.maintenance?.lastMaintenanceHours ?? 0)
  );
  const [intervalHours, setIntervalHours] = useState(
    String(initialEquipment?.maintenance?.intervalHours ?? 250)
  );
  const [isManualNextHours, setIsManualNextHours] = useState(
    Boolean(initialEquipment?.maintenance?.isManualNextHours)
  );
  const [manualNextHours, setManualNextHours] = useState(
    String(initialEquipment?.maintenance?.nextMaintenanceHours ?? 250)
  );
  const [warningThresholdHours, setWarningThresholdHours] = useState(
    String(initialEquipment?.maintenance?.warningThresholdHours ?? 30)
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const computedNextHours = isManualNextHours
    ? Number(manualNextHours) || 0
    : (Number(lastMaintenanceHours) || 0) + (Number(intervalHours) || 250);

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Seleccione un archivo de imagen válido (JPG, PNG o WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 960;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setPhotoUrl(canvas.toDataURL('image/jpeg', 0.72));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!clientId) {
      setError('Debe crear o seleccionar un cliente propietario primero.');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          clientId,
          internalCode: internalCode.trim().toUpperCase(),
          name: name.trim(),
          category: category.trim(),
          brand: brand.trim(),
          model: model.trim(),
          serialNumber: serialNumber.trim(),
          manufactureYear: manufactureYear ? Number(manufactureYear) : null,
          photoUrl: photoUrl.trim(),
          currentHourMeter: Number(currentHourMeter) || 0,
          operationalStatus,
          lastMaintenanceDate,
          lastMaintenanceHours: Number(lastMaintenanceHours) || 0,
          intervalHours: Number(intervalHours) || 250,
          isManualNextHours,
          nextMaintenanceHours: computedNextHours,
          warningThresholdHours: Number(warningThresholdHours) || 30,
        },
        initialEquipment?.id
      );
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error al guardar el equipo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-3xl bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 bg-zinc-50">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">
              {isEdit ? `Editar Equipo · ${initialEquipment?.internalCode}` : 'Registrar Nuevo Equipo'}
            </h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              {isEdit
                ? 'Las modificaciones se reflejan automáticamente en la ficha QR permanente sin alterar el código QR.'
                : 'Al crear el equipo se genera automáticamente su código QR permanente y su plan preventivo.'}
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

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 text-sm bg-red-50 border border-red-200 text-red-800 rounded-lg">
              {error}
            </div>
          )}

          {/* Identificación y Datos Técnicos */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 border-b border-zinc-200 pb-2 mb-4">
              Identificación y Especificaciones Técnicas
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Código Interno *
                </label>
                <input
                  type="text"
                  required
                  value={internalCode}
                  onChange={(e) => setInternalCode(e.target.value)}
                  placeholder="Ej. GH-105"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Nombre del Equipo *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Grúa Horquilla 3.0 Ton"
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Cliente o Empresa Propietaria *
                </label>
                <select
                  required
                  value={clientId}
                  onChange={(e) => setClientId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                >
                  <option value={0} disabled>
                    Seleccionar cliente...
                  </option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Categoría *</label>
                <input
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Grúa Horquilla / Excavadora / Camión"
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Marca *</label>
                <input
                  type="text"
                  required
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Ej. Komatsu"
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Modelo *</label>
                <input
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Ej. FG30T-17"
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Número de Serie *
                </label>
                <input
                  type="text"
                  required
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="Ej. KMT-333842"
                  className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Año de Fabricación
                </label>
                <input
                  type="number"
                  min={1960}
                  max={2035}
                  value={manufactureYear}
                  onChange={(e) => setManufactureYear(e.target.value)}
                  placeholder="2022"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Horómetro Actual (hrs/km) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  required
                  value={currentHourMeter}
                  onChange={(e) => setCurrentHourMeter(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Estado Operativo *
                </label>
                <select
                  value={operationalStatus}
                  onChange={(e) => setOperationalStatus(e.target.value as OperationalStatus)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                >
                  <option value="OPERATIVO">Operativo (Verde)</option>
                  <option value="OPERATIVO_CON_OBSERVACIONES">
                    Operativo con observaciones (Amarillo)
                  </option>
                  <option value="EN_MANTENIMIENTO">En mantenimiento (Azul)</option>
                  <option value="FUERA_DE_SERVICIO">Fuera de servicio (Rojo)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Fotografía del Equipo */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 border-b border-zinc-200 pb-2 mb-4">
              Fotografía del Equipo
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
              <div className="sm:col-span-4">
                <div className="aspect-4/3 bg-zinc-100 border border-zinc-200 rounded-lg overflow-hidden flex items-center justify-center">
                  {photoUrl ? (
                    <img loading="lazy" decoding="async"
                      src={photoUrl}
                      alt="Vista previa del equipo"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xs text-zinc-500">Sin fotografía</span>
                  )}
                </div>
              </div>
              <div className="sm:col-span-8 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 cursor-pointer transition-colors whitespace-nowrap shrink-0">
                    <ImagePlus className="w-4 h-4" />
                    Subir fotografía desde equipo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      className="px-3 py-2 text-xs font-medium text-zinc-700 border border-zinc-300 rounded-lg hover:bg-zinc-100"
                    >
                      Quitar foto
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-600 mb-1">
                    O ingresar URL de imagen
                  </label>
                  <input
                    type="text"
                    value={photoUrl.startsWith('data:') || photoUrl.startsWith('/api/photo/') ? '' : photoUrl}
                    onChange={(e) => setPhotoUrl(e.target.value)}
                    placeholder="https://... o seleccione una imagen de flota"
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_PHOTOS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setPhotoUrl(preset.url)}
                      className="px-2.5 py-1 text-xs bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded transition-colors whitespace-nowrap shrink-0"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Planificación de Mantención Preventiva */}
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 border-b border-zinc-200 pb-2 mb-4">
              Control de Próximas Mantenciones
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
                  step="1"
                  min={10}
                  value={intervalHours}
                  onChange={(e) => setIntervalHours(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-zinc-700">
                    Próximo Horómetro Mant.
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs text-zinc-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isManualNextHours}
                      onChange={(e) => {
                        setIsManualNextHours(e.target.checked);
                        if (e.target.checked) {
                          setManualNextHours(String(computedNextHours));
                        }
                      }}
                    />
                    Manual
                  </label>
                </div>
                <input
                  type="number"
                  step="0.1"
                  disabled={!isManualNextHours}
                  value={isManualNextHours ? manualNextHours : computedNextHours}
                  onChange={(e) => setManualNextHours(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg disabled:bg-zinc-100 disabled:text-zinc-600 focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Alerta Amarilla (hrs antes)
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
              {saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Registrar equipo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
