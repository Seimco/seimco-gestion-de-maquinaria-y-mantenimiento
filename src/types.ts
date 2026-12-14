export type OperationalStatus =
  | 'OPERATIVO'
  | 'OPERATIVO_CON_OBSERVACIONES'
  | 'FUERA_DE_SERVICIO'
  | 'EN_MANTENIMIENTO';

export type WorkType =
  | 'MANTENCION_PREVENTIVA'
  | 'MANTENCION_CORRECTIVA'
  | 'INSPECCION_TECNICA'
  | 'REPARACION'
  | 'DIAGNOSTICO';

export type MaintenanceHealth = 'VIGENTE' | 'PROXIMO' | 'VENCIDO';

/** Key of a category group (Vehículos, Grúas, ...): groups are managed by Admin and Manager. */
export type CategoryGroup = string;

/** Group of categories used by the report and maintenance filters. */
export interface EquipmentCategoryGroup {
  key: CategoryGroup;
  name: string;
}

/** Display name of a group key ('—' when it no longer exists). */
export function groupLabel(key: string | null | undefined, groups: EquipmentCategoryGroup[]): string {
  return groups.find((g) => g.key === key)?.name || '—';
}

/** Equipment category, managed by Admin and Manager. */
export interface EquipmentCategory {
  id: number;
  name: string;
  group: CategoryGroup;
  /** false = the equipment has no hour meter (e.g. semitrailers): hours show as N/A. */
  hasHourMeter: boolean;
}

/** Comparison key for category names: case, accents and spaces ignored. */
export function categoryKey(name?: string | null): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Text shown for an hour value, or N/A when the equipment has no hour meter. */
export function formatHoursOrNA(val: number | null | undefined, hasHourMeter = true, suffix = ' h'): string {
  return hasHourMeter ? `${formatHourMeter(val)}${suffix}` : 'N/A';
}

export interface AdminUser {
  id: number;
  uid?: string;
  username: string;
  email: string;
  fullName: string;
  role: string;
  isActive?: boolean;
  mustChangePassword?: boolean;
  title?: string;
  phone?: string;
  /** Team only: client ids this user may see (null = all) */
  allowedClientIds?: number[] | null;
  hasPassword?: boolean;
  createdAt?: string;
}

export interface ClientRecord {
  id: number;
  name: string;
  taxId: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  notes: string;
  createdAt: string;
}

export interface MaintenancePlan {
  id?: number;
  equipmentId?: number;
  lastMaintenanceDate: string;
  lastMaintenanceHours: number;
  intervalHours: number;
  nextMaintenanceHours: number;
  isManualNextHours?: boolean;
  estimatedNextDate?: string;
  warningThresholdHours: number;
}

export interface QrCodeRecord {
  id: number;
  equipmentId: number;
  qrToken: string;
  createdAt: string;
}

export interface InterventionPhoto {
  id?: number;
  imageData: string;
  caption?: string;
}

export interface EquipmentFull {
  id: number;
  clientId: number;
  internalCode: string;
  name: string;
  category: string;
  brand: string;
  model: string;
  serialNumber: string;
  manufactureYear: number | null;
  photoUrl: string;
  currentHourMeter: number;
  operationalStatus: OperationalStatus;
  createdAt: string;
  updatedAt: string;
  client: ClientRecord | null;
  maintenance: MaintenancePlan | null;
  qrCode: QrCodeRecord | null;
  interventionsCount: number;
  /** From the category catalogue (server side). */
  categoryGroup?: CategoryGroup | null;
  /** false when the category has no hour meter: hours show as N/A. Missing = true. */
  hasHourMeter?: boolean;
}

export interface InterventionRecord {
  id: number;
  equipmentId?: number;
  interventionDate: string;
  folioNumber: string;
  hourMeter: number;
  workType: WorkType;
  initialDiagnosis?: string;
  faultDescription?: string;
  description: string;
  partsUsed?: string;
  testsPerformed?: string;
  finalResult: string;
  finalEquipmentStatus: OperationalStatus;
  observations: string;
  authorizedBy?: string;
  photos?: InterventionPhoto[];
  /** Number of photos (lists omit the image data to stay light). */
  photoCount?: number;
  createdBy?: string;
  createdAt?: string;
}

export interface CompanySettings {
  id?: number;
  companyName: string;
  legalName: string;
  businessLine: string;
  representativeName: string;
  representativeTitle: string;
  /** Responsible saved in the company settings (reports may override representativeName with the signed-in user). */
  companyRepresentativeName?: string;
  phone: string;
  email: string;
  address: string;
}

export interface PublicEquipmentSheetData {
  qrToken: string;
  equipment: {
    internalCode: string;
    name: string;
    category: string;
    brand: string;
    model: string;
    serialNumber: string;
    manufactureYear: number | null;
    photoUrl: string;
    currentHourMeter: number;
    operationalStatus: OperationalStatus;
    clientName: string;
    hasHourMeter?: boolean;
  };
  maintenance: MaintenancePlan | null;
  interventions: InterventionRecord[];
  company: CompanySettings | null;
}

