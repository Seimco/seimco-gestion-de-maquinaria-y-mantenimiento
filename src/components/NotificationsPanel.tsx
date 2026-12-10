import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, X } from 'lucide-react';
import { EquipmentFull, InterventionRecord, WORK_TYPE_META } from '../types.ts';

/** Interventions registered in this window are shown as notifications. */
const WINDOW_DAYS = 30;
const MAX_ITEMS = 50;

interface ReadState {
  /** Everything registered up to this time counts as read. */
  lastReadAt: string;
  /** Individually opened notifications registered after lastReadAt. */
  readIds: number[];
}

function storageKey(userKey: string) {
  return `seimco_notif_read_${userKey}`;
}

function loadReadState(userKey: string): ReadState {
  try {
    const raw = localStorage.getItem(storageKey(userKey));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.lastReadAt === 'string' && Array.isArray(parsed?.readIds)) return parsed;
    }
  } catch {
    // ignore corrupt or unavailable storage
  }
  // First visit: the last 7 days start as unread
  return { lastReadAt: new Date(Date.now() - 7 * 86400000).toISOString(), readIds: [] };
}

function saveReadState(userKey: string, state: ReadState) {
  try {
    localStorage.setItem(storageKey(userKey), JSON.stringify(state));
  } catch {
    // storage full or blocked: read state lasts for this session only
  }
}

/** When the record was registered (falls back to the work date for old rows). */
function registeredAt(row: InterventionRecord): number {
  const t = Date.parse(row.createdAt || '');
  if (!Number.isNaN(t)) return t;
  const d = Date.parse(`${row.interventionDate}T12:00:00`);
  return Number.isNaN(d) ? 0 : d;
}

function timeAgo(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'ayer';
  if (d < 30) return `hace ${d} días`;
  return new Date(ms).toLocaleDateString('es-CL');
}

interface NotificationItem {
  id: number;
  at: number;
  unread: boolean;
  title: string;
  subtitle: string;
  equipmentId?: number;
}

export function useNotifications(
  interventions: InterventionRecord[],
  equipment: EquipmentFull[],
  userKey: string,
  currentUserName: string
) {
  const [readState, setReadState] = useState<ReadState>(() => loadReadState(userKey));

  useEffect(() => setReadState(loadReadState(userKey)), [userKey]);

  const items = useMemo<NotificationItem[]>(() => {
    const eqMap = new Map(equipment.map((e) => [e.id, e]));
    const since = Date.now() - WINDOW_DAYS * 86400000;
    const lastRead = Date.parse(readState.lastReadAt) || 0;
    const me = currentUserName.trim().toLowerCase();
    return interventions
      .map((row) => ({ row, at: registeredAt(row) }))
      .filter(({ row, at }) => at >= since && (row.createdBy || '').trim().toLowerCase() !== me)
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_ITEMS)
      .map(({ row, at }) => {
        const eq = row.equipmentId ? eqMap.get(row.equipmentId) : undefined;
        const type = WORK_TYPE_META[row.workType]?.shortLabel || row.workType;
        const detail = row.faultDescription?.trim() || row.description?.trim() || '';
        return {
          id: row.id,
          at,
          unread: at > lastRead && !readState.readIds.includes(row.id),
          title: `${eq?.internalCode || 'Equipo'}: ${type} · Folio ${row.folioNumber}`,
          subtitle: [eq?.name, eq?.client?.name, detail].filter(Boolean).join(' · '),
          equipmentId: eq?.id,
        };
      });
  }, [interventions, equipment, readState, currentUserName]);

  const unreadCount = items.filter((i) => i.unread).length;

  function update(next: ReadState) {
    setReadState(next);
    saveReadState(userKey, next);
  }

  return {
    items,
    unreadCount,
    markRead: (id: number) => {
      if (!readState.readIds.includes(id)) update({ ...readState, readIds: [...readState.readIds, id].slice(-500) });
    },
    markAllRead: () => update({ lastReadAt: new Date().toISOString(), readIds: [] }),
  };
}

