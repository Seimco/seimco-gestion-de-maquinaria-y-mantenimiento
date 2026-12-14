import crypto from 'node:crypto';
import { and, count, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import {
  equipmentPhotoPath,
  interventionPhotoIdFromLink,
  interventionPhotoPath,
  isEquipmentPhotoLink,
  publicEquipmentPhoto,
} from '../lib/photoLinks.ts';
import { db } from './index.ts';
import { CategoryGroup, EquipmentCategory, EquipmentCategoryGroup, categoryKey } from '../types.ts';
import {
  categorias,
  gruposCategoria,
  clientes,
  codigosQr,
  configuracionEmpresa,
  equipos,
  fotosIntervencion,
  intervenciones,
  mantenciones,
  usuarios,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export function sanitizeImageUrl(url?: string | null): string {
  const val = (url || '').trim();
  if (!val) return '';
  if (val.startsWith('/src/assets/') || val.startsWith('/assets/')) return val;
  if (val.startsWith('https://') || val.startsWith('http://')) return val;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/i.test(val)) {
    return val;
  }
  return '';
}

export function generatePermanentQrToken(): string {
  return `eq-${crypto.randomBytes(6).toString('hex')}`;
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        // Ensure default company settings row exists
        const settingsRows = await db.select().from(configuracionEmpresa).limit(1);
    const cats = await listCategories().catch(() => [] as EquipmentCategory[]);
        if (settingsRows.length === 0) {
          await db.insert(configuracionEmpresa).values({
            companyName: 'SEIMCO',
            legalName: 'SEIMCO ENGINEER GROUP SPA',
            businessLine: 'Mantención y reparación de maquinaria pesada, grúas horquilla y vehículos industriales',
            representativeName: 'Manuel Meneses Avello',
            representativeTitle: 'Ingeniero Mecánico',
            phone: '+56 9 4061 0665',
            email: 'seimcoservicio@gmail.com',
            address: 'Parque Industrial, Santiago',
          });
        }

        // Seed demo fleet only if database has zero equipment and zero clients
        const [{ value: eqCount }] = await db.select({ value: count() }).from(equipos);
        const [{ value: clCount }] = await db.select({ value: count() }).from(clientes);

        if (eqCount === 0 && clCount === 0) {
          const [c1, c2, c3] = await db
            .insert(clientes)
            .values([
              {
                name: 'Logística Austral S.A.',
                taxId: '76.421.890-3',
                contactName: 'Roberto Vargas',
                contactEmail: 'operaciones@logisticaaustral.cl',
                contactPhone: '+56 9 8234 1120',
                address: 'Av. Américo Vespucio 1450, Pudahuel',
                notes: 'Contrato de mantención preventiva flota de patio y bodega.',
              },
              {
                name: 'Constructora Cordillera Ltda.',
                taxId: '78.912.340-K',
                contactName: 'Carolina Rojas',
                contactEmail: 'maquinaria@cordilleraconstr.cl',
                contactPhone: '+56 9 9145 3380',
                address: 'Ruta 5 Sur Km 28, San Bernardo',
                notes: 'Maquinaria de movimiento de tierra y faena civil.',
              },
              {
                name: 'Minera y Áridos San José',
                taxId: '96.554.120-8',
                contactName: 'Felipe Morales',
                contactEmail: 'mantencion@aridosanjose.cl',
                contactPhone: '+56 9 7782 9901',
                address: 'Camino Lo Echevers 820, Quilicura',
                notes: 'Equipos de carguío y respaldo energético continuo.',
              },
            ])
            .returning();

          const insertedEquipment = await db
            .insert(equipos)
            .values([
              {
                clientId: c1.id,
                internalCode: 'GH-104',
                name: 'Grúa Horquilla 3.0 Ton',
                category: 'Grúa Horquilla',
                brand: 'Komatsu',
                model: 'FG30T-17',
                serialNumber: 'KMT-333842',
                manufactureYear: 2021,
                photoUrl: '/src/assets/images/equip_forklift_komatsu_1796778923076.jpg',
                currentHourMeter: 25236,
                operationalStatus: 'OPERATIVO',
              },
              {
                clientId: c2.id,
                internalCode: 'EX-208',
                name: 'Excavadora Hidráulica 22T',
                category: 'Excavadora',
                brand: 'Caterpillar',
                model: '320D L',
                serialNumber: 'CAT0320DCBW04192',
                manufactureYear: 2020,
                photoUrl: '/src/assets/images/equip_excavator_cat_1796778923741.jpg',
                currentHourMeter: 6485,
                operationalStatus: 'OPERATIVO_CON_OBSERVACIONES',
              },
              {
                clientId: c3.id,
                internalCode: 'GE-012',
                name: 'Grupo Electrógeno 150 kVA',
                category: 'Generador Eléctrico',
                brand: 'Cummins',
                model: 'C150D5',
                serialNumber: 'CMN-8841209',
                manufactureYear: 2022,
                photoUrl: '/src/assets/images/equip_generator_diesel_1796778923963.jpg',
                currentHourMeter: 1840,
                operationalStatus: 'EN_MANTENIMIENTO',
              },
              {
                clientId: c3.id,
                internalCode: 'CF-305',
                name: 'Cargador Frontal Articulado',
                category: 'Cargador Frontal',
                brand: 'Komatsu',
                model: 'WA500-7',
                serialNumber: 'KMT-WA500-71904',
                manufactureYear: 2019,
                photoUrl: '/src/assets/images/equip_loader_wheel_1796778923828.jpg',
                currentHourMeter: 9765,
                operationalStatus: 'FUERA_DE_SERVICIO',
              },
            ])
            .returning();

          const [eq1, eq2, eq3, eq4] = insertedEquipment;

          await db.insert(codigosQr).values([
            { equipmentId: eq1.id, qrToken: 'eq-gh104-komatsu' },
            { equipmentId: eq2.id, qrToken: 'eq-ex208-cat320' },
            { equipmentId: eq3.id, qrToken: 'eq-ge012-cummins' },
            { equipmentId: eq4.id, qrToken: 'eq-cf305-wa500' },
          ]);

          await db.insert(mantenciones).values([
            {
              equipmentId: eq1.id,
              lastMaintenanceDate: '2026-11-12',
              lastMaintenanceHours: 25100,
              intervalHours: 200,
              nextMaintenanceHours: 25300,
              isManualNextHours: false,
              estimatedNextDate: '2026-12-22',
              warningThresholdHours: 30,
            },
            {
              equipmentId: eq2.id,
              lastMaintenanceDate: '2026-10-18',
              lastMaintenanceHours: 6250,
              intervalHours: 250,
              nextMaintenanceHours: 6500,
              isManualNextHours: false,
              estimatedNextDate: '2026-12-12',
              warningThresholdHours: 30,
            },
            {
              equipmentId: eq3.id,
              lastMaintenanceDate: '2026-11-28',
              lastMaintenanceHours: 1750,
              intervalHours: 250,
              nextMaintenanceHours: 2000,
              isManualNextHours: false,
              estimatedNextDate: '2027-01-18',
              warningThresholdHours: 30,
            },
            {
              equipmentId: eq4.id,
              lastMaintenanceDate: '2026-09-05',
              lastMaintenanceHours: 9500,
              intervalHours: 250,
              nextMaintenanceHours: 9750,
              isManualNextHours: false,
              estimatedNextDate: '2026-11-30',
              warningThresholdHours: 30,
            },
          ]);

          await db.insert(intervenciones).values([
            {
              equipmentId: eq1.id,
              interventionDate: '2026-11-12',
              folioNumber: '2365',
              hourMeter: 25100,
              workType: 'MANTENCION_PREVENTIVA',
              description: 'Mantención preventiva 200 hrs: cambio de aceite motor 15W-40, filtro de aceite, filtro de aire primario/secundario, lubricación de mástil y cadenas de levante.',
              finalResult: 'Aprobado sin novedades. Presión hidráulica nominal.',
              finalEquipmentStatus: 'OPERATIVO',
              observations: 'Próximo servicio programado a las 25.300 hrs.',
              createdBy: 'SEIMCO Servicio Técnico',
            },
            {
              equipmentId: eq1.id,
              interventionDate: '2026-10-04',
              folioNumber: '2698',
              hourMeter: 24980,
              workType: 'MANTENCION_CORRECTIVA',
              description: 'Cambio de batería 12V 90Ah y reemplazo de bornes sulfatados. Verificación de carga de alternador (14.2V).',
              finalResult: 'Sistema de arranque restablecido y operativo.',
              finalEquipmentStatus: 'OPERATIVO',
              observations: 'Se recomienda revisión de terminales cada 200 hrs.',
              createdBy: 'SEIMCO Servicio Técnico',
            },
            {
              equipmentId: eq1.id,
              interventionDate: '2026-08-22',
              folioNumber: '2291',
              hourMeter: 24900,
              workType: 'MANTENCION_PREVENTIVA',
              description: 'Mantención preventiva 200 hrs: ajuste de frenos de servicio, revisión de mangueras de inclinación y nivel de aceite transmisión.',
              finalResult: 'Equipo conforme para operación en bodega.',
              finalEquipmentStatus: 'OPERATIVO',
              observations: '',
              createdBy: 'SEIMCO Servicio Técnico',
            },
            {
              equipmentId: eq2.id,
              interventionDate: '2026-10-18',
              folioNumber: '3104',
              hourMeter: 6250,
              workType: 'INSPECCION_TECNICA',
              description: 'Inspección de tren de rodaje, cilindros hidráulicos de aguilón y cambio de filtros de combustible separador de agua.',
              finalResult: 'Operativo con leve exudación en sello de cilindro de balde.',
              finalEquipmentStatus: 'OPERATIVO_CON_OBSERVACIONES',
              observations: 'Programar reemplazo de kit de sellos en próxima pauta de 6.500 hrs.',
              createdBy: 'SEIMCO Servicio Técnico',
            },
            {
              equipmentId: eq3.id,
              interventionDate: '2026-12-07',
              folioNumber: '3412',
              hourMeter: 1840,
              workType: 'DIAGNOSTICO',
              description: 'Revisión de sensor de temperatura de refrigerante y calibración de módulo de control automático de transferencia (ATS).',
              finalResult: 'En banco de pruebas para validación de transferencia bajo carga.',
              finalEquipmentStatus: 'EN_MANTENIMIENTO',
              observations: 'Repuesto original solicitado a proveedor.',
              createdBy: 'SEIMCO Servicio Técnico',
            },
            {
              equipmentId: eq4.id,
              interventionDate: '2026-12-02',
              folioNumber: '3389',
              hourMeter: 9765,
              workType: 'REPARACION',
              description: 'Detección de fisura en manguera de alta presión dirección hidráulica y vencimiento de mantención de 250 hrs.',
              finalResult: 'Equipo detenido preventivamente por seguridad operacional.',
              finalEquipmentStatus: 'FUERA_DE_SERVICIO',
              observations: 'Requiere fabricación de flexible hidráulico y ejecución inmediata de pauta 9.750 hrs.',
              createdBy: 'SEIMCO Servicio Técnico',
            },
          ]);
        }
      } catch (error) {
        console.error('Error during idempotent seed:', error);
        seedPromise = null;
      }
    })();
  }
  return seedPromise;
}