export const OPERATIONAL_STATUS_META: Record<
  OperationalStatus,
  { label: string; shortLabel: string; textClass: string; bgClass: string; borderClass: string; barColor: string }
> = {
  OPERATIVO: {
    label: 'Operativo',
    shortLabel: 'Operativo',
    textClass: 'text-emerald-800',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-300',
    barColor: '#15803d',
  },
  OPERATIVO_CON_OBSERVACIONES: {
    label: 'Operativo con observaciones',
    shortLabel: 'Con observaciones',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-300',
    barColor: '#b45309',
  },
  FUERA_DE_SERVICIO: {
    label: 'Fuera de servicio',
    shortLabel: 'Fuera de servicio',
    textClass: 'text-red-800',
    bgClass: 'bg-red-50',
    borderClass: 'border-red-300',
    barColor: '#b91c1c',
  },
  EN_MANTENIMIENTO: {
    label: 'En mantenimiento',
    shortLabel: 'En mantenimiento',
    textClass: 'text-blue-800',
    bgClass: 'bg-blue-50',
    borderClass: 'border-blue-300',
    barColor: '#1d4ed8',
  },
};

export const WORK_TYPE_META: Record<
  WorkType,
  { label: string; shortLabel: string; textClass: string; bgClass: string }
> = {
  MANTENCION_PREVENTIVA: {
    label: 'Mantención preventiva',
    shortLabel: 'Preventiva',
    textClass: 'text-emerald-800',
    bgClass: 'bg-emerald-50',
  },
  MANTENCION_CORRECTIVA: {
    label: 'Mantención correctiva',
    shortLabel: 'Correctiva',
    textClass: 'text-red-800',
    bgClass: 'bg-red-50',
  },
  INSPECCION_TECNICA: {
    label: 'Inspección técnica',
    shortLabel: 'Inspección',
    textClass: 'text-zinc-800',
    bgClass: 'bg-zinc-100',
  },
  REPARACION: {
    label: 'Reparación',
    shortLabel: 'Reparación',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50',
  },
  DIAGNOSTICO: {
    label: 'Diagnóstico',
    shortLabel: 'Diagnóstico',
    textClass: 'text-blue-800',
    bgClass: 'bg-blue-50',
  },
};

export function computeMaintenanceHealth(
  currentHours: number,
  plan: MaintenancePlan | null,
  hasHourMeter = true
): {
  status: MaintenanceHealth;
  label: string;
  remainingHours: number;
  /** true when the equipment has no hour meter: remaining hours are N/A (sorted last). */
  noHourMeter?: boolean;
  textClass: string;
  bgClass: string;
  borderClass: string;
} {
  if (!hasHourMeter) {
    return {
      status: 'VIGENTE',
      label: 'Sin horómetro',
      remainingHours: Number.MAX_SAFE_INTEGER,
      noHourMeter: true,
      textClass: 'text-zinc-700',
      bgClass: 'bg-zinc-100',
      borderClass: 'border-zinc-300',
    };
  }
  if (!plan) {
    return {
      status: 'VIGENTE',
      label: 'Sin pauta asignada',
      remainingHours: 0,
      textClass: 'text-zinc-700',
      bgClass: 'bg-zinc-100',
      borderClass: 'border-zinc-300',
    };
  }
  const remaining = Number((plan.nextMaintenanceHours - currentHours).toFixed(1));
  const threshold = plan.warningThresholdHours > 0 ? plan.warningThresholdHours : 30;

  if (remaining <= 0) {
    return {
      status: 'VENCIDO',
      label: 'Mantenimiento vencido',
      remainingHours: remaining,
      textClass: 'text-red-800',
      bgClass: 'bg-red-50',
      borderClass: 'border-red-300',
    };
  }
  if (remaining <= threshold) {
    return {
      status: 'PROXIMO',
      label: 'Mantenimiento próximo',
      remainingHours: remaining,
      textClass: 'text-amber-800',
      bgClass: 'bg-amber-50',
      borderClass: 'border-amber-300',
    };
  }
  return {
    status: 'VIGENTE',
    label: 'Mantenimiento vigente',
    remainingHours: remaining,
    textClass: 'text-emerald-800',
    bgClass: 'bg-emerald-50',
    borderClass: 'border-emerald-300',
  };
}

export function formatHourMeter(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '0';
  return new Intl.NumberFormat('es-CL', {
    maximumFractionDigits: 1,
  }).format(val);
}

/** Remaining hours to the next maintenance (next − current), or N/A without hour meter / plan. */
export function formatRemainingHours(
  health: { remainingHours: number; noHourMeter?: boolean },
  hasPlan: boolean,
  suffix = ' h'
): string {
  if (health.noHourMeter) return 'N/A';
  if (!hasPlan) return 'Sin pauta';
  return `${formatHourMeter(health.remainingHours)}${suffix}`;
}

export function formatDateDisplay(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const clean = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
  return clean;
}