type Notifications = ReturnType<typeof useNotifications>;

/** Sidebar row with the bell and unread badge. */
export function NotificationsButton({
  notifications,
  active,
  onClick,
}: {
  notifications: Notifications;
  active: boolean;
  onClick: () => void;
}) {
  const n = notifications.unreadCount;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      aria-expanded={active}
      className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors ${
        active ? 'bg-zinc-900 text-white' : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
      }`}
    >
      <span className="relative shrink-0">
        <Bell className="w-4 h-4" />
        {n > 0 && (
          <span className="absolute -top-2 -right-2.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-4 text-center ring-2 ring-zinc-950">
            {n > 9 ? '9+' : n}
          </span>
        )}
      </span>
      <span className="flex-1 text-left">Notificaciones</span>
    </button>
  );
}

/** Small bell for the mobile top bar. */
export function NotificationsBell({ notifications, onClick }: { notifications: Notifications; onClick: () => void }) {
  const n = notifications.unreadCount;
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative p-2 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-lg"
      aria-label={n > 0 ? `Notificaciones (${n} sin leer)` : 'Notificaciones'}
    >
      <Bell className="w-5 h-5" />
      {n > 0 && (
        <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-4 text-center ring-2 ring-white">
          {n > 9 ? '9+' : n}
        </span>
      )}
    </button>
  );
}

/** Popover beside the sidebar on desktop; full-height sheet on mobile. */
export function NotificationsPanel({
  notifications,
  onClose,
  onOpenEquipment,
}: {
  notifications: Notifications;
  onClose: () => void;
  onOpenEquipment: (equipmentId: number) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { items, unreadCount, markRead, markAllRead } = notifications;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60]" onClick={onClose}>
      <div className="absolute inset-0 bg-black/30 lg:bg-transparent" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-label="Notificaciones"
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-x-0 bottom-0 top-16 lg:top-auto lg:inset-x-auto lg:left-[16.5rem] lg:bottom-4 w-full lg:w-[23rem] lg:max-h-[min(36rem,calc(100vh-2rem))] bg-white rounded-t-2xl lg:rounded-xl shadow-2xl border border-zinc-200 flex flex-col overflow-hidden outline-none"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-zinc-950">Notificaciones</h2>
            <p className="text-[11px] text-zinc-500 whitespace-nowrap">
              {unreadCount > 0 ? `${unreadCount} sin leer` : 'Estás al día'} · últimos {WINDOW_DAYS} días
            </p>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-md whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Marcar leídas
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 rounded-md"
              aria-label="Cerrar notificaciones"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100">
          {items.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <Bell className="w-8 h-8 text-zinc-300 mx-auto" />
              <p className="mt-2 text-sm font-medium text-zinc-700">Sin novedades</p>
              <p className="text-xs text-zinc-500 mt-0.5">
                Aquí aparecerán las intervenciones registradas recientemente.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  markRead(item.id);
                  if (item.equipmentId) {
                    onOpenEquipment(item.equipmentId);
                    onClose();
                  }
                }}
                className={`w-full text-left px-4 py-3 flex gap-3 transition-colors hover:bg-zinc-50 ${
                  item.unread ? 'bg-red-50/40' : ''
                }`}
              >
                <span
                  className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${item.unread ? 'bg-red-600' : 'bg-transparent'}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-sm leading-snug ${item.unread ? 'font-bold text-zinc-950' : 'font-medium text-zinc-700'}`}
                  >
                    {item.title}
                  </span>
                  {item.subtitle && (
                    <span className="block text-xs text-zinc-500 mt-0.5 line-clamp-2">{item.subtitle}</span>
                  )}
                  <span className="block text-[11px] text-zinc-400 mt-1">{timeAgo(item.at)}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
