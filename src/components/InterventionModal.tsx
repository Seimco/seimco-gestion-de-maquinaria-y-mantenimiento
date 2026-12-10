import { ChangeEvent, FormEvent, useState } from 'react';
import { Camera, CheckCircle2, FileDown, Trash2, X } from 'lucide-react';
import {
  CompanySettings,
  EquipmentFull,
  InterventionPhoto,
  InterventionRecord,
  OperationalStatus,
  WorkType,
} from '../types.ts';

interface InterventionModalProps {
  equipmentList: EquipmentFull[];
  company?: CompanySettings | null;
  defaultEquipmentId?: number;
  editingIntervention?: InterventionRecord | null;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>, editId?: number) => Promise<InterventionRecord>;
}

export function InterventionModal({
  equipmentList,
  company,
  defaultEquipmentId,
  editingIntervention,
  onClose,
  onSave,
}: InterventionModalProps) {
  const isEdit = Boolean(editingIntervention);
  const initialEquipId =
    editingIntervention?.equipmentId || defaultEquipmentId || equipmentList[0]?.id || 0;
  const initialEquipment = equipmentList.find((e) => e.id === initialEquipId);

  const [equipmentId, setEquipmentId] = useState<number>(initialEquipId);
  const [interventionDate, setInterventionDate] = useState(
    editingIntervention?.interventionDate || new Date().toISOString().slice(0, 10)
  );
  const [folioNumber, setFolioNumber] = useState(editingIntervention?.folioNumber || '');
  const [hourMeter, setHourMeter] = useState(
    String(editingIntervention?.hourMeter ?? initialEquipment?.currentHourMeter ?? 0)
  );
  const [workType, setWorkType] = useState<WorkType>(
    editingIntervention?.workType || 'MANTENCION_PREVENTIVA'
  );
  const [initialDiagnosis, setInitialDiagnosis] = useState(
    editingIntervention?.initialDiagnosis || ''
  );
  const [faultDescription, setFaultDescription] = useState(
    editingIntervention?.faultDescription || ''
  );
  const [description, setDescription] = useState(editingIntervention?.description || '');
  const [partsUsed, setPartsUsed] = useState(editingIntervention?.partsUsed || '');
  const [testsPerformed, setTestsPerformed] = useState(
    editingIntervention?.testsPerformed || ''
  );
  const [finalResult, setFinalResult] = useState(editingIntervention?.finalResult || '');
  const [finalEquipmentStatus, setFinalEquipmentStatus] = useState<OperationalStatus>(
    editingIntervention?.finalEquipmentStatus || initialEquipment?.operationalStatus || 'OPERATIVO'
  );
  const [observations, setObservations] = useState(editingIntervention?.observations || '');
  const [authorizedBy, setAuthorizedBy] = useState(editingIntervention?.authorizedBy || '');
  const [photos, setPhotos] = useState<InterventionPhoto[]>(editingIntervention?.photos || []);
  const [syncEquipmentStatus, setSyncEquipmentStatus] = useState(true);
  const [updatePreventiveCycle, setUpdatePreventiveCycle] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [savedRecord, setSavedRecord] = useState<InterventionRecord | null>(null);
  const [error, setError] = useState('');

  const selectedEquipment = equipmentList.find((e) => e.id === equipmentId);

  function handleEquipmentChange(newId: number) {
    setEquipmentId(newId);
    const eq = equipmentList.find((item) => item.id === newId);
    if (eq && !isEdit) {
      setHourMeter(String(eq.currentHourMeter));
      setFinalEquipmentStatus(eq.operationalStatus);
    }
  }

  function compressImageFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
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
          if (!ctx) {
            reject(new Error('No se pudo procesar la imagen.'));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.7));
        };
        img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
        img.src = String(reader.result);
      };
      reader.onerror = () => reject(new Error('Error leyendo archivo.'));
      reader.readAsDataURL(file);
    });
  }

  async function handlePhotosUpload(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setError('');

    const availableSlots = 10 - photos.length;
    if (availableSlots <= 0) {
      setError('Máximo 10 fotografías por intervención.');
      return;
    }

    const toProcess = files.slice(0, availableSlots).filter((f) => f.type.startsWith('image/'));
    try {
      const compressed = await Promise.all(toProcess.map((f) => compressImageFile(f)));
      setPhotos((prev) => [
        ...prev,
        ...compressed.map((imageData) => ({ imageData, caption: '' })),
      ]);
    } catch (err: any) {
      setError(err.message || 'No se pudieron procesar una o más fotografías.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!equipmentId) {
      setError('Seleccione el equipo asociado.');
      return;
    }
    setSaving(true);
    try {
      const result = await onSave(
        {
          equipmentId,
          interventionDate,
          folioNumber: folioNumber.trim(),
          hourMeter: Number(hourMeter) || 0,
          workType,
          initialDiagnosis: initialDiagnosis.trim(),
          faultDescription: faultDescription.trim(),
          description: description.trim(),
          partsUsed: partsUsed.trim(),
          testsPerformed: testsPerformed.trim(),
          finalResult: finalResult.trim(),
          finalEquipmentStatus,
          observations: observations.trim(),
          authorizedBy: authorizedBy.trim(),
          photos,
          syncEquipmentStatus,
          updatePreventiveCycle,
        },
        editingIntervention?.id
      );
      setSavedRecord(result);
    } catch (err: any) {
      setError(err.message || 'No se pudo guardar la intervención.');
    } finally {
      setSaving(false);
    }
  }

  async function handleGeneratePdf(recordToExport?: InterventionRecord | null) {
    const target = recordToExport || editingIntervention;
    if (!target || !selectedEquipment) return;
    setGeneratingPdf(true);
    try {
      const { downloadServiceReportPdf } = await import('../lib/pdfGenerator.ts');
      await downloadServiceReportPdf({
        intervention: target,
        equipment: {
          internalCode: selectedEquipment.internalCode,
          name: selectedEquipment.name,
          clientName: selectedEquipment.client?.name || 'Cliente',
          clientTaxId: selectedEquipment.client?.taxId,
          brand: selectedEquipment.brand,
          model: selectedEquipment.model,
          serialNumber: selectedEquipment.serialNumber,
        },
        company,
      });
    } finally {
      setGeneratingPdf(false);
    }
  }

  if (savedRecord) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
        <div className="w-full max-w-md bg-white border border-zinc-200 rounded-xl shadow-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-zinc-950">
              {isEdit ? 'Intervención actualizada' : 'Intervención registrada correctamente'}
            </h2>
            <p className="text-xs text-zinc-600 mt-1">
              Folio <strong className="font-mono">{savedRecord.folioNumber}</strong> vinculado al
              equipo <strong className="font-mono">{selectedEquipment?.internalCode}</strong> y
              reflejado automáticamente en su ficha QR.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => handleGeneratePdf(savedRecord)}
              disabled={generatingPdf}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
            >
              <FileDown className="w-4 h-4" />
              {generatingPdf ? 'GENERANDO INFORME...' : 'GENERAR INFORME DE SERVICIO (PDF)'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full px-4 py-2 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50"
            >
              Cerrar y volver al panel
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="w-full max-w-3xl bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-hidden my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 bg-zinc-50">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">
              {isEdit
                ? `Editar Intervención · Folio ${editingIntervention?.folioNumber}`
                : 'Registrar Intervención / Mantenimiento'}
            </h2>
            <p className="text-xs text-zinc-600 mt-0.5">
              El registro y sus fotografías quedan vinculados permanentemente al equipo y su ficha QR.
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 text-sm bg-red-50 border border-red-200 text-red-800 rounded-lg">
              {error}
            </div>
          )}

          {/* Identificación */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Equipo Asociado *
              </label>
              <select
                required
                disabled={isEdit}
                value={equipmentId}
                onChange={(e) => handleEquipmentChange(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white disabled:bg-zinc-100 focus:outline-none focus:border-red-600"
              >
                <option value={0} disabled>
                  Seleccionar equipo...
                </option>
                {equipmentList.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.internalCode} · {eq.name} ({eq.client?.name || 'Sin cliente'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Fecha de Intervención *
              </label>
              <input
                type="date"
                required
                value={interventionDate}
                onChange={(e) => setInterventionDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Número de Folio *
              </label>
              <input
                type="text"
                required
                value={folioNumber}
                onChange={(e) => setFolioNumber(e.target.value)}
                placeholder="Ej. FM-2026-0028"
                className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Horómetro de Intervención *
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                required
                value={hourMeter}
                onChange={(e) => setHourMeter(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Tipo de Trabajo *
              </label>
              <select
                value={workType}
                onChange={(e) => setWorkType(e.target.value as WorkType)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
              >
                <option value="MANTENCION_PREVENTIVA">Mantención preventiva</option>
                <option value="MANTENCION_CORRECTIVA">Mantención correctiva</option>
                <option value="INSPECCION_TECNICA">Inspección técnica</option>
                <option value="REPARACION">Reparación</option>
                <option value="DIAGNOSTICO">Diagnóstico</option>
              </select>
            </div>
          </div>

          {/* Detalle técnico completo para el Informe de Servicio */}
          <div className="space-y-3.5 pt-2 border-t border-zinc-200">
            <h3 className="text-sm font-semibold text-zinc-900">Información Técnica del Servicio</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Diagnóstico Inicial
                </label>
                <textarea
                  rows={2}
                  value={initialDiagnosis}
                  onChange={(e) => setInitialDiagnosis(e.target.value)}
                  placeholder="Estado de recepción, parámetros iniciales o síntomas observados..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Descripción de la Falla (cuando corresponda)
                </label>
                <textarea
                  rows={2}
                  value={faultDescription}
                  onChange={(e) => setFaultDescription(e.target.value)}
                  placeholder="Detalle de falla detectada, fuga, desgaste o código de error..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Trabajos Realizados *
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalle técnico de las tareas ejecutadas..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Repuestos y Materiales Utilizados
                </label>
                <textarea
                  rows={2}
                  value={partsUsed}
                  onChange={(e) => setPartsUsed(e.target.value)}
                  placeholder="Ej. Filtro aceite LF9009, 15L aceite 15W-40, kit sellos..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Pruebas Realizadas
                </label>
                <textarea
                  rows={2}
                  value={testsPerformed}
                  onChange={(e) => setTestsPerformed(e.target.value)}
                  placeholder="Pruebas de presión, temperatura, carga o funcionamiento..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Resultado Final *
                </label>
                <input
                  type="text"
                  required
                  value={finalResult}
                  onChange={(e) => setFinalResult(e.target.value)}
                  placeholder="Ej. Equipo aprobado y operando sin fugas"
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Estado Final del Equipo *
                </label>
                <select
                  value={finalEquipmentStatus}
                  onChange={(e) => setFinalEquipmentStatus(e.target.value as OperationalStatus)}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white focus:outline-none focus:border-red-600"
                >
                  <option value="OPERATIVO">Operativo (Verde)</option>
                  <option value="OPERATIVO_CON_OBSERVACIONES">
                    Operativo con observaciones (Amarillo)
                  </option>
                  <option value="EN_MANTENIMIENTO">En mantenimiento (Azul)</option>
                  <option value="FUERA_DE_SERVICIO">Fuera de servicio (Rojo)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Trabajo Autorizado / Aprobado por
                </label>
                <input
                  type="text"
                  value={authorizedBy}
                  onChange={(e) => setAuthorizedBy(e.target.value)}
                  placeholder="Nombre o cargo de quien aprueba/autoriza el trabajo..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Observaciones Adicionales
                </label>
                <textarea
                  rows={2}
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  placeholder="Recomendaciones para el operador o próxima intervención..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
            </div>
          </div>

          {/* 3.1 REGISTRO FOTOGRÁFICO DE LA INTERVENCIÓN */}
          <div className="space-y-3 pt-2 border-t border-zinc-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-950">
                  REGISTRO FOTOGRÁFICO DE LA INTERVENCIÓN
                </h3>
                <p className="text-xs text-zinc-500">
                  Adjunte una o varias fotografías desde su computador o teléfono (máx. 10)
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 cursor-pointer whitespace-nowrap shrink-0">
                <Camera className="w-4 h-4" />
                Adjuntar fotografías
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotosUpload}
                  className="hidden"
                />
              </label>
            </div>

            {photos.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {photos.map((photo, idx) => (
                  <div
                    key={idx}
                    className="border border-zinc-200 rounded-lg overflow-hidden bg-zinc-50 flex flex-col"
                  >
                    <div className="relative aspect-4/3 bg-zinc-200">
                      <img loading="lazy" decoding="async"
                        src={photo.imageData}
                        alt={`Evidencia ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1.5 right-1.5 p-1.5 bg-black/70 text-white rounded hover:bg-red-700"
                        title="Eliminar fotografía"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={photo.caption || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPhotos((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, caption: val } : item))
                        );
                      }}
                      placeholder={`Descripción foto #${idx + 1} (opcional)`}
                      className="px-2.5 py-1.5 text-xs bg-white border-t border-zinc-200 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {!isEdit && (
            <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3.5 space-y-2 text-xs text-zinc-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncEquipmentStatus}
                  onChange={(e) => setSyncEquipmentStatus(e.target.checked)}
                />
                Actualizar automáticamente el estado operativo y horómetro actual del equipo
              </label>
              {workType === 'MANTENCION_PREVENTIVA' && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updatePreventiveCycle}
                    onChange={(e) => setUpdatePreventiveCycle(e.target.checked)}
                  />
                  Reiniciar ciclo de mantención preventiva (actualizar última mantención y calcular
                  próximo horómetro)
                </label>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-zinc-200">
            <div>
              {isEdit && editingIntervention && (
                <button
                  type="button"
                  onClick={() => handleGeneratePdf(editingIntervention)}
                  disabled={generatingPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold border border-zinc-900 text-zinc-900 rounded-lg hover:bg-zinc-100 whitespace-nowrap shrink-0"
                >
                  <FileDown className="w-4 h-4" />
                  {generatingPdf ? 'GENERANDO...' : 'GENERAR INFORME DE SERVICIO (PDF)'}
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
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
                {saving ? 'Guardando...' : isEdit ? 'Actualizar registro' : 'Guardar intervención'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
