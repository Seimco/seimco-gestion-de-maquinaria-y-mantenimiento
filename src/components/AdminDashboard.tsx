import {
  FormEvent,
  MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { setWordExportAllowed } from '../lib/pdfPreview.ts';
import {
  ArrowLeft,
  Building2,
  Camera,
  ClipboardList,
  ClipboardPlus,
  Columns3,
  Eye,
  FileDown,
  Gauge,
  Images,
  LayoutGrid,
  List,
  LogOut,
  Menu,
  MoreHorizontal,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Truck,
  UserRound,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  AdminUser,
  CategoryGroup,
  EquipmentCategoryGroup,
  ClientRecord,
  CompanySettings,
  EquipmentCategory,
  EquipmentFull,
  InterventionRecord,
  MaintenanceHealth,
  OPERATIONAL_STATUS_META,
  OperationalStatus,
  WORK_TYPE_META,
  computeMaintenanceHealth,
  formatDateDisplay,
  formatHourMeter,
  formatHoursOrNA,
  categoryKey,
  groupLabel,
} from '../types.ts';
import { AppFooter } from './AppFooter.tsx';
import { EquipmentDetailDrawer } from './EquipmentDetailDrawer.tsx';
import { NotificationsBell, NotificationsButton, NotificationsPanel, useNotifications } from './NotificationsPanel.tsx';
import { EquipmentFormModal } from './EquipmentFormModal.tsx';
import { InterventionModal } from './InterventionModal.tsx';
import { MaintenancePlanModal } from './MaintenancePlanModal.tsx';
import { QrLabelModal } from './QrLabelModal.tsx';

type UserRole = 'admin' | 'manager' | 'team' | 'client';
type AdminTab = 'equipment' | 'interventions' | 'maintenance' | 'clients' | 'settings' | 'profile';
type EquipmentViewMode = 'list' | 'icons' | 'gallery';
type InterventionViewMode = 'list' | 'icons' | 'columns';

const codeCollator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function compareEquipmentCodes(a: string, b: string): number {
  return codeCollator.compare((a || '').trim(), (b || '').trim());
}

function readViewPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const val = window.localStorage.getItem(key) as T | null;
    if (val && allowed.includes(val)) return val;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeViewPref(key: string, val: string): void {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // ignore storage errors
  }
}

interface AdminDashboardProps {
  currentUser: AdminUser;
  onUserUpdated: (user: AdminUser) => void;
  onLogout: () => void;
  onPreviewPublicSheet: (qrToken: string) => void;
}

/** Shared look for every filter dropdown: same size and style as the view switcher (Lista / Iconos / ...). */
const KPI_CARD =
  'text-left bg-white border border-zinc-200 rounded-xl p-4 cursor-pointer transition-colors hover:border-zinc-400 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/40';
const FILTER_SELECT =
  'h-10 w-full sm:w-40 pl-2.5 pr-6 text-xs font-medium sm:font-semibold text-zinc-700 bg-zinc-100 border border-zinc-200 rounded-lg cursor-pointer hover:bg-zinc-200/60 focus:outline-none focus:border-red-600';