// ---------- Auth & Users ----------

export async function getAuthSetupStatus() {
  try {
    const allUsers = await db.select().from(usuarios);
    const hasPasswordAdmin = allUsers.some((u) => Boolean(u.passwordHash));
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    return {
      needsFirstRunSetup: !hasPasswordAdmin && !hasEnvPasscode,
      hasEnvPasscode,
    };
  } catch (error) {
    console.error('Failed to check auth setup status:', error);
    throw new Error('No se pudo verificar el estado de autenticación.', { cause: error });
  }
}

export async function getUserByUsername(username: string) {
  try {
    const rows = await db
      .select()
      .from(usuarios)
      .where(eq(usuarios.username, username.trim().toLowerCase()))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to fetch user by username:', error);
    throw new Error('Error al consultar usuario.', { cause: error });
  }
}

export type UserRole = 'admin' | 'manager' | 'team' | 'client';

/** Login usernames are derived from the e-mail; make one that is not taken. */
export async function uniqueUsernameFromEmail(email: string) {
  const base =
    email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24) || 'usuario';
  const rows = await db.select({ username: usuarios.username }).from(usuarios);
  const taken = new Set(rows.map((r) => r.username));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
}

export async function getUserByEmail(email: string) {
  try {
    const rows = await db
      .select()
      .from(usuarios)
      .where(eq(usuarios.email, email.trim().toLowerCase()))
      .limit(2);
    // Only unambiguous matches can log in by e-mail
    return rows.length === 1 ? rows[0] : null;
  } catch (error) {
    console.error('Failed to fetch user by email:', error);
    throw new Error('Error al consultar usuario.', { cause: error });
  }
}

export async function getUserById(id: number) {
  try {
    const rows = await db.select().from(usuarios).where(eq(usuarios.id, id)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to fetch user by id:', error);
    throw new Error('Error al consultar usuario.', { cause: error });
  }
}

export async function claimFirstLocalAdmin(params: {
  username: string;
  email: string;
  fullName: string;
  passwordHash: string;
}) {
  try {
    const existing = await db.select().from(usuarios);
    const hasPasswordAdmin = existing.some((u) => Boolean(u.passwordHash));
    if (hasPasswordAdmin) {
      return null; // Already claimed
    }
    const normalizedUsername = params.username.trim().toLowerCase();
    const [created] = await db
      .insert(usuarios)
      .values({
        uid: `local:${normalizedUsername}`,
        username: normalizedUsername,
        email: params.email.trim().toLowerCase(),
        fullName: params.fullName.trim(),
        passwordHash: params.passwordHash,
        role: 'admin',
        isActive: true,
      })
      .onConflictDoUpdate({
        target: usuarios.username,
        set: {
          email: params.email.trim().toLowerCase(),
          fullName: params.fullName.trim(),
          passwordHash: params.passwordHash,
          role: 'admin',
          isActive: true,
        },
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Failed to claim first local admin:', error);
    throw new Error('No se pudo registrar el administrador inicial.', { cause: error });
  }
}

export async function listUsers() {
  try {
    const rows = await db.select().from(usuarios).orderBy(desc(usuarios.createdAt));
    return rows.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      isActive: u.isActive,
      mustChangePassword: u.mustChangePassword,
      title: u.title,
      phone: u.phone,
      allowedClientIds: u.allowedClientIds ?? null,
      hasPassword: Boolean(u.passwordHash),
      createdAt: u.createdAt,
    }));
  } catch (error) {
    console.error('Failed to list users:', error);
    throw new Error('Error al obtener la lista de usuarios.', { cause: error });
  }
}

export async function createAdminUser(params: {
  username: string;
  email: string;
  fullName: string;
  passwordHash?: string | null;
  role?: UserRole;
  allowedClientIds?: number[] | null;
}) {
  try {
    const normalizedUsername = params.username.trim().toLowerCase();
    const [created] = await db
      .insert(usuarios)
      .values({
        uid: `local:${normalizedUsername}`,
        username: normalizedUsername,
        email: params.email.trim().toLowerCase(),
        fullName: params.fullName.trim(),
        passwordHash: params.passwordHash || null,
        role: params.role || 'admin',
        isActive: true,
        mustChangePassword: true,
        allowedClientIds: params.allowedClientIds ?? null,
      })
      .returning();
    return {
      id: created.id,
      username: created.username,
      email: created.email,
      fullName: created.fullName,
      role: created.role,
      isActive: created.isActive,
      mustChangePassword: created.mustChangePassword,
      hasPassword: Boolean(created.passwordHash),
      createdAt: created.createdAt,
    };
  } catch (error) {
    console.error('Failed to create admin user:', error);
    throw new Error('No se pudo crear el usuario administrador. Verifique que el usuario no esté duplicado.', {
      cause: error,
    });
  }
}

export async function updateAdminUser(
  id: number,
  patch: {
    isActive?: boolean;
    passwordHash?: string;
    mustChangePassword?: boolean;
    role?: UserRole;
    fullName?: string;
    email?: string;
    title?: string;
    phone?: string;
    allowedClientIds?: number[] | null;
  }
) {
  try {
    const values: Partial<typeof usuarios.$inferInsert> = {};
    if (typeof patch.isActive === 'boolean') values.isActive = patch.isActive;
    if (patch.passwordHash) values.passwordHash = patch.passwordHash;
    if (typeof patch.mustChangePassword === 'boolean') values.mustChangePassword = patch.mustChangePassword;
    if (patch.role) values.role = patch.role;
    if (typeof patch.fullName === 'string') values.fullName = patch.fullName.trim();
    if (typeof patch.email === 'string') values.email = patch.email.trim().toLowerCase();
    if (typeof patch.title === 'string') values.title = patch.title.trim();
    if (typeof patch.phone === 'string') values.phone = patch.phone.trim();
    if (patch.allowedClientIds !== undefined) values.allowedClientIds = patch.allowedClientIds;
    if (Object.keys(values).length === 0) return null;
    const [updated] = await db.update(usuarios).set(values).where(eq(usuarios.id, id)).returning();
    return updated || null;
  } catch (error) {
    console.error('Failed to update admin user:', error);
    throw new Error('No se pudo actualizar el administrador.', { cause: error });
  }
}

export async function deleteAdminUser(id: number) {
  try {
    const rows = await db.delete(usuarios).where(eq(usuarios.id, id)).returning({ id: usuarios.id });
    return rows.length > 0;
  } catch (error) {
    console.error('Failed to delete admin user:', error);
    throw new Error('No se pudo eliminar el administrador.', { cause: error });
  }
}

// ---------- Clients ----------

export async function listClients() {
  try {
    return await db.select().from(clientes).orderBy(clientes.name);
  } catch (error) {
    console.error('Failed to list clients:', error);
    throw new Error('Error al cargar los clientes.', { cause: error });
  }
}