export function AdminDashboard({
  currentUser,
  onUserUpdated,
  onLogout,
  onPreviewPublicSheet,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('equipment');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [equipment, setEquipment] = useState<EquipmentFull[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [interventions, setInterventions] = useState<InterventionRecord[]>([]);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [categories, setCategories] = useState<EquipmentCategory[]>([]);
  const [categoryGroups, setCategoryGroups] = useState<EquipmentCategoryGroup[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState('');

  // View modes (persisted across navigation)
  const [equipmentViewMode, setEquipmentViewMode] = useState<EquipmentViewMode>(() =>
    readViewPref('seimco_ui_equip_view', ['list', 'icons', 'gallery'] as const, 'list')
  );
  const [interventionViewMode, setInterventionViewMode] = useState<InterventionViewMode>(() =>
    readViewPref('seimco_ui_interv_view', ['list', 'icons', 'columns'] as const, 'list')
  );

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [clientFilter, setClientFilter] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [maintFilter, setMaintFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  // Interventions and Maintenance tabs: equipment and category group (Vehículos / Grúas / Grupos electrógenos)
  const [equipFilter, setEquipFilter] = useState<number>(0);
  const [groupFilter, setGroupFilter] = useState<CategoryGroup | 'ALL'>('ALL');
  // Equipos y Flota: one specific category from the catalogue ('' = all)
  const [categoryFilter, setCategoryFilter] = useState<string>('');

  // Modals & Drawers
  const [equipmentModalOpen, setEquipmentModalOpen] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState<EquipmentFull | null>(null);

  const [interventionModalOpen, setInterventionModalOpen] = useState(false);
  const [interventionDefaultEquipId, setInterventionDefaultEquipId] = useState<number | undefined>();
  const [editingIntervention, setEditingIntervention] = useState<InterventionRecord | null>(null);

  const [qrModalEquipment, setQrModalEquipment] = useState<EquipmentFull | null>(null);
  const [maintModalEquipment, setMaintModalEquipment] = useState<EquipmentFull | null>(null);
  const [drawerEquipmentId, setDrawerEquipmentId] = useState<number | null>(null);

  // Quick Telemetry Update modal
  const [telemetryEquip, setTelemetryEquip] = useState<EquipmentFull | null>(null);
  const [telemetryHours, setTelemetryHours] = useState('');
  const [telemetryStatus, setTelemetryStatus] = useState<OperationalStatus>('OPERATIVO');
  const [savingTelemetry, setSavingTelemetry] = useState(false);

  // Client Modal
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [clientForm, setClientForm] = useState({
    name: '',
    taxId: '',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    notes: '',
  });
  const [savingClient, setSavingClient] = useState(false);

  // Company Settings & Users Form
  const [companyForm, setCompanyForm] = useState<CompanySettings>({
    companyName: '',
    legalName: '',
    businessLine: '',
    representativeName: '',
    representativeTitle: '',
    phone: '',
    email: '',
    address: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  const [newAdminForm, setNewAdminForm] = useState({
    username: '',
    fullName: '',
    email: '',
    password: '',
    role: 'team' as UserRole,
    allowedClientIds: null as number[] | null,
  });
  const [savingUser, setSavingUser] = useState(false);
  const isAdmin = currentUser.role === 'admin';
  // Team users limited to some clients cannot create or delete clients
  const clientRestricted =
    currentUser.role === 'client' || (currentUser.role === 'team' && Array.isArray(currentUser.allowedClientIds));
  // Cliente profile: sees only its own company and cannot create, edit or delete anything
  const readOnly = currentUser.role === 'client';
  const notifications = useNotifications(interventions, equipment, String(currentUser.id || currentUser.email), currentUser.fullName);
  const [notifOpen, setNotifOpen] = useState(false);
  // Cliente downloads reports only as PDF (no Word option)
  useEffect(() => {
    setWordExportAllowed(!readOnly);
    return () => setWordExportAllowed(true);
  }, [readOnly]);
  // Admin and Manager manage users and the company identity data; Team does not
  const canManage = currentUser.role === 'admin' || currentUser.role === 'manager';
  const roleLabel = (role: string) =>
    role === 'manager' ? 'Manager' : role === 'team' ? 'Team' : role === 'client' ? 'Cliente' : 'Admin';
  /** Client ids to store for a profile: Team keeps its choice, Cliente exactly one company, others none. */
  const idsForRole = (role: UserRole, ids: number[] | null): number[] | null =>
    role === 'team' ? ids : role === 'client' ? (Array.isArray(ids) ? ids.slice(0, 1) : []) : null;

  // Own profile (technical responsible shown in reports)
  const [profileForm, setProfileForm] = useState({
    fullName: currentUser.fullName,
    title: currentUser.title || '',
    phone: currentUser.phone || '',
    email: currentUser.email,
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  useEffect(() => {
    setProfileForm({
      fullName: currentUser.fullName,
      title: currentUser.title || '',
      phone: currentUser.phone || '',
      email: currentUser.email,
    });
  }, [currentUser]);
  const [userAction, setUserAction] = useState<{ type: 'password' | 'delete'; user: AdminUser } | null>(null);
  const [editUser, setEditUser] = useState<{
    user: AdminUser;
    fullName: string;
    email: string;
    title: string;
    phone: string;
    role: UserRole;
    isActive: boolean;
    allowedClientIds: number[] | null;
  } | null>(null);
  const [clientReport, setClientReport] = useState<{
    clientId: number;
    selected: number[];
    group?: CategoryGroup | 'ALL';
  } | null>(null);
  const [clientReportBusy, setClientReportBusy] = useState(false);
  const [clientReportError, setClientReportError] = useState('');
  const [editUserBusy, setEditUserBusy] = useState(false);
  const [editUserError, setEditUserError] = useState('');
  const [userActionPassword, setUserActionPassword] = useState('');
  const [userActionBusy, setUserActionBusy] = useState(false);
  const [userActionError, setUserActionError] = useState('');
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Delete confirmation inline state (avoid window.confirm/alert)
  const [confirmDeleteEquip, setConfirmDeleteEquip] = useState<EquipmentFull | null>(null);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState<ClientRecord | null>(null);
  const [confirmDeleteIntervention, setConfirmDeleteIntervention] =
    useState<InterventionRecord | null>(null);
  const [deletingIntervention, setDeletingIntervention] = useState(false);
  const [drawerRefreshKey, setDrawerRefreshKey] = useState(0);
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [actionMenu, setActionMenu] = useState<{ key: string; top: number; right: number; up: boolean } | null>(null);
  const actionMenuKey = actionMenu?.key ?? null;

  // Pull-to-refresh (touch screens): drag down from the top of the page to reload data
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullStartY = useRef<number | null>(null);
  const pullDistanceRef = useRef(0);
  const PULL_THRESHOLD = 70;

  const loadDashboard = useCallback(async () => {
    setBannerError('');
    try {
      const data = await apiRequest<{
        equipment: EquipmentFull[];
        clients: ClientRecord[];
        interventions: InterventionRecord[];
        company: CompanySettings | null;
        categories?: EquipmentCategory[];
        categoryGroups?: EquipmentCategoryGroup[];
      }>('/api/admin/dashboard');
      setEquipment(data.equipment);
      setClients(data.clients);
      setInterventions(data.interventions);
      setCompany(data.company);
      setCategories(data.categories || []);
      setCategoryGroups(data.categoryGroups || []);
      if (data.company) {
        setCompanyForm(data.company);
      }
    } catch (err: any) {
      setBannerError(err.message || 'No se pudieron cargar los datos.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAdminUsers = useCallback(async () => {
    try {
      const rows = await apiRequest<AdminUser[]>('/api/admin/users');
      setAdminUsers(rows);
    } catch {
      // ignore if settings tab not opened yet
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Keep notifications fresh: every 2 minutes, while the page is visible, fetch only
  // the recent interventions (a few KB; equipment and other state stay as they are).
  useEffect(() => {
    const id = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        setInterventions(await apiRequest<InterventionRecord[]>('/api/admin/interventions/recent'));
      } catch {
        // silent: the next manual refresh shows any error
      }
    }, 120000);
    return () => window.clearInterval(id);
  }, []);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        loadDashboard(),
        activeTab === 'settings' ? loadAdminUsers() : Promise.resolve(),
      ]);
      setDrawerRefreshKey((k) => k + 1);
    } finally {
      setRefreshing(false);
    }
  }, [loadDashboard, loadAdminUsers, activeTab]);

  useEffect(() => {
    const anyModalOpen = () => document.querySelector('.fixed.inset-0') !== null;
    function onTouchStart(e: TouchEvent) {
      if (window.scrollY > 0 || refreshing || anyModalOpen()) {
        pullStartY.current = null;
        return;
      }
      pullStartY.current = e.touches[0].clientY;
    }
    function onTouchMove(e: TouchEvent) {
      if (pullStartY.current === null) return;
      const delta = e.touches[0].clientY - pullStartY.current;
      if (delta <= 0 || window.scrollY > 0) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
        return;
      }
      const d = Math.min(delta * 0.5, 110);
      pullDistanceRef.current = d;
      setPullDistance(d);
    }
    function onTouchEnd() {
      if (pullStartY.current === null) return;
      pullStartY.current = null;
      const d = pullDistanceRef.current;
      pullDistanceRef.current = 0;
      setPullDistance(0);
      if (d >= PULL_THRESHOLD) refreshAll();
    }
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [refreshAll, refreshing]);

  // Client detail view inside the Clients tab. Opening a client adds a browser
  // history entry, so the phone's back gesture returns to the client list.
  function openClient(id: number) {
    setSelectedClientId(id);
    window.history.pushState({ seimcoClient: id }, '');
    window.scrollTo(0, 0);
  }

  function closeClient() {
    if (window.history.state?.seimcoClient) {
      window.history.back(); // popstate handler clears the selection
    } else {
      setSelectedClientId(null);
    }
  }

  useEffect(() => {
    const onPop = () => setSelectedClientId(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Leaving the Clients tab returns it to the list
  useEffect(() => {
    if (activeTab !== 'clients') setSelectedClientId(null);
  }, [activeTab]);

  // Selected client was deleted
  useEffect(() => {
    if (selectedClientId !== null && !clients.some((c) => c.id === selectedClientId)) {
      setSelectedClientId(null);
    }
  }, [clients, selectedClientId]);

  // Close the row action menu when clicking anywhere else
  useEffect(() => {
    if (actionMenuKey === null) return;
    const close = () => setActionMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [actionMenuKey]);

  useEffect(() => {
    if (activeTab === 'settings') {
      loadAdminUsers();
    }
  }, [activeTab, loadAdminUsers]);

  const drawerEquipment = useMemo(
    () => equipment.find((e) => e.id === drawerEquipmentId) || null,
    [equipment, drawerEquipmentId]
  );

  const equipmentMap = useMemo(
    () => new Map(equipment.map((e) => [e.id, e])),
    [equipment]
  );

  const sortedEquipment = useMemo(
    () => [...equipment].sort((a, b) => compareEquipmentCodes(a.internalCode, b.internalCode)),
    [equipment]
  );

  const filteredEquipment = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedEquipment.filter((item) => {
      if (clientFilter && item.clientId !== clientFilter) return false;
      if (statusFilter !== 'ALL' && item.operationalStatus !== statusFilter) return false;
      if (categoryFilter && categoryKey(item.category) !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.internalCode.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.serialNumber.toLowerCase().includes(q) ||
        (item.client?.name || '').toLowerCase().includes(q)
      );
    });
  }, [sortedEquipment, searchQuery, clientFilter, statusFilter, categoryFilter]);

  const maintenanceSortedEquipment = useMemo(() => {
    const priority: Record<MaintenanceHealth, number> = {
      VENCIDO: 0,
      PROXIMO: 1,
      VIGENTE: 2,
    };
    return equipment.filter((e) => {
      if (clientFilter && e.clientId !== clientFilter) return false;
      if (equipFilter && e.id !== equipFilter) return false;
      if (groupFilter !== 'ALL' && e.categoryGroup !== groupFilter) return false;
      if (statusFilter !== 'ALL' && e.operationalStatus !== statusFilter) return false;
      if (maintFilter !== 'ALL') {
        const h = computeMaintenanceHealth(e.currentHourMeter, e.maintenance, e.hasHourMeter !== false);
        if (h.noHourMeter || h.status !== maintFilter) return false;
      }
      return true;
    }).sort((a, b) => {
      const ha = computeMaintenanceHealth(a.currentHourMeter, a.maintenance, a.hasHourMeter !== false);
      const hb = computeMaintenanceHealth(b.currentHourMeter, b.maintenance, b.hasHourMeter !== false);
      if (priority[ha.status] !== priority[hb.status]) {
        return priority[ha.status] - priority[hb.status];
      }
      return ha.remainingHours - hb.remainingHours;
    });
  }, [equipment, clientFilter, maintFilter, equipFilter, groupFilter, statusFilter]);

  const filteredInterventions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return interventions.filter((row) => {
      const eq = row.equipmentId ? equipmentMap.get(row.equipmentId) : undefined;
      if (clientFilter && eq?.clientId !== clientFilter) return false;
      if (equipFilter && row.equipmentId !== equipFilter) return false;
      if (groupFilter !== 'ALL' && eq?.categoryGroup !== groupFilter) return false;
      if (statusFilter !== 'ALL' && eq?.operationalStatus !== statusFilter) return false;
      if (typeFilter !== 'ALL' && row.workType !== typeFilter) return false;
      if (!q) return true;
      return (
        row.folioNumber.toLowerCase().includes(q) ||
        row.description.toLowerCase().includes(q) ||
        row.finalResult.toLowerCase().includes(q) ||
        (eq?.internalCode || '').toLowerCase().includes(q) ||
        (eq?.name || '').toLowerCase().includes(q)
      );
    });
  }, [interventions, equipmentMap, clientFilter, typeFilter, searchQuery, equipFilter, groupFilter, statusFilter]);

  /** Equipment shown in the EQUIPO filter: narrowed by the chosen client and category. */
  const equipFilterOptions = useMemo(
    () =>
      sortedEquipment.filter(
        (e) =>
          (!clientFilter || e.clientId === clientFilter) &&
          (groupFilter === 'ALL' || e.categoryGroup === groupFilter)
      ),
    [sortedEquipment, clientFilter, groupFilter]
  );

  const kpis = useMemo(() => {
    let operativos = 0;
    let proximasAVencer = 0;
    let vencidas = 0;
    for (const eq of equipment) {
      if (eq.operationalStatus === 'OPERATIVO') operativos++;
      const h = computeMaintenanceHealth(eq.currentHourMeter, eq.maintenance, eq.hasHourMeter !== false);
      if (h.status === 'PROXIMO') proximasAVencer++;
      else if (h.status === 'VENCIDO') vencidas++;
    }
    return {
      totalEquiposActivados: equipment.length,
      operativos,
      proximasAVencer,
      vencidas,
    };
  }, [equipment]);

  // Handlers
  async function handleSaveEquipment(payload: Record<string, unknown>, id?: number) {
    if (id) {
      await apiRequest(`/api/admin/equipment/${id}`, { method: 'PUT', body: payload });
    } else {
      await apiRequest('/api/admin/equipment', { method: 'POST', body: payload });
    }
    await loadDashboard();
  }

  async function handleDeleteEquipment(eq: EquipmentFull) {
    setBannerError('');
    try {
      await apiRequest(`/api/admin/equipment/${eq.id}`, { method: 'DELETE' });
      setConfirmDeleteEquip(null);
      if (drawerEquipmentId === eq.id) setDrawerEquipmentId(null);
      await loadDashboard();
    } catch (err: any) {
      setBannerError(err.message || 'No se pudo eliminar el equipo.');
    }
  }

  async function handleSaveTelemetry(e: FormEvent) {
    e.preventDefault();
    if (!telemetryEquip) return;
    setSavingTelemetry(true);
    try {
      await apiRequest(`/api/admin/equipment/${telemetryEquip.id}/telemetry`, {
        method: 'PATCH',
        body: {
          currentHourMeter: Number(telemetryHours) || 0,
          operationalStatus: telemetryStatus,
        },
      });
      setTelemetryEquip(null);
      await loadDashboard();
    } catch (err: any) {
      setBannerError(err.message || 'Error al actualizar horómetro.');
    } finally {
      setSavingTelemetry(false);
    }
  }

  async function handleSaveIntervention(
    payload: Record<string, unknown>,
    editId?: number
  ): Promise<InterventionRecord> {
    const saved = editId
      ? await apiRequest<InterventionRecord>(`/api/admin/interventions/${editId}`, {
          method: 'PUT',
          body: payload,
        })
      : await apiRequest<InterventionRecord>('/api/admin/interventions', {
          method: 'POST',
          body: payload,
        });
    setDrawerRefreshKey((k) => k + 1);
    await loadDashboard();
    return saved;
  }

  async function handleDeleteIntervention(item: InterventionRecord) {
    setBannerError('');
    setDeletingIntervention(true);
    try {
      await apiRequest(`/api/admin/interventions/${item.id}`, { method: 'DELETE' });
      setConfirmDeleteIntervention(null);
      setDrawerRefreshKey((k) => k + 1);
      await loadDashboard();
    } catch (err: any) {
      setConfirmDeleteIntervention(null);
      setBannerError(err.message || 'No se pudo eliminar el registro de intervención.');
    } finally {
      setDeletingIntervention(false);
    }
  }

  async function handleSaveMaintenancePlan(equipmentId: number, payload: Record<string, unknown>) {
    await apiRequest(`/api/admin/maintenance/${equipmentId}`, { method: 'PUT', body: payload });
    await loadDashboard();
  }

  function openNewClientModal() {
    setEditingClient(null);
    setClientForm({
      name: '',
      taxId: '',
      contactName: '',
      contactEmail: '',
      contactPhone: '',
      address: '',
      notes: '',
    });
    setClientModalOpen(true);
  }

  function openEditClientModal(c: ClientRecord) {
    setEditingClient(c);
    setClientForm({
      name: c.name,
      taxId: c.taxId || '',
      contactName: c.contactName || '',
      contactEmail: c.contactEmail || '',
      contactPhone: c.contactPhone || '',
      address: c.address || '',
      notes: c.notes || '',
    });
    setClientModalOpen(true);
  }

  async function handleSaveClient(e: FormEvent) {
    e.preventDefault();
    setSavingClient(true);
    setBannerError('');
    try {
      if (editingClient) {
        await apiRequest(`/api/admin/clients/${editingClient.id}`, {
          method: 'PUT',
          body: clientForm,
        });
      } else {
        await apiRequest('/api/admin/clients', {
          method: 'POST',
          body: clientForm,
        });
      }
      setClientModalOpen(false);
      await loadDashboard();
    } catch (err: any) {
      setBannerError(err.message || 'No se pudo guardar el cliente.');
    } finally {
      setSavingClient(false);
    }
  }

  async function handleDeleteClient(c: ClientRecord) {
    setBannerError('');
    try {
      await apiRequest(`/api/admin/clients/${c.id}`, { method: 'DELETE' });
      setConfirmDeleteClient(null);
      await loadDashboard();
    } catch (err: any) {
      setConfirmDeleteClient(null);
      setBannerError(err.message || 'No se pudo eliminar el cliente.');
    }
  }

  async function handleSaveCompanySettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsSavedMsg('');
    try {
      const updated = await apiRequest<CompanySettings>('/api/admin/settings', {
        method: 'PUT',
        body: companyForm,
      });
      setCompany(updated);
      setSettingsSavedMsg('Configuración corporativa actualizada en etiquetas QR y fichas.');
    } catch (err: any) {
      setBannerError(err.message || 'No se pudo guardar la configuración.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleCreateAdminUser(e: FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    setBannerError('');
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: newAdminForm,
      });
      setNewAdminForm({ username: '', fullName: '', email: '', password: '', role: 'team', allowedClientIds: null });
      await loadAdminUsers();
    } catch (err: any) {
      setBannerError(err.message || 'Error al agregar administrador.');
    } finally {
      setSavingUser(false);
    }
  }

  // Reports and labels show the signed-in user as technical responsible
  const reportCompany = useMemo<CompanySettings | null>(() => {
    // Cliente is not a technician: its reports keep the company's saved responsible
    if (!company || currentUser.id === 0 || readOnly) return company;
    return {
      ...company,
      companyRepresentativeName: company.representativeName,
      representativeName: currentUser.fullName,
      representativeTitle: currentUser.title || '',
      phone: currentUser.phone || company.phone,
      email: currentUser.email,
    };
  }, [company, currentUser, readOnly]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const res = await apiRequest<{ user: AdminUser }>('/api/auth/profile', {
        method: 'PUT',
        body: profileForm,
      });
      onUserUpdated({ ...currentUser, ...res.user });
      setProfileMsg({ ok: true, text: 'Datos guardados.' });
    } catch (err: any) {
      setProfileMsg({ ok: false, text: err.message || 'No se pudieron guardar los datos.' });
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleGenerateClientReport() {
    if (!clientReport) return;
    const client = clients.find((c) => c.id === clientReport.clientId);
    if (!client) return;
    const group = clientReport.group || 'ALL';
    const chosen = sortedEquipment.filter(
      (e) =>
        e.clientId === clientReport.clientId &&
        clientReport.selected.includes(e.id) &&
        (group === 'ALL' || e.categoryGroup === group)
    );
    if (chosen.length === 0) {
      setClientReportError('Seleccione al menos un equipo.');
      return;
    }
    setClientReportBusy(true);
    setClientReportError('');
    try {
      const histories = await Promise.all(
        chosen.map((e) => apiRequest<InterventionRecord[]>(`/api/admin/equipment/${e.id}/interventions`))
      );
      const { downloadClientReportPdf } = await import('../lib/pdfGenerator.ts');
      await downloadClientReportPdf({
        client,
        company: reportCompany,
        equipment: chosen.map((e, i) => ({
          internalCode: e.internalCode,
          name: e.name,
          clientName: client.name,
          brand: e.brand,
          model: e.model,
          serialNumber: e.serialNumber,
          manufactureYear: e.manufactureYear,
          currentHourMeter: e.currentHourMeter,
          hasHourMeter: e.hasHourMeter !== false,
          operationalStatus: e.operationalStatus,
          photoUrl: e.photoUrl,
          maintenance: e.maintenance,
          interventions: histories[i],
        })),
      });
      setClientReport(null);
    } catch (err: any) {
      setClientReportError(err.message || 'No se pudo generar el informe.');
    } finally {
      setClientReportBusy(false);
    }
  }

  /** Team profile: choose between every client or only some of them. */
  function renderClientAccess(value: number[] | null, onChange: (v: number[] | null) => void) {
    const restricted = Array.isArray(value);
    return (
      <div className="col-span-full border border-zinc-200 rounded-lg p-3 space-y-2 bg-zinc-50/60">
        <div className="text-xs font-semibold text-zinc-800">Clientes que puede ver</div>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={!restricted} onChange={() => onChange(null)} className="accent-red-700" />
            Todos los clientes
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="radio" checked={restricted} onChange={() => onChange(value ?? [])} className="accent-red-700" />
            Solo los que yo elija
          </label>
        </div>
        {restricted && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pt-1">
            {clients.length === 0 && <div className="text-xs text-zinc-500">No hay clientes registrados.</div>}
            {clients.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer bg-white border border-zinc-200 rounded px-2 py-1.5">
                <input
                  type="checkbox"
                  checked={value!.includes(c.id)}
                  onChange={() => onChange(value!.includes(c.id) ? value!.filter((x) => x !== c.id) : [...value!, c.id])}
                  className="w-4 h-4 accent-red-700 shrink-0"
                />
                <span className="truncate">{c.name}</span>
              </label>
            ))}
            {value!.length === 0 && clients.length > 0 && (
              <div className="sm:col-span-2 text-xs text-amber-700">Sin clientes marcados no verá ningún equipo.</div>
            )}
          </div>
        )}
      </div>
    );
  }

  /** Cliente profile: the single company whose equipment the user will see. */
  function renderClientCompany(value: number[] | null, onChange: (v: number[]) => void) {
    const selected = Array.isArray(value) && value.length > 0 ? value[0] : 0;
    return (
      <div className="col-span-full border border-blue-200 rounded-lg p-3 space-y-2 bg-blue-50/40">
        <label htmlFor="client-company" className="block text-xs font-semibold text-zinc-800">
          Empresa que puede ver *
        </label>
        <select
          id="client-company"
          required
          value={selected || ''}
          onChange={(e) => onChange(Number(e.target.value) ? [Number(e.target.value)] : [])}
          className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white"
        >
          <option value="" disabled>
            Selecciona la empresa del cliente
          </option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-zinc-600">
          Solo verá los equipos, intervenciones, mantenciones e informes de esta empresa, sin poder crear, editar ni eliminar.
        </p>
      </div>
    );
  }

  function openEditUser(u: AdminUser) {
    setEditUserError('');
    setEditUser({
      user: u,
      fullName: u.fullName || '',
      email: u.email || '',
      title: u.title || '',
      phone: u.phone || '',
      role: u.role as UserRole,
      isActive: u.isActive ?? true,
      allowedClientIds: u.allowedClientIds ?? null,
    });
  }

  async function handleSaveUserEdit(e: FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setEditUserBusy(true);
    setEditUserError('');
    try {
      await apiRequest(`/api/admin/users/${editUser.user.id}`, {
        method: 'PATCH',
        body: {
          fullName: editUser.fullName,
          email: editUser.email,
          title: editUser.title,
          phone: editUser.phone,
          role: editUser.role,
          isActive: editUser.isActive,
          allowedClientIds: idsForRole(editUser.role, editUser.allowedClientIds),
        },
      });
      setEditUser(null);
      await loadAdminUsers();
    } catch (err: any) {
      setEditUserError(err.message || 'No se pudo guardar el usuario.');
    } finally {
      setEditUserBusy(false);
    }
  }

  async function handleConfirmUserAction(e: FormEvent) {
    e.preventDefault();
    if (!userAction) return;
    setUserActionBusy(true);
    setUserActionError('');
    try {
      if (userAction.type === 'delete') {
        await apiRequest(`/api/admin/users/${userAction.user.id}`, { method: 'DELETE' });
      } else {
        await apiRequest(`/api/admin/users/${userAction.user.id}`, {
          method: 'PATCH',
          body: { password: userActionPassword },
        });
      }
      setUserAction(null);
      setUserActionPassword('');
      await loadAdminUsers();
    } catch (err: any) {
      setUserActionError(err.message || 'No se pudo completar la acción.');
    } finally {
      setUserActionBusy(false);
    }
  }

  async function handleChangeOwnPassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (pwForm.next !== pwForm.confirm) {
      setPwMsg({ ok: false, text: 'La nueva contraseña y su confirmación no coinciden.' });
      return;
    }
    setPwSaving(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: pwForm.current, newPassword: pwForm.next },
      });
      setPwForm({ current: '', next: '', confirm: '' });
      setPwMsg({ ok: true, text: 'Contraseña actualizada.' });
      setTimeout(() => setPwModalOpen(false), 900);
    } catch (err: any) {
      setPwMsg({ ok: false, text: err.message || 'No se pudo cambiar la contraseña.' });
    } finally {
      setPwSaving(false);
    }
  }

  /** EQUIPO, CATEGORÍA and ESTADO filters shared by Interventions and Maintenance (combinable with CLIENTES). */
  function renderFleetFilters() {
    return (
      <>
        <select
          value={equipFilter}
          onChange={(e) => setEquipFilter(Number(e.target.value))}
          className={FILTER_SELECT}
          aria-label="Filtrar por equipo"
        >
          <option value={0}>EQUIPO</option>
          {equipFilterOptions.map((e) => (
            <option key={e.id} value={e.id}>
              {e.internalCode} · {e.name}
            </option>
          ))}
        </select>
        <select
          value={groupFilter}
          onChange={(e) => {
            setGroupFilter(e.target.value as CategoryGroup | 'ALL');
            setEquipFilter(0);
          }}
          className={FILTER_SELECT}
          aria-label="Filtrar por categoría"
        >
          <option value="ALL">CATEGORÍA</option>
          {categoryGroups.map((g) => (
            <option key={g.key} value={g.key}>
              {g.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={FILTER_SELECT}
          aria-label="Filtrar por estado operativo"
        >
          <option value="ALL">ESTADO</option>
          <option value="OPERATIVO">Operativo</option>
          <option value="OPERATIVO_CON_OBSERVACIONES">Operativo c/ obs.</option>
          <option value="FUERA_DE_SERVICIO">Fuera de servicio</option>
          <option value="EN_MANTENIMIENTO">En mantenimiento</option>
        </select>
      </>
    );
  }

  /** KPI card: open Próximas Mantenciones showing only upcoming or overdue maintenance. */
  function openMaintenanceWith(status: 'PROXIMO' | 'VENCIDO') {
    clearFleetFilters();
    setMaintFilter(status);
    setActiveTab('maintenance');
    window.scrollTo({ top: 0 });
  }

  function clearFleetFilters() {
    setSearchQuery('');
    setClientFilter(0);
    setEquipFilter(0);
    setGroupFilter('ALL');
    setStatusFilter('ALL');
  }

  function toggleActionMenu(e: ReactMouseEvent<HTMLButtonElement>, key: string) {
    e.stopPropagation();
    if (actionMenuKey === key) {
      setActionMenu(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < 200;
    setActionMenu({ key, top: up ? r.top - 4 : r.bottom + 4, right: window.innerWidth - r.right, up });
  }

  /** Interventions in the dashboard list come without photo data; load the full record on demand. */
  async function loadFullIntervention(row: InterventionRecord): Promise<InterventionRecord> {
    if (!row.photoCount) return row;
    const rows = await apiRequest<InterventionRecord[]>(`/api/admin/equipment/${row.equipmentId}/interventions`);
    return rows.find((r) => r.id === row.id) || row;
  }

  async function openEditIntervention(row: InterventionRecord) {
    try {
      setEditingIntervention(await loadFullIntervention(row));
      setInterventionModalOpen(true);
    } catch (err: any) {
      setBannerError(err.message || 'No se pudo cargar la intervención.');
    }
  }

  async function previewServiceReport(row: InterventionRecord, eq: EquipmentFull) {
    let full: InterventionRecord;
    try {
      full = await loadFullIntervention(row);
    } catch (err: any) {
      setBannerError(err.message || 'No se pudo cargar la intervención.');
      return;
    }
    const { downloadServiceReportPdf } = await import('../lib/pdfGenerator.ts');
    await downloadServiceReportPdf({
      intervention: full,
      equipment: {
        internalCode: eq.internalCode,
        name: eq.name,
        clientName: eq.client?.name || 'Cliente',
        clientTaxId: eq.client?.taxId,
        brand: eq.brand,
        model: eq.model,
        serialNumber: eq.serialNumber,
      },
      company: reportCompany,
    });
  }

  function renderInterventionMenu(row: InterventionRecord, eq: EquipmentFull | undefined) {
    const key = `int-${row.id}`;
    const open = actionMenuKey === key;
    return (
      <div className="relative inline-block" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={(e) => toggleActionMenu(e, key)}
          className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded"
          title="Más acciones"
          aria-label="Más acciones"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>
        {open && actionMenu && (
          <div
            style={{
              top: actionMenu.top,
              right: actionMenu.right,
              transform: actionMenu.up ? 'translateY(-100%)' : undefined,
            }}
            className="fixed z-40 w-56 bg-white border border-zinc-200 rounded-lg shadow-lg py-1 text-left text-sm"
          >
            {eq && (
              <button
                type="button"
                onClick={() => {
                  setActionMenu(null);
                  previewServiceReport(row, eq);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-zinc-50 text-zinc-800"
              >
                <FileDown className="w-4 h-4 text-zinc-500" />
                Informe
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActionMenu(null);
                void openEditIntervention(row);
              }}
              hidden={readOnly}
              className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-zinc-50 text-zinc-800"
            >
              <Pencil className="w-4 h-4 text-zinc-500" />
              Editar intervención
            </button>
            <button
              type="button"
              onClick={() => {
                setActionMenu(null);
                setConfirmDeleteIntervention(row);
              }}
              hidden={readOnly}
              className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-red-50 text-red-700 border-t border-zinc-100"
            >
              <Trash2 className="w-4 h-4" />
              Eliminar intervención
            </button>
          </div>
        )}
      </div>
    );
  }

  // Cliente sees its own company straight away (no client list)
  const shownClientId = readOnly ? (clients[0]?.id ?? null) : selectedClientId;

  // Order used to swipe between equipment inside the detail drawer: the list
  // the user was looking at (with its filters), else every equipment by code.
  const drawerNavList = (() => {
    if (!drawerEquipment) return [] as EquipmentFull[];
    let list: EquipmentFull[] = sortedEquipment;
    if (activeTab === 'equipment') list = filteredEquipment;
    else if (activeTab === 'maintenance') list = maintenanceSortedEquipment;
    else if (activeTab === 'clients' && shownClientId !== null)
      list = sortedEquipment.filter((e) => e.clientId === shownClientId);
    return list.some((e) => e.id === drawerEquipment.id) ? list : sortedEquipment;
  })();
  const drawerNavIndex = drawerEquipment ? drawerNavList.findIndex((e) => e.id === drawerEquipment.id) : -1;

  const navItems: { id: AdminTab; label: string; icon: typeof Truck }[] = [
    { id: 'equipment', label: 'Equipos y Flota', icon: Truck },
    { id: 'interventions', label: 'Intervenciones', icon: ClipboardList },
    { id: 'maintenance', label: 'Mantenciones', icon: Wrench },
    { id: 'clients', label: readOnly ? 'Mi Empresa' : 'Clientes', icon: Building2 },
    { id: 'settings', label: 'Usuarios', icon: Settings },
  ].filter((n) => canManage || n.id !== 'settings') as { id: AdminTab; label: string; icon: typeof Truck }[];

  const tabTitles: Record<AdminTab, string> = {
    equipment: 'Base de Datos General de Equipos',
    interventions: 'Registro de Intervenciones y Mantenimiento',
    maintenance: 'Control de Próximas Mantenciones',
    clients: readOnly ? 'Mi Empresa' : 'Administración de Clientes y Empresas',
    settings: 'Usuarios y Accesos',
    profile: 'Mi Perfil',
  };

  return (
    <div className="min-h-screen bg-zinc-100 text-zinc-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-zinc-950 text-zinc-100 border-r border-zinc-800 shrink-0">
        <div className="h-16 px-6 flex items-center justify-between border-b border-zinc-800">
          <span className="font-display font-extrabold text-xl tracking-wide text-white">
            {company?.companyName || 'SEIMCO'}
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setSelectedClientId(null);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-red-700 text-white'
                    : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="px-4 pb-2">
          <NotificationsButton notifications={notifications} active={notifOpen} onClick={() => setNotifOpen((v) => !v)} />
        </div>

        <div className="p-4 border-t border-zinc-800 space-y-3">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`w-full flex items-center gap-3 p-2 rounded-lg text-left text-xs transition-colors ${
              activeTab === 'profile' ? 'bg-zinc-900' : 'hover:bg-zinc-900'
            }`}
            title="Ver mi perfil"
          >
            <span className="w-8 h-8 rounded-full bg-red-700 text-white flex items-center justify-center shrink-0">
              <UserRound className="w-4 h-4" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-white truncate">{currentUser.fullName}</span>
              <span className="block text-zinc-400 truncate">{currentUser.email}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            className="relative w-64 max-w-xs bg-zinc-950 text-white h-full flex flex-col z-10"
            style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-800">
              <span className="font-display font-extrabold text-lg">
                {company?.companyName || 'SEIMCO'}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setSelectedClientId(null);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-red-700 text-white' : 'text-zinc-300 hover:bg-zinc-900'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="px-3 pb-2">
              <NotificationsButton
                notifications={notifications}
                active={notifOpen}
                onClick={() => {
                  setMobileMenuOpen(false);
                  setNotifOpen(true);
                }}
              />
            </div>
            <div className="p-4 border-t border-zinc-800 space-y-3">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('profile');
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 p-2 rounded-lg text-left text-xs ${
                  activeTab === 'profile' ? 'bg-zinc-900' : 'hover:bg-zinc-900'
                }`}
              >
                <span className="w-8 h-8 rounded-full bg-red-700 text-white flex items-center justify-center shrink-0">
                  <UserRound className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold text-white truncate">{currentUser.fullName}</span>
                  <span className="block text-zinc-400 truncate">{currentUser.email}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-zinc-900 text-zinc-200 border border-zinc-800 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Cerrar sesión
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (3-zone contract) */}
        <header
          className="sticky top-0 z-30 bg-white border-b border-zinc-200 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0"
          style={{ paddingTop: 'env(safe-area-inset-top)', minHeight: 'calc(4rem + env(safe-area-inset-top))' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-zinc-600 hover:text-zinc-900 rounded-lg"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-zinc-950 truncate">
              <span className="hidden sm:inline">{tabTitles[activeTab]}</span>
              <span className="sm:hidden">{navItems.find((n) => n.id === activeTab)?.label || tabTitles[activeTab]}</span>
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="lg:hidden">
              <NotificationsBell notifications={notifications} onClick={() => setNotifOpen(true)} />
            </span>
            {readOnly ? null : activeTab === 'clients' ? (
              clientRestricted ? null : <button
                type="button"
                onClick={openNewClientModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Nuevo cliente</span>
                <span className="sm:hidden">Nuevo</span>
              </button>
            ) : activeTab === 'interventions' ? (
              <button
                type="button"
                onClick={() => {
                  setEditingIntervention(null);
                  setInterventionDefaultEquipId(sortedEquipment[0]?.id);
                  setInterventionModalOpen(true);
                }}
                disabled={sortedEquipment.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardPlus className="w-4 h-4" />
                <span className="hidden sm:inline">Registrar intervención</span>
                <span className="sm:hidden">Registrar</span>
              </button>
            ) : activeTab === 'profile' || activeTab === 'settings' ? null : (
              <button
                type="button"
                onClick={() => {
                  setEditingEquipment(null);
                  setEquipmentModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Nuevo equipo</span>
                <span className="sm:hidden">Nuevo</span>
              </button>
            )}
          </div>
        </header>

        {(pullDistance > 0 || refreshing) && (
          <div
            className="lg:hidden flex items-end justify-center overflow-hidden text-zinc-500"
            style={{ height: refreshing ? 44 : pullDistance }}
          >
            <div className="pb-2 flex items-center gap-2 text-xs font-medium">
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? 'animate-spin text-red-700' : ''}`}
                style={refreshing ? undefined : { transform: `rotate(${pullDistance * 3}deg)` }}
              />
              {refreshing
                ? 'Actualizando...'
                : pullDistance >= PULL_THRESHOLD
                  ? 'Suelta para actualizar'
                  : 'Desliza para actualizar'}
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {bannerError && (
            <div className="p-3.5 text-sm bg-red-50 border border-red-200 text-red-800 rounded-lg flex items-center justify-between gap-4">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError('')}
                className="text-red-700 hover:text-red-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* KPI Strip */}
          {activeTab === 'equipment' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => {
                  // Show the whole fleet
                  setSearchQuery('');
                  setClientFilter(0);
                  setStatusFilter('ALL');
                  setCategoryFilter('');
                }}
                className={`${KPI_CARD} ${
                  !searchQuery && !clientFilter && statusFilter === 'ALL' && !categoryFilter ? 'ring-2 ring-zinc-900/10' : ''
                }`}
                title="Ver todos los equipos"
              >
                <div className="text-xs font-medium text-zinc-500">Total de equipos activados</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
                  {kpis.totalEquiposActivados}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">
                  Equipos registrados y habilitados en la plataforma
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  // Toggle: only operational equipment / back to all
                  const on = statusFilter === 'OPERATIVO';
                  setSearchQuery('');
                  setClientFilter(0);
                  setCategoryFilter('');
                  setStatusFilter(on ? 'ALL' : 'OPERATIVO');
                }}
                className={`${KPI_CARD} ${statusFilter === 'OPERATIVO' ? 'border-emerald-400 ring-2 ring-emerald-500/20' : ''}`}
                title="Ver solo los equipos operativos"
              >
                <div className="text-xs font-medium text-zinc-500">Equipos operativos</div>
                <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  {kpis.operativos}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">
                  Actualmente en estado operativo
                </div>
              </button>
              <div
                role="button"
                tabIndex={0}
                onClick={() => openMaintenanceWith('PROXIMO')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openMaintenanceWith('PROXIMO');
                  }
                }}
                className={KPI_CARD}
                title="Ver las mantenciones próximas a vencer"
              >
                <div className="text-xs font-medium text-zinc-500">
                  Mantenciones próximas a vencer
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
                  {kpis.proximasAVencer}
                </div>
                <div className="text-[11px] text-zinc-500 mt-1">
                  Según horómetro e intervalo
                  {kpis.vencidas > 0 && (
                    <>
                      {' · '}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openMaintenanceWith('VENCIDO');
                        }}
                        className="font-semibold text-red-700 underline underline-offset-2 hover:text-red-800"
                        title="Ver las mantenciones vencidas"
                      >
                        {kpis.vencidas} {kpis.vencidas === 1 ? 'vencida' : 'vencidas'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: MASTER EQUIPMENT TABLE */}
          {activeTab === 'equipment' && (
            <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              {/* Filter Bar */}
              <div className="p-4 border-b border-zinc-200 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por código, equipo, marca, modelo, serie o cliente..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
                  <select
                    value={clientFilter}
                    onChange={(e) => setClientFilter(Number(e.target.value))}
                    hidden={clients.length <= 1}
                    className={FILTER_SELECT}
                  >
                    <option value={0}>CLIENTES</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={FILTER_SELECT}
                  >
                    <option value="ALL">ESTADO</option>
                    <option value="OPERATIVO">Operativo</option>
                    <option value="OPERATIVO_CON_OBSERVACIONES">Operativo c/ obs.</option>
                    <option value="EN_MANTENIMIENTO">En mantenimiento</option>
                    <option value="FUERA_DE_SERVICIO">Fuera de servicio</option>
                  </select>

                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className={`${FILTER_SELECT} col-span-2`}
                    aria-label="Filtrar por categoría"
                  >
                    <option value="">CATEGORÍA</option>
                    {categories.map((c) => (
                      <option key={c.id} value={categoryKey(c.name)}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <div
                    className="inline-flex items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-lg shrink-0 col-span-2 justify-self-start"
                    role="group"
                    aria-label="Modalidad de visualización de equipos"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEquipmentViewMode('list');
                        writeViewPref('seimco_ui_equip_view', 'list');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        equipmentViewMode === 'list'
                          ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                      title="Vista de lista"
                    >
                      <List className="w-3.5 h-3.5" />
                      Lista
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEquipmentViewMode('icons');
                        writeViewPref('seimco_ui_equip_view', 'icons');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        equipmentViewMode === 'icons'
                          ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                      title="Vista de iconos"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      Iconos
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEquipmentViewMode('gallery');
                        writeViewPref('seimco_ui_equip_view', 'gallery');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        equipmentViewMode === 'gallery'
                          ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                      title="Vista de galería"
                    >
                      <Images className="w-3.5 h-3.5" />
                      Galería
                    </button>
                  </div>
                </div>
              </div>

              {loading ? (
                <div className="p-6 space-y-3">
                  <div className="h-12 bg-zinc-100 rounded animate-pulse" />
                  <div className="h-12 bg-zinc-100 rounded animate-pulse" />
                  <div className="h-12 bg-zinc-100 rounded animate-pulse" />
                </div>
              ) : filteredEquipment.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm text-zinc-600">
                    No se encontraron equipos que coincidan con los filtros actuales.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setClientFilter(0);
                      setStatusFilter('ALL');
                      setCategoryFilter('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 rounded-lg"
                  >
                    Limpiar filtros
                  </button>
                </div>
              ) : equipmentViewMode === 'list' ? (
                <div className="overflow-x-auto lg:overflow-visible">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
                        <th className="py-3 px-4">Equipo</th>
                        <th className="py-3 px-3 hidden md:table-cell">Cliente</th>
                        <th className="py-3 px-3 hidden xl:table-cell">Marca / Modelo</th>
                        <th className="py-3 px-3 text-right whitespace-nowrap hidden sm:table-cell">Horómetro</th>
                        <th className="py-3 px-3 hidden sm:table-cell whitespace-nowrap">Mantención</th>
                        <th className="py-3 px-3 whitespace-nowrap">Estado</th>
                        <th className="py-3 px-2 w-10">
                          <span className="sr-only">Acciones</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 text-sm">
                      {filteredEquipment.map((item) => {
                        const statusMeta = OPERATIONAL_STATUS_META[item.operationalStatus];
                        const maintHealth = computeMaintenanceHealth(item.currentHourMeter, item.maintenance, item.hasHourMeter !== false);
                        const menuOpen = actionMenuKey === `eq-${item.id}`;
                        return (
                          <tr
                            key={item.id}
                            onClick={() => setDrawerEquipmentId(item.id)}
                            className="hover:bg-zinc-50 transition-colors cursor-pointer"
                            title="Ver ficha e historial"
                          >
                            <td className="py-3 pl-4 pr-2">
                              <div className="flex items-center gap-3">
                                <div className="hidden sm:flex w-12 h-9 rounded border border-zinc-200 bg-zinc-100 overflow-hidden shrink-0 items-center justify-center">
                                  {item.photoUrl ? (
                                    <img loading="lazy" decoding="async"
                                      src={item.photoUrl}
                                      alt={item.name}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Truck className="w-4 h-4 text-zinc-400" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-mono font-bold text-[11px] text-red-700">
                                    {item.internalCode}
                                  </div>
                                  <div className="font-semibold text-zinc-900 leading-snug">
                                    {item.name}
                                  </div>
                                  <div className="text-xs text-zinc-500">
                                    {item.category}
                                    {item.manufactureYear ? ` · ${item.manufactureYear}` : ''}
                                  </div>
                                  <div className="text-xs text-zinc-500 md:hidden">
                                    {item.client?.name || ''}
                                  </div>
                                  <div className="text-xs font-mono text-zinc-700 sm:hidden mt-0.5">
                                    {formatHoursOrNA(item.currentHourMeter, item.hasHourMeter !== false)} ·{' '}
                                    <span className={maintHealth.textClass}>
                                      {maintHealth.noHourMeter ? 'N/A' : maintHealth.status === 'VENCIDO'
                                        ? 'Mant. vencida'
                                        : maintHealth.status === 'PROXIMO'
                                          ? 'Mant. próxima'
                                          : 'Mant. vigente'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-xs font-medium text-zinc-800 hidden md:table-cell">
                              {item.client?.name || '—'}
                            </td>
                            <td className="py-3 px-3 text-xs hidden xl:table-cell">
                              <div className="font-medium text-zinc-900">
                                {item.brand} {item.model}
                              </div>
                              <div className="font-mono text-zinc-500 break-all">
                                S/N: {item.serialNumber}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap hidden sm:table-cell">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setTelemetryEquip(item);
                                  setTelemetryHours(String(item.currentHourMeter));
                                  setTelemetryStatus(item.operationalStatus);
                                }}
                                className="inline-flex items-center gap-1 font-mono font-bold text-xs text-zinc-950 hover:text-red-700 tabular-nums px-2 py-1 rounded hover:bg-zinc-100"
                                title="Actualizar horómetro y estado rápido"
                              >
                                <Gauge className="w-3.5 h-3.5 text-zinc-400" />
                                {formatHoursOrNA(item.currentHourMeter, item.hasHourMeter !== false, '')}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-xs whitespace-nowrap hidden sm:table-cell">
                              <div className="font-mono text-zinc-500 tabular-nums">
                                Últ: {formatDateDisplay(item.maintenance?.lastMaintenanceDate)}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                                  Próx: {formatHoursOrNA(item.maintenance?.nextMaintenanceHours, item.hasHourMeter !== false, '')}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 text-[11px] font-semibold rounded ${maintHealth.bgClass} ${maintHealth.textClass}`}
                                >
                                  {maintHealth.noHourMeter ? 'N/A' : maintHealth.status === 'VENCIDO'
                                    ? 'Vencido'
                                    : maintHealth.status === 'PROXIMO'
                                      ? 'Próximo'
                                      : 'Vigente'}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center justify-center text-center leading-tight w-[7.5rem] sm:w-36 min-h-[1.75rem] px-2 py-1 text-xs font-semibold border rounded ${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`}
                              >
                                {statusMeta.shortLabel}
                              </span>
                            </td>
                            <td className="py-3 px-2 text-right">
                              <div className="relative inline-block">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (menuOpen) {
                                      setActionMenu(null);
                                      return;
                                    }
                                    const r = e.currentTarget.getBoundingClientRect();
                                    const up = window.innerHeight - r.bottom < 200;
                                    setActionMenu({
                                      key: `eq-${item.id}`,
                                      top: up ? r.top - 4 : r.bottom + 4,
                                      right: window.innerWidth - r.right,
                                      up,
                                    });
                                  }}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                                  title="Más acciones"
                                  aria-label="Más acciones"
                                >
                                  <MoreHorizontal className="w-5 h-5" />
                                </button>
                                {menuOpen && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      top: actionMenu!.top,
                                      right: actionMenu!.right,
                                      transform: actionMenu!.up ? 'translateY(-100%)' : undefined,
                                    }}
                                    className="fixed z-40 w-56 bg-white border border-zinc-200 rounded-lg shadow-lg py-1 text-left text-sm"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActionMenu(null);
                                        setEditingIntervention(null);
                                        setInterventionDefaultEquipId(item.id);
                                        setInterventionModalOpen(true);
                                      }}
                                      hidden={readOnly}
                                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-zinc-50 text-zinc-800"
                                    >
                                      <ClipboardPlus className="w-4 h-4 text-zinc-500" />
                                      Registrar intervención
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActionMenu(null);
                                        setQrModalEquipment(item);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-zinc-50 text-zinc-800"
                                    >
                                      <QrCode className="w-4 h-4 text-zinc-500" />
                                      Código QR y etiqueta
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActionMenu(null);
                                        setEditingEquipment(item);
                                        setEquipmentModalOpen(true);
                                      }}
                                      hidden={readOnly}
                                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-zinc-50 text-zinc-800"
                                    >
                                      <Pencil className="w-4 h-4 text-zinc-500" />
                                      Editar equipo
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActionMenu(null);
                                        setConfirmDeleteEquip(item);
                                      }}
                                      hidden={readOnly}
                                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-red-50 text-red-700 border-t border-zinc-100"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                      Eliminar equipo
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : equipmentViewMode === 'icons' ? (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 bg-zinc-50/50">
                  {filteredEquipment.map((item) => {
                    const statusMeta = OPERATIONAL_STATUS_META[item.operationalStatus];
                    const maintHealth = computeMaintenanceHealth(item.currentHourMeter, item.maintenance, item.hasHourMeter !== false);
                    return (
                      <article
                        key={item.id}
                        className="bg-white border border-zinc-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-zinc-300 transition-colors"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start gap-3">
                            <div className="w-14 h-11 rounded-lg border border-zinc-200 bg-zinc-100 overflow-hidden shrink-0 flex items-center justify-center">
                              {item.photoUrl ? (
                                <img loading="lazy" decoding="async"
                                  src={item.photoUrl}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Truck className="w-5 h-5 text-zinc-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-xs text-red-700 truncate">
                                  {item.internalCode}
                                </span>
                                <span className={`text-[11px] font-semibold shrink-0 ${statusMeta.textClass}`}>
                                  {statusMeta.shortLabel}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setDrawerEquipmentId(item.id)}
                                className="font-semibold text-sm text-zinc-950 hover:text-red-700 text-left block truncate w-full mt-0.5"
                              >
                                {item.name}
                              </button>
                              <div className="text-xs text-zinc-500 truncate">
                                {item.brand} {item.model} · {item.client?.name || '—'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                setTelemetryEquip(item);
                                setTelemetryHours(String(item.currentHourMeter));
                                setTelemetryStatus(item.operationalStatus);
                              }}
                              className="inline-flex items-center gap-1 font-mono font-bold text-zinc-950 hover:text-red-700 tabular-nums"
                              title="Actualizar horómetro y estado rápido"
                            >
                              <Gauge className="w-3.5 h-3.5 text-zinc-400" />
                              {formatHoursOrNA(item.currentHourMeter, item.hasHourMeter !== false)}
                            </button>
                            <span className={`font-medium ${maintHealth.textClass}`}>
                              {maintHealth.noHourMeter ? 'N/A' : maintHealth.status === 'VENCIDO'
                                ? 'Mant. vencida'
                                : maintHealth.status === 'PROXIMO'
                                  ? 'Mant. próxima'
                                  : 'Mant. vigente'}
                            </span>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => setDrawerEquipmentId(item.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 hover:text-red-700 px-1.5 py-1 rounded hover:bg-zinc-100"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Ficha
                          </button>
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingIntervention(null);
                                setInterventionDefaultEquipId(item.id);
                                setInterventionModalOpen(true);
                              }}
                              className="p-1.5 text-zinc-600 hover:text-red-700 hover:bg-red-50 rounded"
                              hidden={readOnly}
                              title="Registrar intervención"
                            >
                              <ClipboardPlus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setQrModalEquipment(item)}
                              className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                              title="Código QR y etiqueta"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEquipment(item);
                                setEquipmentModalOpen(true);
                              }}
                              className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                              hidden={readOnly}
                              title="Editar equipo"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEquip(item)}
                              className="p-1.5 text-zinc-500 hover:text-red-700 hover:bg-red-50 rounded"
                              hidden={readOnly}
                              title="Eliminar equipo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 bg-zinc-50/50">
                  {filteredEquipment.map((item) => {
                    const statusMeta = OPERATIONAL_STATUS_META[item.operationalStatus];
                    const maintHealth = computeMaintenanceHealth(item.currentHourMeter, item.maintenance, item.hasHourMeter !== false);
                    return (
                      <article
                        key={item.id}
                        className="bg-white border border-zinc-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-zinc-300 transition-colors"
                      >
                        <div className="relative aspect-16/10 bg-zinc-100 border-b border-zinc-200 overflow-hidden">
                          {item.photoUrl ? (
                            <img loading="lazy" decoding="async"
                              src={item.photoUrl}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-zinc-400">
                              <Truck className="w-10 h-10" />
                              <span className="text-xs font-mono">{item.internalCode}</span>
                            </div>
                          )}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-4 pt-8 pb-3 flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-xs text-red-300">
                                {item.internalCode}
                              </div>
                              <div className="text-sm font-bold text-white truncate">
                                {item.name}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono font-bold text-sm text-white tabular-nums">
                                {formatHoursOrNA(item.currentHourMeter, item.hasHourMeter !== false)}
                              </div>
                              <div className="text-[11px] font-medium text-zinc-200">
                                {statusMeta.shortLabel}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                          <div className="space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2 text-zinc-600">
                              <span className="font-semibold text-zinc-900 truncate">
                                {item.client?.name || 'Cliente no asignado'}
                              </span>
                              <span className="text-zinc-500 shrink-0">{item.category}</span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-100">
                              <div>
                                <div className="text-zinc-500">Marca / Modelo</div>
                                <div className="font-medium text-zinc-900 truncate">
                                  {item.brand} {item.model}
                                </div>
                              </div>
                              <div>
                                <div className="text-zinc-500">N° de Serie</div>
                                <div className="font-mono text-zinc-900 truncate">
                                  {item.serialNumber}
                                </div>
                              </div>
                              <div>
                                <div className="text-zinc-500">Próx. Mantención</div>
                                <div className="font-mono font-semibold text-zinc-900 tabular-nums">
                                  {formatHourMeter(item.maintenance?.nextMaintenanceHours)} h
                                </div>
                              </div>
                              <div>
                                <div className="text-zinc-500">Control Pauta</div>
                                <div className={`font-semibold ${maintHealth.textClass}`}>
                                  {maintHealth.label}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="pt-2.5 border-t border-zinc-100 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setDrawerEquipmentId(item.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Ver ficha
                            </button>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setTelemetryEquip(item);
                                  setTelemetryHours(String(item.currentHourMeter));
                                  setTelemetryStatus(item.operationalStatus);
                                }}
                                className="p-1.5 text-zinc-600 hover:text-red-700 hover:bg-zinc-100 rounded"
                                title="Actualizar horómetro y estado rápido"
                              >
                                <Gauge className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingIntervention(null);
                                  setInterventionDefaultEquipId(item.id);
                                  setInterventionModalOpen(true);
                                }}
                                className="p-1.5 text-zinc-600 hover:text-red-700 hover:bg-red-50 rounded"
                                hidden={readOnly}
                                title="Registrar intervención"
                              >
                                <ClipboardPlus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setQrModalEquipment(item)}
                                className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                                title="Código QR y etiqueta"
                              >
                                <QrCode className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingEquipment(item);
                                  setEquipmentModalOpen(true);
                                }}
                                className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                                hidden={readOnly}
                                title="Editar equipo"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteEquip(item)}
                                className="p-1.5 text-zinc-500 hover:text-red-700 hover:bg-red-50 rounded"
                                hidden={readOnly}
                                title="Eliminar equipo"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 2: INTERVENTIONS */}
          {activeTab === 'interventions' && (
            <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-zinc-200 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por folio, código de equipo o descripción..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
                  <select
                    value={clientFilter}
                    onChange={(e) => setClientFilter(Number(e.target.value))}
                    hidden={clients.length <= 1}
                    className={FILTER_SELECT}
                  >
                    <option value={0}>CLIENTES</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  {renderFleetFilters()}

                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className={FILTER_SELECT}
                  >
                    <option value="ALL">TIPO</option>
                    <option value="DIAGNOSTICO">Diagnóstico</option>
                    <option value="REPARACION">Reparación</option>
                    <option value="MANTENCION_PREVENTIVA">Preventiva</option>
                    <option value="INSPECCION_TECNICA">Inspección</option>
                    <option value="MANTENCION_CORRECTIVA">Correctiva</option>
                  </select>

                  <div
                    className="inline-flex items-center gap-1 p-1 bg-zinc-100 border border-zinc-200 rounded-lg shrink-0 col-span-2 justify-self-start"
                    role="group"
                    aria-label="Modalidad de visualización de intervenciones"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setInterventionViewMode('list');
                        writeViewPref('seimco_ui_interv_view', 'list');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        interventionViewMode === 'list'
                          ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                      title="Vista de lista"
                    >
                      <List className="w-3.5 h-3.5" />
                      Lista
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInterventionViewMode('icons');
                        writeViewPref('seimco_ui_interv_view', 'icons');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        interventionViewMode === 'icons'
                          ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                      title="Vista de iconos"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      Iconos
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInterventionViewMode('columns');
                        writeViewPref('seimco_ui_interv_view', 'columns');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        interventionViewMode === 'columns'
                          ? 'bg-white text-zinc-950 shadow-xs border border-zinc-200'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                      title="Vista de columnas"
                    >
                      <Columns3 className="w-3.5 h-3.5" />
                      Columnas
                    </button>
                  </div>
                </div>
              </div>

              {loading ? (
                <div className="p-6 space-y-3">
                  <div className="h-12 bg-zinc-100 rounded animate-pulse" />
                  <div className="h-12 bg-zinc-100 rounded animate-pulse" />
                  <div className="h-12 bg-zinc-100 rounded animate-pulse" />
                </div>
              ) : filteredInterventions.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm text-zinc-600">
                    No se encontraron registros de intervención que coincidan con la búsqueda actual.
                  </p>
                  {(searchQuery || clientFilter !== 0 || typeFilter !== 'ALL' || equipFilter !== 0 || groupFilter !== 'ALL' || statusFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        clearFleetFilters();
                        setTypeFilter('ALL');
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 rounded-lg"
                    >
                      Limpiar filtros
                    </button>
                  )}
                </div>
              ) : interventionViewMode === 'list' ? (
                <div className="overflow-x-auto lg:overflow-visible">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
                        <th className="py-3 pl-4 pr-3 whitespace-nowrap">Fecha / Folio</th>
                        <th className="py-3 px-3">Equipo</th>
                        <th className="py-3 px-3 whitespace-nowrap hidden sm:table-cell">Tipo</th>
                        <th className="py-3 px-3 hidden md:table-cell">Detalle</th>
                        <th className="py-3 px-3 hidden lg:table-cell">Resultado</th>
                        <th className="py-3 px-2 w-10">
                          <span className="sr-only">Acciones</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 text-sm">
                      {filteredInterventions.map((row) => {
                        const eq = row.equipmentId ? equipmentMap.get(row.equipmentId) : undefined;
                        const typeMeta = WORK_TYPE_META[row.workType];
                        const photoCount = row.photoCount ?? row.photos?.length ?? 0;
                        return (
                          <tr
                            key={row.id}
                            onClick={() => eq && setDrawerEquipmentId(eq.id)}
                            className={`align-top transition-colors ${eq ? 'cursor-pointer hover:bg-zinc-50' : ''}`}
                            title={eq ? 'Ver equipo' : undefined}
                          >
                            <td className="py-3 pl-4 pr-3 whitespace-nowrap">
                              <div className="font-mono text-xs text-zinc-600">
                                {formatDateDisplay(row.interventionDate)}
                              </div>
                              <div className="font-mono text-xs font-bold text-zinc-950">
                                {row.folioNumber}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-xs">
                              <div className="font-mono font-bold text-red-700">
                                {eq?.internalCode || '—'}
                              </div>
                              <div className="font-medium text-zinc-900">{eq?.name || 'Equipo'}</div>
                              <div className="font-mono text-zinc-500 tabular-nums">
                                {formatHourMeter(row.hourMeter)} h
                              </div>
                              <span
                                className={`sm:hidden inline-block mt-1 px-2 py-0.5 text-[11px] font-semibold rounded ${typeMeta.bgClass} ${typeMeta.textClass}`}
                              >
                                {typeMeta.shortLabel}
                              </span>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap hidden sm:table-cell">
                              <span
                                className={`inline-block px-2 py-0.5 text-xs font-semibold rounded ${typeMeta.bgClass} ${typeMeta.textClass}`}
                              >
                                {typeMeta.shortLabel}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-xs text-zinc-800 hidden md:table-cell">
                              <div className="line-clamp-2">{row.description}</div>
                              {photoCount > 0 && (
                                <div className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 mt-1">
                                  <Camera className="w-3 h-3" />
                                  {photoCount} {photoCount === 1 ? 'foto' : 'fotos'}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-xs text-zinc-700 hidden lg:table-cell">
                              <div className="font-medium text-zinc-900 line-clamp-2">{row.finalResult}</div>
                              <div className="text-zinc-500">
                                {OPERATIONAL_STATUS_META[row.finalEquipmentStatus]?.shortLabel}
                              </div>
                            </td>
                            <td className="py-3 px-2 text-right">{renderInterventionMenu(row, eq)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : interventionViewMode === 'icons' ? (
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-zinc-50/50">
                  {filteredInterventions.map((row) => {
                    const eq = row.equipmentId ? equipmentMap.get(row.equipmentId) : undefined;
                    const typeMeta = WORK_TYPE_META[row.workType];
                    const photoCount = row.photoCount ?? row.photos?.length ?? 0;
                    return (
                      <article
                        key={row.id}
                        onClick={() => eq && setDrawerEquipmentId(eq.id)}
                        className={`bg-white border border-zinc-200 rounded-xl p-4 flex flex-col justify-between gap-3 transition-all ${
                          eq ? 'cursor-pointer hover:border-red-300 hover:shadow-md' : ''
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-mono text-zinc-600 tabular-nums">
                              {formatDateDisplay(row.interventionDate)} · Folio{' '}
                              <strong className="text-zinc-950">{row.folioNumber}</strong>
                            </span>
                            <span className={`font-semibold shrink-0 ${typeMeta.textClass}`}>
                              {typeMeta.shortLabel}
                            </span>
                          </div>

                          <div className="flex items-baseline justify-between gap-2">
                            <div className="text-left min-w-0">
                              <span className="font-mono font-bold text-xs text-red-700 mr-1.5">
                                {eq?.internalCode || '—'}
                              </span>
                              <span className="font-semibold text-sm text-zinc-950 truncate">
                                {eq?.name || 'Equipo'}
                              </span>
                            </div>
                            <span className="font-mono text-xs font-semibold text-zinc-700 tabular-nums shrink-0">
                              {formatHourMeter(row.hourMeter)} h
                            </span>
                          </div>

                          <p className="text-xs text-zinc-700 leading-relaxed line-clamp-3">
                            {row.description}
                          </p>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-zinc-100">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                            <span className="truncate">
                              {OPERATIONAL_STATUS_META[row.finalEquipmentStatus]?.label}
                            </span>
                            {photoCount > 0 && (
                              <span className="inline-flex items-center gap-1 font-medium text-red-700 shrink-0">
                                <Camera className="w-3 h-3" />
                                {photoCount} {photoCount === 1 ? 'foto' : 'fotos'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-zinc-500">Ver equipo</span>
                            {renderInterventionMenu(row, eq)}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start bg-zinc-50/50">
                  {[
                    {
                      key: 'PREVENTIVA',
                      title: 'Mantención Preventiva',
                      accentClass: 'text-emerald-800',
                      items: filteredInterventions.filter(
                        (r) => r.workType === 'MANTENCION_PREVENTIVA'
                      ),
                    },
                    {
                      key: 'CORRECTIVA',
                      title: 'Mantención Correctiva',
                      accentClass: 'text-red-800',
                      items: filteredInterventions.filter(
                        (r) => r.workType === 'MANTENCION_CORRECTIVA'
                      ),
                    },
                    {
                      key: 'REPARACION',
                      title: 'Reparaciones',
                      accentClass: 'text-amber-800',
                      items: filteredInterventions.filter((r) => r.workType === 'REPARACION'),
                    },
                    {
                      key: 'INSPECCION_DIAGNOSTICO',
                      title: 'Inspección y Diagnóstico',
                      accentClass: 'text-blue-800',
                      items: filteredInterventions.filter(
                        (r) => r.workType === 'INSPECCION_TECNICA' || r.workType === 'DIAGNOSTICO'
                      ),
                    },
                  ].map((col) => (
                    <div
                      key={col.key}
                      className="bg-zinc-100/80 border border-zinc-200 rounded-xl overflow-hidden flex flex-col"
                    >
                      <div className="px-3.5 py-2.5 bg-white border-b border-zinc-200 flex items-center justify-between gap-2">
                        <span className={`text-xs font-bold truncate ${col.accentClass}`}>
                          {col.title}
                        </span>
                        <span className="font-mono text-xs font-semibold text-zinc-600 tabular-nums shrink-0">
                          {col.items.length}
                        </span>
                      </div>
                      <div className="p-2.5 space-y-2.5">
                        {col.items.length === 0 ? (
                          <div className="py-6 px-3 text-center text-xs text-zinc-400">
                            Sin registros en esta columna
                          </div>
                        ) : (
                          col.items.map((row) => {
                            const eq = row.equipmentId
                              ? equipmentMap.get(row.equipmentId)
                              : undefined;
                            const photoCount = row.photoCount ?? row.photos?.length ?? 0;
                            return (
                              <article
                                key={row.id}
                                onClick={() => eq && setDrawerEquipmentId(eq.id)}
                                className={`bg-white border border-zinc-200 rounded-lg p-3 space-y-2 transition-all ${
                                  eq ? 'cursor-pointer hover:border-red-300 hover:shadow-md' : ''
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-500">
                                  <span>{formatDateDisplay(row.interventionDate)}</span>
                                  <span className="font-bold text-zinc-900">
                                    Folio {row.folioNumber}
                                  </span>
                                </div>

                                <div>
                                  <div className="text-left block w-full">
                                    <div className="font-mono font-bold text-xs text-red-700">
                                      {eq?.internalCode || '—'} ·{' '}
                                      <span className="text-zinc-600 tabular-nums">
                                        {formatHourMeter(row.hourMeter)} h
                                      </span>
                                    </div>
                                    <div className="font-semibold text-xs text-zinc-950 truncate">
                                      {eq?.name || 'Equipo'}
                                    </div>
                                  </div>
                                </div>

                                <p className="text-xs text-zinc-700 line-clamp-3 leading-snug">
                                  {row.description}
                                </p>

                                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 pt-1 border-t border-zinc-100">
                                  <span className="truncate">
                                    {OPERATIONAL_STATUS_META[row.finalEquipmentStatus]?.shortLabel}
                                  </span>
                                  {photoCount > 0 && (
                                    <span className="inline-flex items-center gap-1 font-medium text-red-700 shrink-0">
                                      <Camera className="w-3 h-3" />
                                      {photoCount}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center justify-end pt-1">
                                  {renderInterventionMenu(row, eq)}
                                </div>
                              </article>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: PREVENTIVE MAINTENANCE */}
          {activeTab === 'maintenance' && (
            <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-600">
                  Equipos ordenados por urgencia de mantención preventiva (vencidos primero).
                </p>
                <div className="grid grid-cols-2 gap-2.5 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center">
                  {clients.length > 1 && (
                    <select
                      value={clientFilter}
                      onChange={(e) => setClientFilter(Number(e.target.value))}
                      className={FILTER_SELECT}
                    >
                      <option value={0}>CLIENTES</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {renderFleetFilters()}
                  <select
                    value={maintFilter}
                    onChange={(e) => setMaintFilter(e.target.value)}
                    className={FILTER_SELECT}
                  >
                    <option value="ALL">MANTENIMIENTO</option>
                    <option value="VENCIDO">Vencido</option>
                    <option value="PROXIMO">Próximo</option>
                    <option value="VIGENTE">Vigente</option>
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
                      <th className="py-3 px-4 whitespace-nowrap">Código</th>
                      <th className="py-3 px-4">Equipo / Cliente</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Horómetro Actual</th>
                      <th className="py-3 px-4 whitespace-nowrap">Estado Operativo</th>
                      <th className="py-3 px-4 whitespace-nowrap">Horas Restantes</th>
                      <th className={`py-3 px-4 text-right ${readOnly ? 'hidden' : ''}`}>Mantención</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 text-sm">
                    {maintenanceSortedEquipment.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-10 px-4 text-center text-sm text-zinc-500">
                          <p>No hay equipos que coincidan con los filtros.</p>
                          <button
                            type="button"
                            onClick={() => {
                              clearFleetFilters();
                              setMaintFilter('ALL');
                            }}
                            className="mt-3 px-3 py-1.5 text-xs font-medium bg-zinc-100 hover:bg-zinc-200 rounded-lg"
                          >
                            Limpiar filtros
                          </button>
                        </td>
                      </tr>
                    )}
                    {maintenanceSortedEquipment.map((eq) => {
                      const health = computeMaintenanceHealth(eq.currentHourMeter, eq.maintenance, eq.hasHourMeter !== false);
                      return (
                        <tr key={eq.id} className="hover:bg-zinc-50/80">
                          <td className="py-3 px-4 font-mono font-bold text-xs text-zinc-950 whitespace-nowrap">
                            {eq.internalCode}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-zinc-900">{eq.name}</div>
                            <div className="text-xs text-zinc-500">{eq.client?.name}</div>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-xs text-right tabular-nums whitespace-nowrap">
                            {formatHoursOrNA(eq.currentHourMeter, eq.hasHourMeter !== false, ' hrs')}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center justify-center text-center leading-tight min-w-[8.5rem] px-2.5 py-1 text-xs font-bold border rounded ${OPERATIONAL_STATUS_META[eq.operationalStatus].bgClass} ${OPERATIONAL_STATUS_META[eq.operationalStatus].textClass} ${OPERATIONAL_STATUS_META[eq.operationalStatus].borderClass}`}
                            >
                              {OPERATIONAL_STATUS_META[eq.operationalStatus].label}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {health.noHourMeter ? (
                              <span className="inline-block px-2.5 py-1 text-xs font-semibold border rounded bg-zinc-100 text-zinc-700 border-zinc-300">
                                N/A · sin horómetro
                              </span>
                            ) : (
                              <span
                                className={`inline-block px-2.5 py-1 text-xs font-semibold border rounded ${health.bgClass} ${health.textClass} ${health.borderClass}`}
                              >
                                {health.label}
                                {eq.maintenance && (
                                  <>
                                    {' · '}
                                    <span className="font-mono tabular-nums">
                                      {formatHourMeter(health.remainingHours)} hrs
                                    </span>
                                  </>
                                )}
                              </span>
                            )}
                          </td>
                          <td className={`py-3 px-4 text-right whitespace-nowrap ${readOnly ? 'hidden' : ''}`}>
                            <button
                              type="button"
                              onClick={() => setMaintModalEquipment(eq)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-50 rounded-lg"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                              Mantención
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB 4: CLIENTS */}
          {activeTab === 'clients' && shownClientId !== null && (() => {
            const c = clients.find((x) => x.id === shownClientId);
            if (!c) return null;
            const clientEquipment = sortedEquipment.filter((e) => e.clientId === c.id);
            return (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={closeClient}
                  hidden={readOnly}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-zinc-700 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Volver a clientes
                </button>

                <section className="bg-white border border-zinc-200 rounded-xl p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-lg font-bold text-zinc-950">{c.name}</h2>
                      {c.taxId && (
                        <div className="text-xs font-mono text-zinc-500">RUT: {c.taxId}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={clientEquipment.length === 0}
                        onClick={() => {
                          setClientReportError('');
                          setClientReport({ clientId: c.id, selected: clientEquipment.map((e) => e.id) });
                        }}
                        className="inline-flex items-center gap-1.5 mr-1 px-3 py-1.5 text-xs sm:text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-40"
                        title="Informe completo del cliente (PDF o Word)"
                      >
                        <FileDown className="w-4 h-4" />
                        Informe
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditClientModal(c)}
                        hidden={readOnly}
                        className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                        title="Editar cliente"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteClient(c)}
                        hidden={clientRestricted}
                        className="p-1.5 text-zinc-500 hover:text-red-700 hover:bg-red-50 rounded"
                        title="Eliminar cliente"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-zinc-600">
                    {c.contactName && <div>Contacto: {c.contactName}</div>}
                    {c.contactEmail && <div>Correo: {c.contactEmail}</div>}
                    {c.contactPhone && <div>Fono: {c.contactPhone}</div>}
                    {c.address && <div>Dirección: {c.address}</div>}
                  </div>
                  {c.notes && <p className="mt-2 text-sm text-zinc-500">{c.notes}</p>}
                </section>

                <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-zinc-200 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-zinc-950">Equipos del cliente</h3>
                    <span className="font-mono text-xs font-semibold text-zinc-700 bg-zinc-100 px-2 py-1 rounded">
                      {clientEquipment.length}{' '}
                      {clientEquipment.length === 1 ? 'equipo' : 'equipos'}
                    </span>
                  </div>
                  {clientEquipment.length === 0 ? (
                    <div className="p-8 text-center text-sm text-zinc-500">
                      Este cliente todavía no tiene equipos registrados.
                    </div>
                  ) : (
                    <ul className="divide-y divide-zinc-200">
                      {clientEquipment.map((item) => {
                        const statusMeta = OPERATIONAL_STATUS_META[item.operationalStatus];
                        const health = computeMaintenanceHealth(item.currentHourMeter, item.maintenance, item.hasHourMeter !== false);
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => setDrawerEquipmentId(item.id)}
                              className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-zinc-50 transition-colors"
                              title="Ver ficha e historial"
                            >
                              <span className="w-14 h-11 rounded border border-zinc-200 bg-zinc-100 overflow-hidden shrink-0 flex items-center justify-center">
                                {item.photoUrl ? (
                                  <img loading="lazy" decoding="async"
                                    src={item.photoUrl}
                                    alt={item.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Truck className="w-4 h-4 text-zinc-400" />
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block font-mono font-bold text-[11px] text-red-700">
                                  {item.internalCode}
                                </span>
                                <span className="block font-semibold text-zinc-900 leading-snug">
                                  {item.name}
                                </span>
                                <span className="block text-xs text-zinc-500">
                                  {item.brand} {item.model} · {formatHoursOrNA(item.currentHourMeter, item.hasHourMeter !== false)} ·{' '}
                                  <span className={health.textClass}>
                                    {health.noHourMeter ? 'N/A' : health.status === 'VENCIDO'
                                      ? 'Mant. vencida'
                                      : health.status === 'PROXIMO'
                                        ? 'Mant. próxima'
                                        : 'Mant. vigente'}
                                  </span>
                                </span>
                              </span>
                              <span
                                className={`shrink-0 inline-flex items-center justify-center text-center leading-tight w-[7.5rem] sm:w-36 min-h-[1.75rem] px-2 py-1 text-xs font-semibold border rounded ${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`}
                              >
                                {statusMeta.shortLabel}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            );
          })()}

          {activeTab === 'clients' && shownClientId === null && (
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {clients.map((c) => {
                const countEq = equipment.filter((e) => e.clientId === c.id).length;
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openClient(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') openClient(c.id);
                    }}
                    title={`Ver equipos de ${c.name}`}
                    className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-4 cursor-pointer hover:border-red-300 hover:shadow-md transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-zinc-950">{c.name}</h3>
                          {c.taxId && (
                            <div className="text-xs font-mono text-zinc-500">RUT: {c.taxId}</div>
                          )}
                        </div>
                        <span className="font-mono text-xs font-semibold text-zinc-700 bg-zinc-100 px-2 py-1 rounded">
                          {countEq} {countEq === 1 ? 'equipo' : 'equipos'}
                        </span>
                      </div>

                      <div className="text-xs text-zinc-600 space-y-1 pt-1">
                        {c.contactName && <div>Contacto: {c.contactName}</div>}
                        {c.contactEmail && <div>Correo: {c.contactEmail}</div>}
                        {c.contactPhone && <div>Fono: {c.contactPhone}</div>}
                        {c.address && <div>Dirección: {c.address}</div>}
                        {c.notes && <div className="text-zinc-500 pt-1">{c.notes}</div>}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-100">
                      <span className="text-xs font-semibold text-red-700">
                        Ver equipos ({countEq})
                      </span>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditClientModal(c)}
                        hidden={readOnly}
                          className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                          title="Editar cliente"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteClient(c)}
                          hidden={clientRestricted}
                          className="p-1.5 text-zinc-500 hover:text-red-700 hover:bg-red-50 rounded"
                          title="Eliminar cliente"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* TAB 5: COMPANY SETTINGS & ADMIN USERS */}
          {activeTab === 'profile' && (
            <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
              <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200">
                <div className="flex items-center gap-4 min-w-0">
                  <span className="w-14 h-14 rounded-full bg-red-700 text-white flex items-center justify-center shrink-0">
                    <UserRound className="w-7 h-7" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-zinc-950 truncate">{currentUser.fullName}</h2>
                    <div className="text-xs text-zinc-500 truncate">
                      {currentUser.id === 0 ? 'Admin (cuenta maestra)' : roleLabel(currentUser.role)} · {currentUser.email}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {(canManage || readOnly) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const manuals = await import('../lib/managerManual.ts');
                        if (readOnly) manuals.openClientManual(company);
                        else manuals.openManagerManual(company);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
                    >
                      <FileDown className="w-4 h-4" />
                      Manual de uso
                    </button>
                  )}
                  {currentUser.id !== 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPwForm({ current: '', next: '', confirm: '' });
                        setPwMsg(null);
                        setPwModalOpen(true);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
                    >
                      Cambiar contraseña
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-zinc-200">
              {/* Company identity: Admin & Manager edit, Team reads */}
              <form onSubmit={handleSaveCompanySettings} className="p-6 space-y-4 border-b lg:border-b-0 border-zinc-200 flex flex-col">
                <div>
                  <h3 className="text-sm font-bold text-zinc-950">
                    {readOnly ? 'Empresa de Servicio Técnico' : 'Empresa Administradora (Etiquetas QR y Reportes)'}
                  </h3>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    {readOnly
                      ? 'Empresa que atiende tus equipos y emite los informes técnicos.'
                      : 'Aparecen en las etiquetas QR, las fichas digitales y los informes PDF.'}
                    {!canManage && !readOnly && ' Solo un Admin o Manager puede modificarlos.'}
                  </p>
                </div>
                {settingsSavedMsg && (
                  <div className="p-3 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg">
                    {settingsSavedMsg}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Marca Comercial *</label>
                    <input
                      type="text"
                      required
                      readOnly={!canManage}
                      value={companyForm.companyName}
                      onChange={(e) => setCompanyForm({ ...companyForm, companyName: e.target.value })}
                      className={canManage ? 'w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg' : 'w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-zinc-50 text-zinc-600'}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Razón Social *</label>
                    <input
                      type="text"
                      required
                      readOnly={!canManage}
                      value={companyForm.legalName}
                      onChange={(e) => setCompanyForm({ ...companyForm, legalName: e.target.value })}
                      className={canManage ? 'w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg' : 'w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-zinc-50 text-zinc-600'}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-zinc-700 mb-1">Giro / Descripción de Servicio</label>
                    <input
                      type="text"
                      readOnly={!canManage}
                      value={companyForm.businessLine}
                      onChange={(e) => setCompanyForm({ ...companyForm, businessLine: e.target.value })}
                      className={canManage ? 'w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg' : 'w-full px-3 py-2 text-sm border border-zinc-200 rounded-lg bg-zinc-50 text-zinc-600'}
                    />
                  </div>
                </div>
                {canManage && (
                  <div className="flex justify-end mt-auto">
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="px-5 py-2 text-sm font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
                    >
                      {savingSettings ? 'Guardando...' : 'Guardar empresa'}
                    </button>
                  </div>
                )}
              </form>

              {/* Technical responsible = signed-in user */}
              <div className="p-6 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-zinc-950">{readOnly ? 'Mis Datos' : 'Responsable Técnico'}</h3>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    {readOnly
                      ? 'Tu nombre y el correo con el que ingresas al sistema.'
                      : 'Tus datos. Aparecen como responsable en los informes PDF y etiquetas que generes.'}
                  </p>
                </div>
                {currentUser.id === 0 ? (
                  <p className="text-sm text-zinc-600">
                    La cuenta maestra no tiene datos personales. Crea tu usuario en{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="font-semibold text-red-700 underline"
                    >
                      Usuarios
                    </button>{' '}
                    e ingresa con tu correo.
                  </p>
                ) : (
                  <form onSubmit={handleSaveProfile} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">Nombre completo *</label>
                        <input
                          type="text"
                          required
                          value={profileForm.fullName}
                          onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                        />
                      </div>
                      <div hidden={readOnly}>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">Cargo / Especialidad</label>
                        <input
                          type="text"
                          value={profileForm.title}
                          onChange={(e) => setProfileForm({ ...profileForm, title: e.target.value })}
                          placeholder="Ej. Ingeniero Mecánico"
                          className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                        />
                      </div>
                      <div hidden={readOnly}>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">Teléfono</label>
                        <input
                          type="tel"
                          value={profileForm.phone}
                          onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                          placeholder="+56 9 ..."
                          className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-zinc-700 mb-1">Correo *</label>
                        <input
                          type="email"
                          required
                          value={profileForm.email}
                          onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                        />
                        <p className="text-[11px] text-zinc-500 mt-1">Es también tu correo para ingresar.</p>
                      </div>
                    </div>
                    {profileMsg && (
                      <div className={`text-xs ${profileMsg.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                        {profileMsg.text}
                      </div>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={profileSaving}
                        className="px-5 py-2 text-sm font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-50"
                      >
                        {profileSaving ? 'Guardando...' : 'Guardar mis datos'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
              </div>
            </section>
          )}

          {activeTab === 'settings' && (
            <section className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
                  <Users className="w-4 h-4 text-red-700" />
                  Usuarios Autorizados
                </h2>
                <p className="text-xs text-zinc-600 mt-0.5">
                  Cada persona ingresa con su correo y su propia contraseña. Entrégale una clave temporal: en su primer
                  ingreso el sistema le pedirá crear su contraseña. <strong>Admin</strong> y <strong>Manager</strong>{' '}
                  gestionan usuarios y datos de la empresa; <strong>Team</strong> opera equipos, clientes e intervenciones;{' '}
                  <strong>Cliente</strong> solo consulta los equipos, intervenciones e informes de su propia empresa.
                </p>
              </div>

              <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-lg">
                {adminUsers.length === 0 && (
                  <div className="p-4 text-sm text-zinc-500">
                    Aún no hay administradores personales. Agregue el primero abajo.
                  </div>
                )}
                {adminUsers.map((u) => {
                  const active = u.isActive ?? true;
                  const isMe = u.id === currentUser.id;
                  // A Manager cannot modify Admin profiles
                  const locked = isMe || (!isAdmin && u.role === 'admin');
                  return (
                    <button
                      type="button"
                      key={u.id}
                      onClick={() => (isMe ? setActiveTab('profile') : !locked && openEditUser(u))}
                      disabled={locked && !isMe}
                      title={isMe ? 'Editar mis datos' : locked ? 'Solo un Admin puede editar este usuario' : 'Editar usuario'}
                      className="w-full text-left p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 hover:bg-zinc-50 disabled:hover:bg-transparent disabled:cursor-default transition-colors"
                    >
                      <span className="min-w-0 flex items-center gap-3">
                        <span
                          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                            active ? 'bg-red-50 text-red-700' : 'bg-zinc-100 text-zinc-400'
                          }`}
                        >
                          <UserRound className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className={`block text-sm font-semibold truncate ${active ? 'text-zinc-900' : 'text-zinc-400'}`}>
                            {u.fullName}
                            {isMe && <span className="ml-1.5 text-xs font-medium text-zinc-500">(tú)</span>}
                          </span>
                          <span className="block text-xs text-zinc-500 truncate">
                            {u.email}
                            {u.title ? ` · ${u.title}` : ''}
                            {u.phone ? ` · ${u.phone}` : ''}
                            {u.role === 'client'
                              ? ` · ${clients.find((c) => c.id === u.allowedClientIds?.[0])?.name || 'Sin empresa asignada'}`
                              : u.role === 'team' && Array.isArray(u.allowedClientIds)
                                ? ` · ${u.allowedClientIds.length} ${u.allowedClientIds.length === 1 ? 'cliente asignado' : 'clientes asignados'}`
                                : ''}
                          </span>
                        </span>
                      </span>
                      <span className="flex items-center gap-2 flex-wrap sm:justify-end shrink-0">
                        <span
                          className={`w-16 text-center px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            u.role === 'client'
                              ? 'bg-blue-50 text-blue-800 border-blue-200'
                              : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                          }`}
                        >
                          {roleLabel(u.role)}
                        </span>
                        {u.mustChangePassword && (
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded border bg-amber-50 text-amber-800 border-amber-200">
                            Clave temporal
                          </span>
                        )}
                        <span
                          className={`w-16 text-center px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-zinc-100 text-zinc-600 border-zinc-200'
                          }`}
                        >
                          {active ? 'Activo' : 'Inactivo'}
                        </span>
                        {!(locked && !isMe) && <Pencil className="w-4 h-4 text-zinc-400" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleCreateAdminUser} className="space-y-3 pt-4 border-t border-zinc-200">
                <div className="text-sm font-semibold text-zinc-900">Agregar nuevo usuario</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Nombre completo"
                    value={newAdminForm.fullName}
                    onChange={(e) => setNewAdminForm({ ...newAdminForm, fullName: e.target.value })}
                    className="px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Correo"
                    value={newAdminForm.email}
                    onChange={(e) => setNewAdminForm({ ...newAdminForm, email: e.target.value })}
                    className="px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                  <input
                    type="text"
                    required
                    minLength={4}
                    autoComplete="off"
                    placeholder="Clave temporal (mín. 4)"
                    value={newAdminForm.password}
                    onChange={(e) => setNewAdminForm({ ...newAdminForm, password: e.target.value })}
                    className="px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                  <select
                    value={newAdminForm.role}
                    onChange={(e) => {
                      const role = e.target.value as UserRole;
                      setNewAdminForm({ ...newAdminForm, role, allowedClientIds: idsForRole(role, role === 'team' ? null : newAdminForm.allowedClientIds) });
                    }}
                    className="px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white"
                    aria-label="Perfil"
                  >
                    <option value="team">Perfil: Team</option>
                    <option value="client">Perfil: Cliente</option>
                    <option value="manager">Perfil: Manager</option>
                    {isAdmin && <option value="admin">Perfil: Admin</option>}
                  </select>
                  {newAdminForm.role === 'team' &&
                    renderClientAccess(newAdminForm.allowedClientIds, (v) =>
                      setNewAdminForm({ ...newAdminForm, allowedClientIds: v })
                    )}
                  {newAdminForm.role === 'client' &&
                    renderClientCompany(newAdminForm.allowedClientIds, (v) =>
                      setNewAdminForm({ ...newAdminForm, allowedClientIds: v })
                    )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingUser}
                    className="px-5 py-2 text-sm font-semibold bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {savingUser ? 'Creando...' : 'Agregar usuario'}
                  </button>
                </div>
              </form>
            </section>
          )}
        </main>
        {/* Pinned to the bottom of the screen when the page content is short */}
        <AppFooter className="px-4 pt-4" />
      </div>

      {/* Own password change */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleChangeOwnPassword}
            className="w-full max-w-sm bg-white border border-zinc-200 rounded-xl shadow-2xl p-5 space-y-3"
          >
            <h3 className="text-base font-bold text-zinc-950">Cambiar contraseña</h3>
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="Contraseña actual"
              value={pwForm.current}
              onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
            />
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Nueva contraseña (mín. 6)"
              value={pwForm.next}
              onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
            />
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Repetir nueva contraseña"
              value={pwForm.confirm}
              onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
            />
            {pwMsg && (
              <div className={`text-xs ${pwMsg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{pwMsg.text}</div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="px-4 py-2 text-sm font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pwSaving}
                className="px-4 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                {pwSaving ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Client report: choose equipment */}
      {clientReport && (() => {
        const rc = clients.find((x) => x.id === clientReport.clientId);
        const clientList = sortedEquipment.filter((e) => e.clientId === clientReport.clientId);
        const group = clientReport.group || 'ALL';
        const list = group === 'ALL' ? clientList : clientList.filter((e) => e.categoryGroup === group);
        const allOn = list.length > 0 && list.every((e) => clientReport.selected.includes(e.id));
        const selectedShown = list.filter((e) => clientReport.selected.includes(e.id)).length;
        // Changing the category shows that category with all its equipment selected
        const chooseGroup = (g: CategoryGroup | 'ALL') => {
          const shown = g === 'ALL' ? clientList : clientList.filter((e) => e.categoryGroup === g);
          setClientReport({ ...clientReport, group: g, selected: shown.map((e) => e.id) });
        };
        const toggle = (id: number) =>
          setClientReport({
            ...clientReport,
            selected: clientReport.selected.includes(id)
              ? clientReport.selected.filter((x) => x !== id)
              : [...clientReport.selected, id],
          });
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white border border-zinc-200 rounded-xl shadow-2xl">
              <div className="p-5 pb-3 flex items-start justify-between gap-3 border-b border-zinc-100">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-zinc-950">Informe del cliente</h3>
                  <p className="text-xs text-zinc-500 truncate">
                    {rc?.name} · Elige los equipos que saldrán en el PDF
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setClientReport(null)}
                  className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                  aria-label="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="px-5 py-2.5 border-b border-zinc-100">
                <div className="text-[11px] font-semibold text-zinc-500 mb-1.5">CATEGORÍA</div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por categoría">
                  {['ALL', ...categoryGroups.map((x) => x.key)].map((g) => {
                    const n = g === 'ALL' ? clientList.length : clientList.filter((e) => e.categoryGroup === g).length;
                    const active = group === g;
                    return (
                      <button
                        key={g}
                        type="button"
                        disabled={n === 0}
                        onClick={() => chooseGroup(g)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-full border transition-colors disabled:opacity-40 ${
                          active
                            ? 'bg-red-700 border-red-700 text-white'
                            : 'bg-white border-zinc-300 text-zinc-700 hover:bg-zinc-50'
                        }`}
                      >
                        {g === 'ALL' ? 'Todas' : groupLabel(g, categoryGroups)} ({n})
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="px-5 py-2.5 flex items-center gap-3 text-sm font-semibold text-zinc-900 border-b border-zinc-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allOn}
                  onChange={() =>
                    setClientReport({ ...clientReport, selected: allOn ? [] : list.map((e) => e.id) })
                  }
                  className="w-4 h-4 accent-red-700"
                />
                Seleccionar todos ({selectedShown}/{list.length})
              </label>
              <ul className="flex-1 overflow-y-auto divide-y divide-zinc-100">
                {list.map((e) => (
                  <li key={e.id}>
                    <label className="px-5 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-zinc-50">
                      <input
                        type="checkbox"
                        checked={clientReport.selected.includes(e.id)}
                        onChange={() => toggle(e.id)}
                        className="w-4 h-4 accent-red-700 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block font-mono font-bold text-[11px] text-red-700">{e.internalCode}</span>
                        <span className="block text-sm text-zinc-900 truncate">
                          {e.name} · {e.brand} {e.model}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="p-4 border-t border-zinc-100 space-y-2">
                {clientReportError && <div className="text-xs text-red-700">{clientReportError}</div>}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setClientReport(null)}
                    className="px-4 py-2 text-sm font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={clientReportBusy || selectedShown === 0}
                    onClick={handleGenerateClientReport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
                  >
                    <FileDown className="w-4 h-4" />
                    {clientReportBusy ? 'Generando...' : 'Ver informe'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Edit a user (Admin/Manager) */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveUserEdit}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-zinc-200 rounded-xl shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-zinc-950">Editar usuario</h3>
                <p className="text-xs text-zinc-500 truncate">{editUser.user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 mb-1">Nombre completo *</label>
                <input
                  type="text"
                  required
                  value={editUser.fullName}
                  onChange={(e) => setEditUser({ ...editUser, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 mb-1">Correo (para ingresar) *</label>
                <input
                  type="email"
                  required
                  value={editUser.email}
                  onChange={(e) => setEditUser({ ...editUser, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Cargo / Especialidad</label>
                <input
                  type="text"
                  value={editUser.title}
                  onChange={(e) => setEditUser({ ...editUser, title: e.target.value })}
                  placeholder="Ej. Técnico Mecánico"
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Teléfono</label>
                <input
                  type="tel"
                  value={editUser.phone}
                  onChange={(e) => setEditUser({ ...editUser, phone: e.target.value })}
                  placeholder="+56 9 ..."
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Perfil</label>
                <select
                  value={editUser.role}
                  onChange={(e) => {
                    const role = e.target.value as UserRole;
                    setEditUser({
                      ...editUser,
                      role,
                      allowedClientIds:
                        role === 'team'
                          ? editUser.role === 'team' ? editUser.allowedClientIds : null
                          : idsForRole(role, editUser.allowedClientIds),
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white"
                >
                  {isAdmin && <option value="admin">Admin</option>}
                  <option value="manager">Manager</option>
                  <option value="team">Team</option>
                  <option value="client">Cliente</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">Estado</label>
                <select
                  value={editUser.isActive ? '1' : '0'}
                  onChange={(e) => setEditUser({ ...editUser, isActive: e.target.value === '1' })}
                  className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg bg-white"
                >
                  <option value="1">Activo</option>
                  <option value="0">Desactivado (no puede ingresar)</option>
                </select>
              </div>
              {editUser.role === 'team' &&
                renderClientAccess(editUser.allowedClientIds, (v) => setEditUser({ ...editUser, allowedClientIds: v }))}
              {editUser.role === 'client' &&
                renderClientCompany(editUser.allowedClientIds, (v) => setEditUser({ ...editUser, allowedClientIds: v }))}
            </div>
            <div className="flex flex-wrap gap-2 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => {
                  setUserAction({ type: 'password', user: editUser.user });
                  setUserActionPassword('');
                  setUserActionError('');
                  setEditUser(null);
                }}
                className="px-3 py-2 text-xs font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
              >
                Cambiar clave
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserAction({ type: 'delete', user: editUser.user });
                  setUserActionError('');
                  setEditUser(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar usuario
              </button>
            </div>
            {editUserError && <div className="text-xs text-red-700">{editUserError}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="px-4 py-2 text-sm font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={editUserBusy}
                className="px-4 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                {editUserBusy ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin user: reset password / delete */}
      {userAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConfirmUserAction}
            className="w-full max-w-sm bg-white border border-zinc-200 rounded-xl shadow-2xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-zinc-950">
                {userAction.type === 'delete' ? 'Eliminar usuario' : 'Cambiar contraseña'}
              </h3>
              <p className="text-sm text-zinc-600 mt-1">
                {userAction.type === 'delete'
                  ? `${userAction.user.fullName} (${userAction.user.email}) perderá el acceso de forma permanente.`
                  : `Clave temporal para ${userAction.user.fullName} (${userAction.user.email}). Al entrar se le pedirá crear una nueva.`}
              </p>
            </div>
            {userAction.type === 'password' && (
              <input
                type="text"
                required
                minLength={4}
                autoFocus
                autoComplete="off"
                placeholder="Clave temporal (mín. 4)"
                value={userActionPassword}
                onChange={(e) => setUserActionPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
              />
            )}
            {userActionError && <div className="text-xs text-red-700">{userActionError}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUserAction(null)}
                className="px-4 py-2 text-sm font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={userActionBusy}
                className="px-4 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                {userActionBusy ? 'Guardando...' : userAction.type === 'delete' ? 'Eliminar' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Equipment Create/Edit Modal */}
      {equipmentModalOpen && !readOnly && (
        <EquipmentFormModal
          clients={clients}
          initialEquipment={editingEquipment}
          categories={categories}
          categoryGroups={categoryGroups}
          onCategoryGroupsChange={setCategoryGroups}
          canManageCategories={canManage}
          onCategoriesChange={(list) => {
            setCategories(list);
            // Group and hour meter of each equipment come from the catalogue: refresh them
            loadDashboard();
          }}
          onClose={() => {
            setEquipmentModalOpen(false);
            setEditingEquipment(null);
          }}
          onSave={handleSaveEquipment}
        />
      )}

      {/* Intervention Create/Edit Modal */}
      {interventionModalOpen && !readOnly && (
        <InterventionModal
          equipmentList={sortedEquipment}
          company={reportCompany}
          defaultEquipmentId={interventionDefaultEquipId}
          editingIntervention={editingIntervention}
          onClose={() => {
            setInterventionModalOpen(false);
            setEditingIntervention(null);
          }}
          onSave={handleSaveIntervention}
        />
      )}

      {/* Maintenance Plan Modal */}
      {maintModalEquipment && !readOnly && (
        <MaintenancePlanModal
          equipment={maintModalEquipment}
          onClose={() => setMaintModalEquipment(null)}
          onSave={handleSaveMaintenancePlan}
        />
      )}

      {/* QR Code Permanent Modal */}
      {qrModalEquipment && (
        <QrLabelModal
          equipment={qrModalEquipment}
          company={reportCompany}
          onClose={() => setQrModalEquipment(null)}
          onPreviewPublicSheet={(token) => {
            setQrModalEquipment(null);
            onPreviewPublicSheet(token);
          }}
        />
      )}

      {/* Equipment Detail Drawer */}
      {drawerEquipment && (
        <EquipmentDetailDrawer
          equipment={drawerEquipment}
          company={reportCompany}
          refreshTrigger={drawerRefreshKey}
          onClose={() => setDrawerEquipmentId(null)}
          onAddIntervention={(eqId) => {
            setEditingIntervention(null);
            setInterventionDefaultEquipId(eqId);
            setInterventionModalOpen(true);
          }}
          onOpenQrModal={(eq) => setQrModalEquipment(eq)}
          onOpenMaintenanceModal={(eq) => setMaintModalEquipment(eq)}
          readOnly={readOnly}
          position={drawerNavIndex >= 0 ? { index: drawerNavIndex, total: drawerNavList.length } : undefined}
          onPrev={drawerNavIndex > 0 ? () => setDrawerEquipmentId(drawerNavList[drawerNavIndex - 1].id) : undefined}
          onNext={
            drawerNavIndex >= 0 && drawerNavIndex < drawerNavList.length - 1
              ? () => setDrawerEquipmentId(drawerNavList[drawerNavIndex + 1].id)
              : undefined
          }
        />
      )}

      {notifOpen && (
        <NotificationsPanel
          notifications={notifications}
          onClose={() => setNotifOpen(false)}
          onOpenEquipment={(id) => setDrawerEquipmentId(id)}
        />
      )}

      {/* Quick Telemetry Update Modal */}
      {telemetryEquip && !readOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-zinc-900">Actualizar Horómetro y Estado</h3>
                <p className="text-xs font-mono text-zinc-500">
                  {telemetryEquip.internalCode} · {telemetryEquip.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTelemetryEquip(null)}
                className="p-1.5 text-zinc-500 hover:text-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTelemetry} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Horómetro Actual (hrs/km)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  required
                  value={telemetryHours}
                  onChange={(e) => setTelemetryHours(e.target.value)}
                  className="w-full px-3 py-2 text-base font-mono font-bold tabular-nums border border-zinc-300 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Estado Operativo
                </label>
                <select
                  value={telemetryStatus}
                  onChange={(e) => setTelemetryStatus(e.target.value as OperationalStatus)}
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
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTelemetryEquip(null)}
                  className="px-3.5 py-2 text-xs font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingTelemetry}
                  className="px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
                >
                  {savingTelemetry ? 'Actualizando...' : 'Guardar cambio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Client Create/Edit Modal */}
      {clientModalOpen && !readOnly && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-900">
                {editingClient ? 'Editar Cliente' : 'Registrar Nuevo Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="p-1.5 text-zinc-500 hover:text-zinc-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveClient} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Nombre o Razón Social *
                  </label>
                  <input
                    type="text"
                    required
                    value={clientForm.name}
                    onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    RUT / ID Tributario
                  </label>
                  <input
                    type="text"
                    value={clientForm.taxId}
                    onChange={(e) => setClientForm({ ...clientForm, taxId: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Persona de Contacto
                  </label>
                  <input
                    type="text"
                    value={clientForm.contactName}
                    onChange={(e) => setClientForm({ ...clientForm, contactName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Correo</label>
                  <input
                    type="email"
                    value={clientForm.contactEmail}
                    onChange={(e) =>
                      setClientForm({ ...clientForm, contactEmail: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={clientForm.contactPhone}
                    onChange={(e) =>
                      setClientForm({ ...clientForm, contactPhone: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Dirección</label>
                  <input
                    type="text"
                    value={clientForm.address}
                    onChange={(e) => setClientForm({ ...clientForm, address: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Notas</label>
                  <textarea
                    rows={2}
                    value={clientForm.notes}
                    onChange={(e) => setClientForm({ ...clientForm, notes: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClientModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingClient}
                  className="px-5 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
                >
                  {savingClient ? 'Guardando...' : 'Guardar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmations (No window.confirm) */}
      {confirmDeleteEquip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-zinc-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-950">Eliminar equipo</h3>
            <p className="text-sm text-zinc-600">
              ¿Confirma eliminar el equipo <strong>{confirmDeleteEquip.internalCode}</strong> ({confirmDeleteEquip.name}) junto a su historial y código QR?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteEquip(null)}
                className="px-4 py-2 text-xs font-medium border border-zinc-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDeleteEquipment(confirmDeleteEquip)}
                className="px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                Eliminar definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-zinc-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-950">Eliminar cliente</h3>
            <p className="text-sm text-zinc-600">
              ¿Confirma eliminar al cliente <strong>{confirmDeleteClient.name}</strong>? Solo es posible si no tiene equipos asociados.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteClient(null)}
                className="px-4 py-2 text-xs font-medium border border-zinc-300 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDeleteClient(confirmDeleteClient)}
                className="px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDeleteIntervention && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white border border-zinc-200 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-zinc-950">Eliminar registro de intervención</h3>
                <p className="text-xs font-mono text-zinc-500">
                  Folio {confirmDeleteIntervention.folioNumber} ·{' '}
                  {formatDateDisplay(confirmDeleteIntervention.interventionDate)}
                </p>
              </div>
            </div>
            <p className="text-sm text-zinc-700 leading-relaxed">
              ¿Está seguro de que desea eliminar este registro? Esta acción eliminará el informe y
              sus fotografías asociadas.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingIntervention}
                onClick={() => setConfirmDeleteIntervention(null)}
                className="px-4 py-2 text-xs font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingIntervention}
                onClick={() => handleDeleteIntervention(confirmDeleteIntervention)}
                className="px-4 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50"
              >
                {deletingIntervention ? 'Eliminando...' : 'Eliminar registro'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