export async function createClient(data: {
  name: string;
  taxId?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
  notes?: string;
}) {
  try {
    const [created] = await db
      .insert(clientes)
      .values({
        name: data.name.trim(),
        taxId: data.taxId?.trim() || '',
        contactName: data.contactName?.trim() || '',
        contactEmail: data.contactEmail?.trim() || '',
        contactPhone: data.contactPhone?.trim() || '',
        address: data.address?.trim() || '',
        notes: data.notes?.trim() || '',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('Failed to create client:', error);
    throw new Error('No se pudo crear el cliente.', { cause: error });
  }
}

export async function updateClient(
  id: number,
  data: {
    name: string;
    taxId?: string;
    contactName?: string;
    contactEmail?: string;
    contactPhone?: string;
    address?: string;
    notes?: string;
  }
) {
  try {
    const [updated] = await db
      .update(clientes)
      .set({
        name: data.name.trim(),
        taxId: data.taxId?.trim() || '',
        contactName: data.contactName?.trim() || '',
        contactEmail: data.contactEmail?.trim() || '',
        contactPhone: data.contactPhone?.trim() || '',
        address: data.address?.trim() || '',
        notes: data.notes?.trim() || '',
      })
      .where(eq(clientes.id, id))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Failed to update client:', error);
    throw new Error('No se pudo actualizar el cliente.', { cause: error });
  }
}

export async function deleteClient(id: number) {
  try {
    const assigned = await db
      .select({ id: equipos.id })
      .from(equipos)
      .where(eq(equipos.clientId, id))
      .limit(1);
    if (assigned.length > 0) {
      return { deleted: false, reason: 'HAS_EQUIPMENT' as const };
    }
    const [deleted] = await db.delete(clientes).where(eq(clientes.id, id)).returning();
    return { deleted: Boolean(deleted), reason: deleted ? null : ('NOT_FOUND' as const) };
  } catch (error) {
    console.error('Failed to delete client:', error);
    throw new Error('Error al eliminar el cliente.', { cause: error });
  }
}

// ---------- Category groups ----------

const DEFAULT_GROUPS: EquipmentCategoryGroup[] = [
  { key: 'VEHICULOS', name: 'Vehículos' },
  { key: 'GRUAS', name: 'Grúas' },
  { key: 'GRUPOS_ELECTROGENOS', name: 'Grupos electrógenos' },
];

const httpError = (status: number, message: string) => Object.assign(new Error(message), { status });

export async function listCategoryGroups(): Promise<EquipmentCategoryGroup[]> {
  let rows = await db.select().from(gruposCategoria).orderBy(gruposCategoria.id);
  if (rows.length === 0) {
    await db.insert(gruposCategoria).values(DEFAULT_GROUPS).onConflictDoNothing();
    rows = await db.select().from(gruposCategoria).orderBy(gruposCategoria.id);
  }
  return rows.map((r) => ({ key: r.key, name: r.name }));
}

const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim();

export async function createCategoryGroup(rawName: string): Promise<EquipmentCategoryGroup> {
  const name = cleanName(rawName);
  const groups = await listCategoryGroups();
  if (groups.some((g) => categoryKey(g.name) === categoryKey(name))) {
    throw httpError(409, 'Ya existe un grupo con ese nombre.');
  }
  const key = `G${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const [row] = await db.insert(gruposCategoria).values({ key, name }).returning();
  return { key: row.key, name: row.name };
}

/** Renames a group (its key stays, so categories keep pointing to it). */
export async function renameCategoryGroup(key: string, rawName: string): Promise<EquipmentCategoryGroup | null> {
  const name = cleanName(rawName);
  const groups = await listCategoryGroups();
  if (groups.some((g) => g.key !== key && categoryKey(g.name) === categoryKey(name))) {
    throw httpError(409, 'Ya existe un grupo con ese nombre.');
  }
  const [row] = await db.update(gruposCategoria).set({ name }).where(eq(gruposCategoria.key, key)).returning();
  return row ? { key: row.key, name: row.name } : null;
}

/** Deletes a group unless some category still belongs to it. */
export async function deleteCategoryGroup(key: string) {
  const used = await db.select({ id: categorias.id }).from(categorias).where(eq(categorias.groupKey, key));
  if (used.length > 0) return { deleted: false, inUse: used.length };
  await db.delete(gruposCategoria).where(eq(gruposCategoria.key, key));
  return { deleted: true, inUse: 0 };
}

export async function categoryGroupExists(key: string): Promise<boolean> {
  return (await listCategoryGroups()).some((g) => g.key === key);
}

// ---------- Equipment categories ----------

/** Default catalogue, created when the table is empty. */
const DEFAULT_CATEGORIES: Array<Omit<EquipmentCategory, 'id'>> = [
  { name: 'Grúa horquilla', group: 'GRUAS', hasHourMeter: true },
  { name: 'Camión', group: 'VEHICULOS', hasHourMeter: true },
  { name: 'Camioneta', group: 'VEHICULOS', hasHourMeter: true },
  { name: 'Semirremolque', group: 'VEHICULOS', hasHourMeter: false },
  { name: 'Grupo electrógeno', group: 'GRUPOS_ELECTROGENOS', hasHourMeter: true },
];

function toCategory(row: typeof categorias.$inferSelect): EquipmentCategory {
  return {
    id: row.id,
    name: row.name,
    group: row.groupKey,
    hasHourMeter: row.hasHourMeter,
  };
}

export async function listCategories(): Promise<EquipmentCategory[]> {
  let rows = await db.select().from(categorias).orderBy(categorias.name);
  if (rows.length === 0) {
    await db
      .insert(categorias)
      .values(DEFAULT_CATEGORIES.map((c) => ({ name: c.name, groupKey: c.group, hasHourMeter: c.hasHourMeter })))
      .onConflictDoNothing();
    rows = await db.select().from(categorias).orderBy(categorias.name);
  }
  return rows.map(toCategory).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export async function createCategory(data: { name: string; group: CategoryGroup; hasHourMeter: boolean }) {
  const name = data.name.replace(/\s+/g, ' ').trim();
  const existing = await listCategories();
  if (existing.some((c) => categoryKey(c.name) === categoryKey(name))) {
    throw httpError(409, 'Ya existe una categoría con ese nombre.');
  }
  const [row] = await db
    .insert(categorias)
    .values({ name, groupKey: data.group, hasHourMeter: data.hasHourMeter })
    .returning();
  return toCategory(row);
}

/** Changes a category's filter group and/or hour meter flag (the name stays, so equipment keeps it). */
export async function updateCategory(id: number, data: { group?: CategoryGroup; hasHourMeter?: boolean }) {
  const set: Partial<typeof categorias.$inferInsert> = {};
  if (data.group) set.groupKey = data.group;
  if (typeof data.hasHourMeter === 'boolean') set.hasHourMeter = data.hasHourMeter;
  if (Object.keys(set).length === 0) return null;
  const [row] = await db.update(categorias).set(set).where(eq(categorias.id, id)).returning();
  return row ? toCategory(row) : null;
}

/** Deletes a category unless some equipment still uses it (equipment data is never changed here). */
export async function deleteCategory(id: number) {
  const [row] = await db.select().from(categorias).where(eq(categorias.id, id)).limit(1);
  if (!row) return { deleted: false, inUse: 0 };
  const used = await db.select({ category: equipos.category }).from(equipos);
  const inUse = used.filter((u) => categoryKey(u.category) === categoryKey(row.name)).length;
  if (inUse > 0) return { deleted: false, inUse };
  await db.delete(categorias).where(eq(categorias.id, id));
  return { deleted: true, inUse: 0 };
}

/** Category info for an equipment category name (unknown names: no group, with hour meter). */
function categoryInfo(name: string, cats: EquipmentCategory[]) {
  const found = cats.find((c) => categoryKey(c.name) === categoryKey(name));
  return { categoryGroup: found?.group ?? null, hasHourMeter: found ? found.hasHourMeter : true };
}

// ---------- Equipment + Maintenance + QR ----------

export async function getAllEquipmentFull() {
  try {
    await ensureSeeded();
    // Photos are not sent inline: only a fingerprint, turned into a cacheable link below
    const { photoUrl: _photo, ...eqColumns } = getTableColumns(equipos);
    const [eqRows, clRows, mtRows, qrRows, intCounts, cats] = await Promise.all([
      db
        .select({
          ...eqColumns,
          photoRef: sql<string>`case when ${equipos.photoUrl} like 'data:%' then 'data:' || md5(${equipos.photoUrl}) else coalesce(${equipos.photoUrl}, '') end`,
        })
        .from(equipos)
        .orderBy(desc(equipos.createdAt)),
      db.select().from(clientes),
      db.select().from(mantenciones),
      db.select().from(codigosQr),
      db
        .select({ equipmentId: intervenciones.equipmentId, n: count() })
        .from(intervenciones)
        .groupBy(intervenciones.equipmentId),
      listCategories(),
    ]);

    const clientMap = new Map(clRows.map((c) => [c.id, c]));
    const maintMap = new Map(mtRows.map((m) => [m.equipmentId, m]));
    const qrMap = new Map(qrRows.map((q) => [q.equipmentId, q]));
    const intCountMap = new Map(intCounts.map((c) => [c.equipmentId, Number(c.n)]));

    return eqRows.map(({ photoRef, ...eqItem }) => ({
      ...eqItem,
      photoUrl: photoRef.startsWith('data:') ? equipmentPhotoPath(eqItem.id, photoRef.slice(5)) : photoRef,
      client: clientMap.get(eqItem.clientId) || null,
      maintenance: maintMap.get(eqItem.id) || null,
      qrCode: qrMap.get(eqItem.id) || null,
      interventionsCount: intCountMap.get(eqItem.id) || 0,
      ...categoryInfo(eqItem.category, cats),
    }));
  } catch (error) {
    console.error('Failed to fetch equipment list:', error);
    throw new Error('Error al consultar la base de datos de equipos.', { cause: error });
  }
}

export async function createEquipmentWithPlanAndQr(data: {
  clientId: number;
  internalCode: string;
  name: string;
  category: string;
  brand: string;
  model: string;
  serialNumber: string;
  manufactureYear?: number | null;
  photoUrl?: string;
  currentHourMeter: number;
  operationalStatus: string;
  lastMaintenanceDate?: string;
  lastMaintenanceHours?: number;
  intervalHours?: number;
  nextMaintenanceHours?: number;
  isManualNextHours?: boolean;
  estimatedNextDate?: string;
  warningThresholdHours?: number;
}) {
  try {
    const interval = Number(data.intervalHours) > 0 ? Number(data.intervalHours) : 250;
    const lastHours =
      data.lastMaintenanceHours !== undefined && !Number.isNaN(Number(data.lastMaintenanceHours))
        ? Number(data.lastMaintenanceHours)
        : Number(data.currentHourMeter) || 0;
    const isManual = Boolean(data.isManualNextHours);
    const nextHours =
      isManual && data.nextMaintenanceHours !== undefined
        ? Number(data.nextMaintenanceHours)
        : lastHours + interval;

    const created = await db.transaction(async (tx) => {
      const [eqRow] = await tx
        .insert(equipos)
        .values({
          clientId: data.clientId,
          internalCode: data.internalCode.trim().toUpperCase(),
          name: data.name.trim(),
          category: data.category.trim(),
          brand: data.brand.trim(),
          model: data.model.trim(),
          serialNumber: data.serialNumber.trim(),
          manufactureYear: data.manufactureYear || null,
          photoUrl: sanitizeImageUrl(data.photoUrl),
          currentHourMeter: Number(data.currentHourMeter) || 0,
          operationalStatus: data.operationalStatus || 'OPERATIVO',
        })
        .returning();

      const [maintRow] = await tx
        .insert(mantenciones)
        .values({
          equipmentId: eqRow.id,
          lastMaintenanceDate: data.lastMaintenanceDate?.trim() || '',
          lastMaintenanceHours: lastHours,
          intervalHours: interval,
          nextMaintenanceHours: nextHours,
          isManualNextHours: isManual,
          estimatedNextDate: data.estimatedNextDate?.trim() || '',
          warningThresholdHours:
            data.warningThresholdHours && Number(data.warningThresholdHours) > 0
              ? Number(data.warningThresholdHours)
              : 30,
        })
        .returning();

      const [qrRow] = await tx
        .insert(codigosQr)
        .values({
          equipmentId: eqRow.id,
          qrToken: generatePermanentQrToken(),
        })
        .returning();

      return { eqRow, maintRow, qrRow };
    });

    return created;
  } catch (error) {
    console.error('Failed to create equipment:', error);
    throw new Error('No se pudo registrar el equipo. Verifique que el código interno no esté repetido.', {
      cause: error,
    });
  }
}

export async function updateEquipmentAndPlan(
  id: number,
  data: {
    clientId: number;
    internalCode: string;
    name: string;
    category: string;
    brand: string;
    model: string;
    serialNumber: string;
    manufactureYear?: number | null;
    photoUrl?: string;
    currentHourMeter: number;
    operationalStatus: string;
    lastMaintenanceDate?: string;
    lastMaintenanceHours?: number;
    intervalHours?: number;
    nextMaintenanceHours?: number;
    isManualNextHours?: boolean;
    estimatedNextDate?: string;
    warningThresholdHours?: number;
  }
) {
  try {
    const interval = Number(data.intervalHours) > 0 ? Number(data.intervalHours) : 250;
    const lastHours =
      data.lastMaintenanceHours !== undefined && !Number.isNaN(Number(data.lastMaintenanceHours))
        ? Number(data.lastMaintenanceHours)
        : 0;
    const isManual = Boolean(data.isManualNextHours);
    const nextHours =
      isManual && data.nextMaintenanceHours !== undefined
        ? Number(data.nextMaintenanceHours)
        : lastHours + interval;

    return await db.transaction(async (tx) => {
      const [eqRow] = await tx
        .update(equipos)
        .set({
          clientId: data.clientId,
          internalCode: data.internalCode.trim().toUpperCase(),
          name: data.name.trim(),
          category: data.category.trim(),
          brand: data.brand.trim(),
          model: data.model.trim(),
          serialNumber: data.serialNumber.trim(),
          manufactureYear: data.manufactureYear || null,
          // The browser sends back the photo link it received when the photo did not change
          ...(isEquipmentPhotoLink(data.photoUrl) ? {} : { photoUrl: sanitizeImageUrl(data.photoUrl) }),
          currentHourMeter: Number(data.currentHourMeter) || 0,
          operationalStatus: data.operationalStatus || 'OPERATIVO',
          updatedAt: new Date(),
        })
        .where(eq(equipos.id, id))
        .returning();

      if (!eqRow) return null;

      await tx
        .update(mantenciones)
        .set({
          lastMaintenanceDate: data.lastMaintenanceDate?.trim() || '',
          lastMaintenanceHours: lastHours,
          intervalHours: interval,
          nextMaintenanceHours: nextHours,
          isManualNextHours: isManual,
          estimatedNextDate: data.estimatedNextDate?.trim() || '',
          warningThresholdHours:
            data.warningThresholdHours && Number(data.warningThresholdHours) > 0
              ? Number(data.warningThresholdHours)
              : 30,
          updatedAt: new Date(),
        })
        .where(eq(mantenciones.equipmentId, id));

      // Notice: codigos_qr is intentionally NEVER modified on update (permanent QR!)
      return eqRow;
    });
  } catch (error) {
    console.error('Failed to update equipment:', error);
    throw new Error('No se pudo actualizar el equipo.', { cause: error });
  }
}

export async function updateEquipmentTelemetry(
  id: number,
  data: {
    currentHourMeter?: number;
    operationalStatus?: string;
  }
) {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.currentHourMeter !== undefined && !Number.isNaN(Number(data.currentHourMeter))) {
      patch.currentHourMeter = Number(data.currentHourMeter);
    }
    if (data.operationalStatus) {
      patch.operationalStatus = data.operationalStatus;
    }
    const [updated] = await db
      .update(equipos)
      .set(patch)
      .where(eq(equipos.id, id))
      .returning();
    return updated || null;
  } catch (error) {
    console.error('Failed to update equipment telemetry:', error);
    throw new Error('No se pudo actualizar el horómetro o estado.', { cause: error });
  }
}

export async function updateMaintenancePlan(
  equipmentId: number,
  data: {
    lastMaintenanceDate?: string;
    lastMaintenanceHours: number;
    intervalHours: number;
    nextMaintenanceHours?: number;
    isManualNextHours: boolean;
    estimatedNextDate?: string;
    warningThresholdHours: number;
  }
) {
  try {
    const interval = Number(data.intervalHours) > 0 ? Number(data.intervalHours) : 250;
    const lastHours = Number(data.lastMaintenanceHours) || 0;
    const nextHours =
      data.isManualNextHours && data.nextMaintenanceHours !== undefined
        ? Number(data.nextMaintenanceHours)
        : lastHours + interval;

    const [updated] = await db
      .update(mantenciones)
      .set({
        lastMaintenanceDate: data.lastMaintenanceDate?.trim() || '',
        lastMaintenanceHours: lastHours,
        intervalHours: interval,
        nextMaintenanceHours: nextHours,
        isManualNextHours: data.isManualNextHours,
        estimatedNextDate: data.estimatedNextDate?.trim() || '',
        warningThresholdHours:
          Number(data.warningThresholdHours) > 0 ? Number(data.warningThresholdHours) : 30,
        updatedAt: new Date(),
      })
      .where(eq(mantenciones.equipmentId, equipmentId))
      .returning();

    return updated || null;
  } catch (error) {
    console.error('Failed to update maintenance plan:', error);
    throw new Error('No se pudo actualizar la planificación de mantenimiento.', { cause: error });
  }
}

export async function deleteEquipment(id: number) {
  try {
    const [deleted] = await db.delete(equipos).where(eq(equipos.id, id)).returning();
    return Boolean(deleted);
  } catch (error) {
    console.error('Failed to delete equipment:', error);
    throw new Error('No se pudo eliminar el equipo.', { cause: error });
  }
}

// ---------- Interventions ----------

export interface InterventionPhotoInput {
  imageData: string;
  caption?: string;
}

function sanitizePhotosList(photos?: InterventionPhotoInput[] | null) {
  if (!Array.isArray(photos)) return [];
  return photos
    .slice(0, 10)
    .map((p) => ({
      imageData: sanitizeImageUrl(p?.imageData),
      caption: (p?.caption || '').trim().slice(0, 200),
    }))
    .filter((p) => Boolean(p.imageData));
}

async function attachPhotosToInterventions<T extends { id: number }>(rows: T[]) {
  if (rows.length === 0) {
    return rows.map((r) => ({ ...r, photos: [] as Array<{ id: number; imageData: string; caption: string }> }));
  }
  const ids = rows.map((r) => r.id);
  const photoRows = await db
    .select({
      id: fotosIntervencion.id,
      interventionId: fotosIntervencion.interventionId,
      // Data URLs become cacheable links; any other stored URL is passed through
      imageData: sql<string>`case when ${fotosIntervencion.imageData} like 'data:%' then '' else ${fotosIntervencion.imageData} end`,
      caption: fotosIntervencion.caption,
    })
    .from(fotosIntervencion)
    .where(inArray(fotosIntervencion.interventionId, ids))
    .orderBy(fotosIntervencion.id);

  const byInt = new Map<number, Array<{ id: number; imageData: string; caption: string }>>();
  for (const p of photoRows) {
    const arr = byInt.get(p.interventionId) || [];
    arr.push({ id: p.id, imageData: p.imageData || interventionPhotoPath(p.id), caption: p.caption || '' });
    byInt.set(p.interventionId, arr);
  }
  return rows.map((r) => ({
    ...r,
    photos: byInt.get(r.id) || [],
  }));
}

/** Light variant for lists: only the number of photos, not the image data. */
async function attachPhotoCounts<T extends { id: number }>(rows: T[]) {
  if (rows.length === 0) return rows.map((r) => ({ ...r, photos: [], photoCount: 0 }));
  const counts = await db
    .select({ interventionId: fotosIntervencion.interventionId, n: count() })
    .from(fotosIntervencion)
    .where(inArray(fotosIntervencion.interventionId, rows.map((r) => r.id)))
    .groupBy(fotosIntervencion.interventionId);
  const byInt = new Map(counts.map((c) => [c.interventionId, Number(c.n)]));
  return rows.map((r) => ({ ...r, photos: [], photoCount: byInt.get(r.id) || 0 }));
}

export async function listInterventionsByEquipment(equipmentId: number) {
  try {
    const rows = await db
      .select()
      .from(intervenciones)
      .where(eq(intervenciones.equipmentId, equipmentId))
      .orderBy(desc(intervenciones.interventionDate), desc(intervenciones.id));
    return await attachPhotosToInterventions(rows);
  } catch (error) {
    console.error('Failed to list interventions:', error);
    throw new Error('Error al consultar el historial de intervenciones.', { cause: error });
  }
}

export async function listRecentInterventions() {
  try {
    const rows = await db
      .select()
      .from(intervenciones)
      .orderBy(desc(intervenciones.interventionDate), desc(intervenciones.id))
      .limit(200);
    return await attachPhotoCounts(rows);
  } catch (error) {
    console.error('Failed to list recent interventions:', error);
    throw new Error('Error al consultar las intervenciones.', { cause: error });
  }
}

export async function createIntervention(data: {
  equipmentId: number;
  interventionDate: string;
  folioNumber: string;
  hourMeter: number;
  workType: string;
  initialDiagnosis?: string;
  faultDescription?: string;
  description: string;
  partsUsed?: string;
  testsPerformed?: string;
  finalResult: string;
  finalEquipmentStatus: string;
  observations?: string;
  authorizedBy?: string;
  photos?: InterventionPhotoInput[];
  createdBy?: string;
  syncEquipmentStatus?: boolean;
  updatePreventiveCycle?: boolean;
}) {
  try {
    const cleanPhotos = sanitizePhotosList(data.photos);

    return await db.transaction(async (tx) => {
      const [eqRow] = await tx
        .select()
        .from(equipos)
        .where(eq(equipos.id, data.equipmentId))
        .limit(1);

      if (!eqRow) {
        return null;
      }

      const [intRow] = await tx
        .insert(intervenciones)
        .values({
          equipmentId: data.equipmentId,
          interventionDate: data.interventionDate.trim(),
          folioNumber: data.folioNumber.trim(),
          hourMeter: Number(data.hourMeter) || 0,
          workType: data.workType,
          initialDiagnosis: data.initialDiagnosis?.trim() || '',
          faultDescription: data.faultDescription?.trim() || '',
          description: data.description.trim(),
          partsUsed: data.partsUsed?.trim() || '',
          testsPerformed: data.testsPerformed?.trim() || '',
          finalResult: data.finalResult.trim(),
          finalEquipmentStatus: data.finalEquipmentStatus,
          observations: data.observations?.trim() || '',
          authorizedBy: data.authorizedBy?.trim() || '',
          createdBy: data.createdBy || 'Administrador',
        })
        .returning();

      let insertedPhotos: Array<{ id: number; imageData: string; caption: string }> = [];
      if (cleanPhotos.length > 0) {
        const photoRecords = await tx
          .insert(fotosIntervencion)
          .values(
            cleanPhotos.map((p) => ({
              interventionId: intRow.id,
              equipmentId: data.equipmentId,
              imageData: p.imageData,
              caption: p.caption,
            }))
          )
          .returning();
        insertedPhotos = photoRecords.map((p) => ({
          id: p.id,
          imageData: p.imageData,
          caption: p.caption || '',
        }));
      }

      const nextHourMeter = Math.max(eqRow.currentHourMeter, Number(data.hourMeter) || 0);
      const nextStatus =
        data.syncEquipmentStatus !== false ? data.finalEquipmentStatus : eqRow.operationalStatus;

      await tx
        .update(equipos)
        .set({
          currentHourMeter: nextHourMeter,
          operationalStatus: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(equipos.id, data.equipmentId));

      if (data.workType === 'MANTENCION_PREVENTIVA' && data.updatePreventiveCycle !== false) {
        const [maintRow] = await tx
          .select()
          .from(mantenciones)
          .where(eq(mantenciones.equipmentId, data.equipmentId))
          .limit(1);

        if (maintRow) {
          const intervHours = Number(data.hourMeter) || 0;
          const nextMaintHours = intervHours + maintRow.intervalHours;
          await tx
            .update(mantenciones)
            .set({
              lastMaintenanceDate: data.interventionDate.trim(),
              lastMaintenanceHours: intervHours,
              nextMaintenanceHours: nextMaintHours,
              isManualNextHours: false,
              updatedAt: new Date(),
            })
            .where(eq(mantenciones.equipmentId, data.equipmentId));
        }
      }

      return { ...intRow, photos: insertedPhotos };
    });
  } catch (error) {
    console.error('Failed to create intervention:', error);
    throw new Error('No se pudo registrar la intervención.', { cause: error });
  }
}

export async function updateIntervention(
  id: number,
  data: {
    interventionDate: string;
    folioNumber: string;
    hourMeter: number;
    workType: string;
    initialDiagnosis?: string;
    faultDescription?: string;
    description: string;
    partsUsed?: string;
    testsPerformed?: string;
    finalResult: string;
    finalEquipmentStatus: string;
    observations?: string;
    authorizedBy?: string;
    photos?: InterventionPhotoInput[];
  }
) {
  try {
    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(intervenciones)
        .set({
          interventionDate: data.interventionDate.trim(),
          folioNumber: data.folioNumber.trim(),
          hourMeter: Number(data.hourMeter) || 0,
          workType: data.workType,
          initialDiagnosis: data.initialDiagnosis?.trim() || '',
          faultDescription: data.faultDescription?.trim() || '',
          description: data.description.trim(),
          partsUsed: data.partsUsed?.trim() || '',
          testsPerformed: data.testsPerformed?.trim() || '',
          finalResult: data.finalResult.trim(),
          finalEquipmentStatus: data.finalEquipmentStatus,
          observations: data.observations?.trim() || '',
          authorizedBy: data.authorizedBy?.trim() || '',
        })
        .where(eq(intervenciones.id, id))
        .returning();

      if (!updated) return null;

      if (Array.isArray(data.photos)) {
        // Photos already saved come back as links: swap them for the stored image data
        const linkedIds = data.photos
          .map((p) => interventionPhotoIdFromLink(p?.imageData))
          .filter((n): n is number => n !== null);
        const stored = linkedIds.length
          ? await tx
              .select({ id: fotosIntervencion.id, imageData: fotosIntervencion.imageData })
              .from(fotosIntervencion)
              .where(and(eq(fotosIntervencion.interventionId, id), inArray(fotosIntervencion.id, linkedIds)))
          : [];
        const storedById = new Map(stored.map((p) => [p.id, p.imageData]));
        const resolved = data.photos.map((p) => {
          const linkId = interventionPhotoIdFromLink(p?.imageData);
          return linkId !== null ? { ...p, imageData: storedById.get(linkId) || '' } : p;
        });
        const cleanPhotos = sanitizePhotosList(resolved);
        await tx.delete(fotosIntervencion).where(eq(fotosIntervencion.interventionId, id));
        if (cleanPhotos.length > 0) {
          await tx.insert(fotosIntervencion).values(
            cleanPhotos.map((p) => ({
              interventionId: id,
              equipmentId: updated.equipmentId,
              imageData: p.imageData,
              caption: p.caption,
            }))
          );
        }
      }

      const currentPhotos = await tx
        .select({
          id: fotosIntervencion.id,
          imageData: fotosIntervencion.imageData,
          caption: fotosIntervencion.caption,
        })
        .from(fotosIntervencion)
        .where(eq(fotosIntervencion.interventionId, id))
        .orderBy(fotosIntervencion.id);

      return {
        ...updated,
        photos: currentPhotos.map((p) => ({
          id: p.id,
          imageData: p.imageData.startsWith('data:') ? interventionPhotoPath(p.id) : p.imageData,
          caption: p.caption || '',
        })),
      };
    });
  } catch (error) {
    console.error('Failed to update intervention:', error);
    throw new Error('No se pudo actualizar la intervención.', { cause: error });
  }
}

export async function deleteIntervention(id: number) {
  try {
    return await db.transaction(async (tx) => {
      await tx.delete(fotosIntervencion).where(eq(fotosIntervencion.interventionId, id));
      const [deleted] = await tx
        .delete(intervenciones)
        .where(eq(intervenciones.id, id))
        .returning({
          id: intervenciones.id,
          equipmentId: intervenciones.equipmentId,
        });
      return deleted || null;
    });
  } catch (error) {
    console.error('Failed to delete intervention:', error);
    throw new Error('No se pudo eliminar el registro de intervención.', { cause: error });
  }
}

// ---------- Company Settings ----------

export async function getCompanySettings() {
  try {
    await ensureSeeded();
    const rows = await db.select().from(configuracionEmpresa).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to get company settings:', error);
    throw new Error('Error al obtener configuración de empresa.', { cause: error });
  }
}

export async function updateCompanySettings(data: {
  companyName: string;
  legalName: string;
  businessLine: string;
  representativeName: string;
  representativeTitle: string;
  phone: string;
  email: string;
  address?: string;
}) {
  try {
    const existing = await db.select().from(configuracionEmpresa).limit(1);
    if (existing.length === 0) {
      const [created] = await db
        .insert(configuracionEmpresa)
        .values({
          companyName: data.companyName.trim(),
          legalName: data.legalName.trim(),
          businessLine: data.businessLine.trim(),
          representativeName: data.representativeName.trim(),
          representativeTitle: data.representativeTitle.trim(),
          phone: data.phone.trim(),
          email: data.email.trim(),
          address: data.address?.trim() || '',
        })
        .returning();
      return created;
    }
    const [updated] = await db
      .update(configuracionEmpresa)
      .set({
        companyName: data.companyName.trim(),
        legalName: data.legalName.trim(),
        businessLine: data.businessLine.trim(),
        representativeName: data.representativeName.trim(),
        representativeTitle: data.representativeTitle.trim(),
        phone: data.phone.trim(),
        email: data.email.trim(),
        address: data.address?.trim() || '',
        updatedAt: new Date(),
      })
      .where(eq(configuracionEmpresa.id, existing[0].id))
      .returning();
    return updated;
  } catch (error) {
    console.error('Failed to update company settings:', error);
    throw new Error('No se pudo actualizar la configuración de empresa.', { cause: error });
  }
}

// ---------- Public Read-Only QR Sheet (Strictly Isolated to 1 Equipment) ----------

export async function getPublicEquipmentByQrToken(qrToken: string) {
  try {
    await ensureSeeded();
    const qrRows = await db
      .select()
      .from(codigosQr)
      .where(eq(codigosQr.qrToken, qrToken.trim()))
      .limit(1);

    if (qrRows.length === 0) {
      return null;
    }

    const qr = qrRows[0];
    const [eqRow] = await db
      .select()
      .from(equipos)
      .where(eq(equipos.id, qr.equipmentId))
      .limit(1);

    if (!eqRow) {
      return null;
    }

    const [clientRow] = await db
      .select({
        name: clientes.name,
      })
      .from(clientes)
      .where(eq(clientes.id, eqRow.clientId))
      .limit(1);

    const [maintRow] = await db
      .select()
      .from(mantenciones)
      .where(eq(mantenciones.equipmentId, eqRow.id))
      .limit(1);

    const rawHistoryRows = await db
      .select({
        id: intervenciones.id,
        interventionDate: intervenciones.interventionDate,
        folioNumber: intervenciones.folioNumber,
        hourMeter: intervenciones.hourMeter,
        workType: intervenciones.workType,
        initialDiagnosis: intervenciones.initialDiagnosis,
        faultDescription: intervenciones.faultDescription,
        description: intervenciones.description,
        partsUsed: intervenciones.partsUsed,
        testsPerformed: intervenciones.testsPerformed,
        finalResult: intervenciones.finalResult,
        finalEquipmentStatus: intervenciones.finalEquipmentStatus,
        observations: intervenciones.observations,
        authorizedBy: intervenciones.authorizedBy,
      })
      .from(intervenciones)
      .where(eq(intervenciones.equipmentId, eqRow.id))
      .orderBy(desc(intervenciones.interventionDate), desc(intervenciones.id));

    const historyRows = await attachPhotosToInterventions(rawHistoryRows);

    const settingsRows = await db.select().from(configuracionEmpresa).limit(1);
    const cats = await listCategories().catch(() => [] as EquipmentCategory[]);

    return {
      qrToken: qr.qrToken,
      equipment: {
        internalCode: eqRow.internalCode,
        name: eqRow.name,
        category: eqRow.category,
        brand: eqRow.brand,
        model: eqRow.model,
        serialNumber: eqRow.serialNumber,
        manufactureYear: eqRow.manufactureYear,
        photoUrl: publicEquipmentPhoto(eqRow.id, eqRow.photoUrl),
        currentHourMeter: eqRow.currentHourMeter,
        operationalStatus: eqRow.operationalStatus,
        clientName: clientRow?.name || 'Cliente asignado',
        hasHourMeter: categoryInfo(eqRow.category, cats).hasHourMeter,
      },
      maintenance: maintRow
        ? {
            lastMaintenanceDate: maintRow.lastMaintenanceDate,
            lastMaintenanceHours: maintRow.lastMaintenanceHours,
            intervalHours: maintRow.intervalHours,
            nextMaintenanceHours: maintRow.nextMaintenanceHours,
            warningThresholdHours: maintRow.warningThresholdHours,
          }
        : null,
      interventions: historyRows,
      company: settingsRows[0] || null,
    };
  } catch (error) {
    console.error('Failed to get public equipment by QR token:', error);
    throw new Error('Error al consultar la ficha digital del equipo.', { cause: error });
  }
}

/** Owning client of an equipment (null if the equipment does not exist). */
export async function getEquipmentClientId(equipmentId: number): Promise<number | null> {
  const rows = await db.select({ clientId: equipos.clientId }).from(equipos).where(eq(equipos.id, equipmentId)).limit(1);
  return rows[0]?.clientId ?? null;
}

/** Owning client of an intervention's equipment (null if not found). */
export async function getInterventionClientId(interventionId: number): Promise<number | null> {
  const rows = await db
    .select({ clientId: equipos.clientId })
    .from(intervenciones)
    .innerJoin(equipos, eq(intervenciones.equipmentId, equipos.id))
    .where(eq(intervenciones.id, interventionId))
    .limit(1);
  return rows[0]?.clientId ?? null;
}

/** Raw stored photo of an equipment (data URL or URL), for the /api/photo route. */
export async function getEquipmentPhotoData(id: number): Promise<string | null> {
  const [row] = await db.select({ photoUrl: equipos.photoUrl }).from(equipos).where(eq(equipos.id, id)).limit(1);
  return row?.photoUrl || null;
}

/** Raw stored image of an intervention photo, for the /api/photo route. */
export async function getInterventionPhotoData(id: number): Promise<string | null> {
  const [row] = await db
    .select({ imageData: fotosIntervencion.imageData })
    .from(fotosIntervencion)
    .where(eq(fotosIntervencion.id, id))
    .limit(1);
  return row?.imageData || null;
}
