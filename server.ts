import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  claimFirstLocalAdmin,
  createAdminUser,
  createCategory,
  createCategoryGroup,
  categoryGroupExists,
  deleteCategoryGroup,
  listCategoryGroups,
  renameCategoryGroup,
  updateCategory,
  createClient,
  createEquipmentWithPlanAndQr,
  createIntervention,
  deleteAdminUser,
  deleteCategory,
  deleteClient,
  deleteEquipment,
  deleteIntervention,
  ensureSeeded,
  getAllEquipmentFull,
  getAuthSetupStatus,
  getCompanySettings,
  getPublicEquipmentByQrToken,
  getEquipmentPhotoData,
  getInterventionPhotoData,
  getUserByEmail,
  getEquipmentClientId,
  getInterventionClientId,
  getUserById,
  getUserByUsername,
  listCategories,
  listClients,
  listInterventionsByEquipment,
  listRecentInterventions,
  listUsers,
  uniqueUsernameFromEmail,
  updateAdminUser,
  updateClient,
  updateCompanySettings,
  updateEquipmentAndPlan,
  updateEquipmentTelemetry,
  updateIntervention,
  updateMaintenancePlan,
} from './src/db/repository.ts';
import { hashPassword, passwordVersion, signSessionToken, verifyPassword } from './src/lib/session.ts';
import { decodeDataUrl, md5, verifyEquipmentPhoto, verifyInterventionPhoto } from './src/lib/photoLinks.ts';
import {
  AuthRequest,
  canSeeClient,
  clientScope,
  requireAdminAuth,
  requireAdminRole,
  renewSessionToken,
  scopedClientIds,
  STAFF_ROLES,
} from './src/middleware/auth.ts';

const OUT_OF_SCOPE = 'No tiene acceso a este cliente.';
/** 403 unless the equipment's client is within the user's client scope. */
async function denyEquipmentOutOfScope(req: AuthRequest, res: express.Response, equipmentId: number) {
  if (clientScope(req) === null) return false;
  if (canSeeClient(req, await getEquipmentClientId(equipmentId))) return false;
  res.status(403).json({ error: OUT_OF_SCOPE });
  return true;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '15mb' }));

// ---------- Photos (signed, cacheable links; see src/lib/photoLinks.ts) ----------
const PHOTO_CACHE = 'public, max-age=31536000, s-maxage=31536000, immutable';

function sendPhoto(res: express.Response, stored: string | null, cache: string) {
  if (!stored) return res.status(404).end();
  if (!stored.startsWith('data:')) return res.redirect(302, stored);
  const decoded = decodeDataUrl(stored);
  if (!decoded) return res.status(404).end();
  res.setHeader('Content-Type', decoded.type);
  res.setHeader('Cache-Control', cache);
  return res.end(decoded.body);
}

app.get('/api/photo/e/:id/:version/:sig', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0 || !verifyEquipmentPhoto(id, req.params.version, req.params.sig)) {
      return res.status(404).end();
    }
    const stored = await getEquipmentPhotoData(id);
    // An old link (photo replaced since) still works but is not cached for long
    const current = stored?.startsWith('data:') ? md5(stored) === req.params.version : true;
    return sendPhoto(res, stored, current ? PHOTO_CACHE : 'public, max-age=60');
  } catch {
    return res.status(500).end();
  }
});

app.get('/api/photo/i/:id/:sig', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0 || !verifyInterventionPhoto(id, req.params.sig)) {
      return res.status(404).end();
    }
    // Intervention photos never change: editing replaces them with new rows (new ids)
    return sendPhoto(res, await getInterventionPhotoData(id), PHOTO_CACHE);
  } catch {
    return res.status(500).end();
  }
});

// ---------- Public Read-Only QR Endpoint (Zero navigation leakage) ----------
app.get('/api/public/qr/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!token || token.length > 80) {
      return res.status(400).json({ error: 'Código QR inválido.' });
    }
    const sheet = await getPublicEquipmentByQrToken(token);
    if (!sheet) {
      return res.status(404).json({ error: 'Ficha de equipo no encontrada para este código QR.' });
    }
    return res.json(sheet);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al cargar ficha pública.' });
  }
});

// ---------- Authentication Endpoints ----------
app.get('/api/auth/status', async (_req, res) => {
  try {
    await ensureSeeded();
    const status = await getAuthSetupStatus();
    return res.json(status);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al consultar autenticación.' });
  }
});

app.post('/api/auth/claim-admin', async (req, res) => {
  try {
    const { username, email, fullName, password } = req.body || {};
    if (
      typeof username !== 'string' ||
      typeof email !== 'string' ||
      typeof fullName !== 'string' ||
      typeof password !== 'string' ||
      username.trim().length < 3 ||
      password.length < 6
    ) {
      return res.status(400).json({
        error: 'Ingrese usuario (mín. 3 caracteres), correo, nombre completo y contraseña (mín. 6 caracteres).',
      });
    }

    const status = await getAuthSetupStatus();
    if (!status.needsFirstRunSetup) {
      return res.status(409).json({
        error: 'El acceso de administrador inicial ya fue configurado.',
      });
    }

    const passwordHash = hashPassword(password);
    const created = await claimFirstLocalAdmin({
      username,
      email,
      fullName,
      passwordHash,
    });

    if (!created) {
      return res.status(409).json({
        error: 'El acceso de administrador inicial ya fue configurado.',
      });
    }

    const token = signSessionToken({
      userId: created.id,
      username: created.username,
      email: created.email,
      fullName: created.fullName,
      role: created.role,
      pv: passwordVersion(created.passwordHash),
    });

    return res.status(201).json({
      token,
      user: {
        id: created.id,
        username: created.username,
        email: created.email,
        fullName: created.fullName,
        role: created.role,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al registrar administrador.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return res.status(400).json({ error: 'Ingrese correo y contraseña.' });
    }

    // Master account (code stored in the server): its e-mail, or legacy "admin"
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const masterEmail = (process.env.ADMIN_EMAIL || 'admin@seimco.local').trim().toLowerCase();
    const loginId = username.trim().toLowerCase();
    if (envPasscode && (loginId === 'admin' || loginId === masterEmail)) {
      const a = Buffer.from(password);
      const b = Buffer.from(envPasscode);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        const token = signSessionToken({
          userId: 0,
          username: 'admin',
          email: process.env.ADMIN_EMAIL || 'admin@seimco.local',
          fullName: 'Administrador Maestro',
          role: 'admin',
          pv: passwordVersion(envPasscode),
        });
        return res.json({
          token,
          user: {
            id: 0,
            username: 'admin',
            email: process.env.ADMIN_EMAIL || 'admin@seimco.local',
            fullName: 'Administrador Maestro',
            role: 'admin',
          },
        });
      }
    }

    // Personal accounts sign in with their e-mail
    const user = loginId.includes('@') ? await getUserByEmail(loginId) : null;
    if (!user || !user.passwordHash || !user.isActive || !STAFF_ROLES.includes(user.role)) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }

    const valid = verifyPassword(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Credenciales inválidas.' });
    }

    const token = signSessionToken({
      userId: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      pv: passwordVersion(user.passwordHash),
    });

    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        title: user.title,
        phone: user.phone,
        allowedClientIds: scopedClientIds(user.role, user.allowedClientIds),
      },
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al iniciar sesión.' });
  }
});

// Also renews the session (30 days from now), so a user who opens the app regularly stays signed in
app.get('/api/auth/me', requireAdminAuth, (req: AuthRequest, res) => {
  return res.json({ user: req.adminUser, token: renewSessionToken(req) });
});

// ---------- Protected Admin Dashboard & Master Data ----------
app.get('/api/admin/dashboard', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const [equipmentList, clientsList, recentInterventions, companySettings, categories, categoryGroups] = await Promise.all([
      getAllEquipmentFull(),
      listClients(),
      listRecentInterventions(),
      getCompanySettings(),
      listCategories(),
      listCategoryGroups(),
    ]);
    const scope = clientScope(req);
    const visibleEquipment = scope ? equipmentList.filter((e) => scope.has(e.clientId)) : equipmentList;
    const visibleIds = new Set(visibleEquipment.map((e) => e.id));
    return res.json({
      equipment: visibleEquipment,
      clients: scope ? clientsList.filter((c) => scope.has(c.id)) : clientsList,
      interventions: scope ? recentInterventions.filter((i) => visibleIds.has(i.equipmentId)) : recentInterventions,
      company: companySettings,
      categories,
      categoryGroups,
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al cargar panel administrativo.' });
  }
});

// Light refresh for notifications: recent interventions only (no equipment, no photos)
app.get('/api/admin/interventions/recent', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const [recent, equipmentClientIds] = await Promise.all([listRecentInterventions(), clientScope(req) ? getAllEquipmentFull() : Promise.resolve(null)]);
    const scope = clientScope(req);
    if (!scope || !equipmentClientIds) return res.json(recent);
    const visible = new Set(equipmentClientIds.filter((e) => scope.has(e.clientId)).map((e) => e.id));
    return res.json(recent.filter((i) => visible.has(i.equipmentId)));
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al cargar intervenciones recientes.' });
  }
});

// Clients CRUD
app.get('/api/admin/clients', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await listClients();
    const scope = clientScope(req);
    return res.json(scope ? rows.filter((c) => scope.has(c.id)) : rows);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al listar clientes.' });
  }
});

app.post('/api/admin/clients', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    if (clientScope(req) !== null) {
      return res.status(403).json({ error: 'Su perfil solo puede trabajar con los clientes asignados.' });
    }
    const { name, taxId, contactName, contactEmail, contactPhone, address, notes } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'El nombre de la empresa cliente es obligatorio.' });
    }
    const created = await createClient({ name, taxId, contactName, contactEmail, contactPhone, address, notes });
    return res.status(201).json(created);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al crear cliente.' });
  }
});

app.put('/api/admin/clients/:id', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de cliente inválido.' });
    }
    if (!canSeeClient(req, id)) {
      return res.status(403).json({ error: OUT_OF_SCOPE });
    }
    const { name, taxId, contactName, contactEmail, contactPhone, address, notes } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'El nombre de la empresa cliente es obligatorio.' });
    }
    const updated = await updateClient(id, { name, taxId, contactName, contactEmail, contactPhone, address, notes });
    if (!updated) {
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al actualizar cliente.' });
  }
});

app.delete('/api/admin/clients/:id', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de cliente inválido.' });
    }
    if (!canSeeClient(req, id) || clientScope(req) !== null) {
      return res.status(403).json({ error: OUT_OF_SCOPE });
    }
    const result = await deleteClient(id);
    if (!result.deleted) {
      if (result.reason === 'HAS_EQUIPMENT') {
        return res.status(409).json({
          error: 'No es posible eliminar este cliente porque tiene equipos asignados.',
        });
      }
      return res.status(404).json({ error: 'Cliente no encontrado.' });
    }
    return res.json({ ok: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al eliminar cliente.' });
  }
});

// Equipment CRUD
app.get('/api/admin/equipment', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await getAllEquipmentFull();
    const scope = clientScope(req);
    return res.json(scope ? rows.filter((e) => scope.has(e.clientId)) : rows);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al listar equipos.' });
  }
});

app.post('/api/admin/equipment', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    if (!canSeeClient(req, Number(body.clientId))) {
      return res.status(403).json({ error: OUT_OF_SCOPE });
    }
    if (
      !body.clientId ||
      typeof body.internalCode !== 'string' ||
      !body.internalCode.trim() ||
      typeof body.name !== 'string' ||
      !body.name.trim() ||
      typeof body.brand !== 'string' ||
      !body.brand.trim() ||
      typeof body.model !== 'string' ||
      !body.model.trim()
    ) {
      return res.status(400).json({
        error: 'Complete los campos obligatorios: cliente, código interno, nombre, marca y modelo.',
      });
    }
    const created = await createEquipmentWithPlanAndQr({
      clientId: Number(body.clientId),
      internalCode: body.internalCode,
      name: body.name,
      category: body.category || 'Maquinaria Pesada',
      brand: body.brand,
      model: body.model,
      serialNumber: body.serialNumber || 'S/N',
      manufactureYear: body.manufactureYear ? Number(body.manufactureYear) : null,
      photoUrl: body.photoUrl || '',
      currentHourMeter: Number(body.currentHourMeter) || 0,
      operationalStatus: body.operationalStatus || 'OPERATIVO',
      lastMaintenanceDate: body.lastMaintenanceDate || '',
      lastMaintenanceHours:
        body.lastMaintenanceHours !== undefined ? Number(body.lastMaintenanceHours) : undefined,
      intervalHours: body.intervalHours ? Number(body.intervalHours) : 250,
      nextMaintenanceHours:
        body.nextMaintenanceHours !== undefined ? Number(body.nextMaintenanceHours) : undefined,
      isManualNextHours: Boolean(body.isManualNextHours),
      estimatedNextDate: body.estimatedNextDate || '',
      warningThresholdHours: body.warningThresholdHours ? Number(body.warningThresholdHours) : 30,
    });
    return res.status(201).json(created);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al crear equipo.' });
  }
});

app.put('/api/admin/equipment/:id', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de equipo inválido.' });
    }
    const body = req.body || {};
    if (await denyEquipmentOutOfScope(req, res, id)) return;
    if (!canSeeClient(req, Number(body.clientId))) {
      return res.status(403).json({ error: OUT_OF_SCOPE });
    }
    if (
      !body.clientId ||
      typeof body.internalCode !== 'string' ||
      !body.internalCode.trim() ||
      typeof body.name !== 'string' ||
      !body.name.trim()
    ) {
      return res.status(400).json({ error: 'Complete cliente, código interno y nombre del equipo.' });
    }
    const updated = await updateEquipmentAndPlan(id, {
      clientId: Number(body.clientId),
      internalCode: body.internalCode,
      name: body.name,
      category: body.category || 'Maquinaria Pesada',
      brand: body.brand || '',
      model: body.model || '',
      serialNumber: body.serialNumber || 'S/N',
      manufactureYear: body.manufactureYear ? Number(body.manufactureYear) : null,
      photoUrl: body.photoUrl || '',
      currentHourMeter: Number(body.currentHourMeter) || 0,
      operationalStatus: body.operationalStatus || 'OPERATIVO',
      lastMaintenanceDate: body.lastMaintenanceDate || '',
      lastMaintenanceHours:
        body.lastMaintenanceHours !== undefined ? Number(body.lastMaintenanceHours) : 0,
      intervalHours: body.intervalHours ? Number(body.intervalHours) : 250,
      nextMaintenanceHours:
        body.nextMaintenanceHours !== undefined ? Number(body.nextMaintenanceHours) : undefined,
      isManualNextHours: Boolean(body.isManualNextHours),
      estimatedNextDate: body.estimatedNextDate || '',
      warningThresholdHours: body.warningThresholdHours ? Number(body.warningThresholdHours) : 30,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Equipo no encontrado.' });
    }
    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al actualizar equipo.' });
  }
});

app.patch('/api/admin/equipment/:id/telemetry', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de equipo inválido.' });
    }
    if (await denyEquipmentOutOfScope(req, res, id)) return;
    const updated = await updateEquipmentTelemetry(id, {
      currentHourMeter:
        req.body?.currentHourMeter !== undefined ? Number(req.body.currentHourMeter) : undefined,
      operationalStatus: req.body?.operationalStatus,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Equipo no encontrado.' });
    }
    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al actualizar horómetro.' });
  }
});

app.delete('/api/admin/equipment/:id', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de equipo inválido.' });
    }
    if (await denyEquipmentOutOfScope(req, res, id)) return;
    const deleted = await deleteEquipment(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Equipo no encontrado.' });
    }
    return res.json({ ok: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al eliminar equipo.' });
  }
});

// Maintenance plan update
app.put('/api/admin/maintenance/:equipmentId', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const equipmentId = Number(req.params.equipmentId);
    if (!Number.isInteger(equipmentId) || equipmentId <= 0) {
      return res.status(400).json({ error: 'ID de equipo inválido.' });
    }
    if (await denyEquipmentOutOfScope(req, res, equipmentId)) return;
    const body = req.body || {};
    const updated = await updateMaintenancePlan(equipmentId, {
      lastMaintenanceDate: body.lastMaintenanceDate || '',
      lastMaintenanceHours: Number(body.lastMaintenanceHours) || 0,
      intervalHours: Number(body.intervalHours) || 250,
      nextMaintenanceHours:
        body.nextMaintenanceHours !== undefined ? Number(body.nextMaintenanceHours) : undefined,
      isManualNextHours: Boolean(body.isManualNextHours),
      estimatedNextDate: body.estimatedNextDate || '',
      warningThresholdHours: Number(body.warningThresholdHours) || 30,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Plan de mantenimiento no encontrado.' });
    }
    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al actualizar mantenimiento.' });
  }
});

// Interventions
app.get('/api/admin/equipment/:id/interventions', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de equipo inválido.' });
    }
    if (await denyEquipmentOutOfScope(req, res, id)) return;
    const rows = await listInterventionsByEquipment(id);
    return res.json(rows);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al obtener historial.' });
  }
});

app.post('/api/admin/interventions', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    if (
      !body.equipmentId ||
      typeof body.interventionDate !== 'string' ||
      typeof body.folioNumber !== 'string' ||
      typeof body.description !== 'string' ||
      typeof body.finalResult !== 'string' ||
      !body.description.trim()
    ) {
      return res.status(400).json({
        error: 'Complete equipo, fecha, número de folio, descripción y resultado final.',
      });
    }
    if (await denyEquipmentOutOfScope(req, res, Number(body.equipmentId))) return;
    const created = await createIntervention({
      equipmentId: Number(body.equipmentId),
      interventionDate: body.interventionDate,
      folioNumber: body.folioNumber,
      hourMeter: Number(body.hourMeter) || 0,
      workType: body.workType || 'MANTENCION_PREVENTIVA',
      initialDiagnosis: body.initialDiagnosis || '',
      faultDescription: body.faultDescription || '',
      description: body.description,
      partsUsed: body.partsUsed || '',
      testsPerformed: body.testsPerformed || '',
      finalResult: body.finalResult,
      finalEquipmentStatus: body.finalEquipmentStatus || 'OPERATIVO',
      observations: body.observations || '',
      authorizedBy: typeof body.authorizedBy === 'string' ? body.authorizedBy : '',
      photos: Array.isArray(body.photos) ? body.photos : [],
      createdBy: req.adminUser?.fullName || 'Administrador',
      syncEquipmentStatus: body.syncEquipmentStatus !== false,
      updatePreventiveCycle: body.updatePreventiveCycle !== false,
    });
    if (!created) {
      return res.status(404).json({ error: 'Equipo asociado no encontrado.' });
    }
    return res.status(201).json(created);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al registrar intervención.' });
  }
});

app.put('/api/admin/interventions/:id', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de intervención inválido.' });
    }
    if (clientScope(req) !== null && !canSeeClient(req, await getInterventionClientId(id))) {
      return res.status(403).json({ error: OUT_OF_SCOPE });
    }
    const body = req.body || {};
    const updated = await updateIntervention(id, {
      interventionDate: body.interventionDate,
      folioNumber: body.folioNumber,
      hourMeter: Number(body.hourMeter) || 0,
      workType: body.workType,
      initialDiagnosis: body.initialDiagnosis || '',
      faultDescription: body.faultDescription || '',
      description: body.description,
      partsUsed: body.partsUsed || '',
      testsPerformed: body.testsPerformed || '',
      finalResult: body.finalResult,
      finalEquipmentStatus: body.finalEquipmentStatus,
      observations: body.observations || '',
      authorizedBy: typeof body.authorizedBy === 'string' ? body.authorizedBy : '',
      photos: Array.isArray(body.photos) ? body.photos : undefined,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Intervención no encontrada.' });
    }
    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al editar intervención.' });
  }
});

app.delete('/api/admin/interventions/:id', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID de intervención inválido.' });
    }
    if (clientScope(req) !== null && !canSeeClient(req, await getInterventionClientId(id))) {
      return res.status(403).json({ error: OUT_OF_SCOPE });
    }
    const deleted = await deleteIntervention(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Registro de intervención no encontrado.' });
    }
    return res.json({ ok: true, id: deleted.id, equipmentId: deleted.equipmentId });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al eliminar intervención.' });
  }
});

// Company Settings
app.get('/api/admin/settings', requireAdminAuth, async (_req, res) => {
  try {
    const settings = await getCompanySettings();
    return res.json(settings);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al cargar configuración.' });
  }
});

app.put('/api/admin/settings', requireAdminAuth, requireAdminRole, async (req, res) => {
  try {
    const body = req.body || {};
    if (typeof body.companyName !== 'string' || !body.companyName.trim()) {
      return res.status(400).json({ error: 'El nombre de la empresa es obligatorio.' });
    }
    // Only the company identity is edited here; the technical contact data
    // now lives in each user's profile, so keep the stored values.
    const current = await getCompanySettings();
    const updated = await updateCompanySettings({
      companyName: body.companyName,
      legalName: body.legalName || body.companyName,
      businessLine: body.businessLine || '',
      representativeName: current?.representativeName || '',
      representativeTitle: current?.representativeTitle || '',
      phone: current?.phone || '',
      email: current?.email || '',
      address: current?.address || '',
    });
    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al guardar configuración.' });
  }
});

// ---------- Category groups (read: everyone; add/rename/delete: Admin and Manager) ----------
const validGroupName = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim().length <= 60 ? v.trim() : '');

app.get('/api/admin/category-groups', requireAdminAuth, async (_req, res) => {
  try {
    return res.json(await listCategoryGroups());
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al cargar grupos.' });
  }
});

app.post('/api/admin/category-groups', requireAdminAuth, requireAdminRole, async (req, res) => {
  try {
    const name = validGroupName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Escriba un nombre de grupo (máx. 60 caracteres).' });
    return res.status(201).json(await createCategoryGroup(name));
  } catch (error: any) {
    return res.status(error.status || 500).json({ error: error.message || 'Error al crear el grupo.' });
  }
});

app.patch('/api/admin/category-groups/:key', requireAdminAuth, requireAdminRole, async (req, res) => {
  try {
    const name = validGroupName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Escriba un nombre de grupo (máx. 60 caracteres).' });
    const updated = await renameCategoryGroup(req.params.key, name);
    if (!updated) return res.status(404).json({ error: 'Grupo no encontrado.' });
    return res.json(updated);
  } catch (error: any) {
    return res.status(error.status || 500).json({ error: error.message || 'Error al renombrar el grupo.' });
  }
});

app.delete('/api/admin/category-groups/:key', requireAdminAuth, requireAdminRole, async (req, res) => {
  try {
    const result = await deleteCategoryGroup(req.params.key);
    if (result.inUse > 0) {
      return res.status(409).json({
        error: `No se puede eliminar: ${result.inUse} categoría(s) pertenecen a este grupo. Cámbielas de grupo primero.`,
      });
    }
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al eliminar el grupo.' });
  }
});

// ---------- Equipment categories (read: everyone; add/delete: Admin and Manager) ----------
app.get('/api/admin/categories', requireAdminAuth, async (_req, res) => {
  try {
    return res.json(await listCategories());
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al cargar categorías.' });
  }
});

app.post('/api/admin/categories', requireAdminAuth, requireAdminRole, async (req, res) => {
  try {
    const body = req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 60) {
      return res.status(400).json({ error: 'Escriba un nombre de categoría (máx. 60 caracteres).' });
    }
    if (typeof body.group !== 'string' || !(await categoryGroupExists(body.group))) {
      return res.status(400).json({ error: 'Elija el grupo de la categoría.' });
    }
    const created = await createCategory({
      name,
      group: body.group,
      hasHourMeter: body.hasHourMeter !== false,
    });
    return res.status(201).json(created);
  } catch (error: any) {
    return res.status(error.status || 500).json({ error: error.message || 'Error al crear la categoría.' });
  }
});

app.patch('/api/admin/categories/:id', requireAdminAuth, requireAdminRole, async (req, res) => {
  try {
    const body = req.body || {};
    if (body.group !== undefined && (typeof body.group !== 'string' || !(await categoryGroupExists(body.group)))) {
      return res.status(400).json({ error: 'Grupo no válido.' });
    }
    const updated = await updateCategory(Number(req.params.id), {
      group: body.group as string | undefined,
      hasHourMeter: typeof body.hasHourMeter === 'boolean' ? body.hasHourMeter : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'Categoría no encontrada.' });
    return res.json(updated);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al modificar la categoría.' });
  }
});

app.delete('/api/admin/categories/:id', requireAdminAuth, requireAdminRole, async (req, res) => {
  try {
    const result = await deleteCategory(Number(req.params.id));
    if (result.inUse > 0) {
      return res.status(409).json({
        error: `No se puede eliminar: ${result.inUse} equipo(s) usan esta categoría. Cámbieles la categoría primero.`,
      });
    }
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al eliminar la categoría.' });
  }
});

// Admin Users management
app.get('/api/admin/users', requireAdminAuth, requireAdminRole, async (_req, res) => {
  try {
    const rows = await listUsers();
    return res.json(rows);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al listar administradores.' });
  }
});

const ROLES = ['admin', 'manager', 'team', 'client'] as const;
type Role = (typeof ROLES)[number];
const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLES as readonly string[]).includes(r);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** null = all clients; otherwise a list of client ids */
const isClientIdList = (v: unknown): v is number[] | null =>
  v === null || (Array.isArray(v) && v.length <= 1000 && v.every((n) => Number.isInteger(n) && n > 0));

app.post('/api/admin/users', requireAdminAuth, requireAdminRole, async (req: AuthRequest, res) => {
  try {
    const { email, fullName, password, role, allowedClientIds } = req.body || {};
    if (allowedClientIds !== undefined && !isClientIdList(allowedClientIds)) {
      return res.status(400).json({ error: 'Lista de clientes inválida.' });
    }
    if (typeof fullName !== 'string' || !fullName.trim() || typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      return res.status(400).json({ error: 'Ingrese nombre completo y un correo válido.' });
    }
    if (typeof password !== 'string' || password.length < 4) {
      return res.status(400).json({ error: 'La clave temporal debe tener al menos 4 caracteres.' });
    }
    const newRole: Role = isRole(role) ? role : 'team';
    if (newRole === 'client' && !(Array.isArray(allowedClientIds) && allowedClientIds.length === 1)) {
      return res.status(400).json({ error: 'Elija la empresa que verá el usuario Cliente.' });
    }
    if (newRole === 'admin' && req.adminUser?.role !== 'admin') {
      return res.status(403).json({ error: 'Solo un Admin puede crear otro Admin.' });
    }
    if (await getUserByEmail(email)) {
      return res.status(400).json({ error: 'Ya existe un usuario con ese correo.' });
    }
    const created = await createAdminUser({
      username: await uniqueUsernameFromEmail(email),
      email,
      fullName,
      passwordHash: hashPassword(password),
      role: newRole,
      allowedClientIds: newRole === 'team' || newRole === 'client' ? scopedClientIds(newRole, allowedClientIds) : null,
    });
    return res.status(201).json(created);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al crear usuario.' });
  }
});

// Activate / deactivate another administrator, or reset their password
app.patch('/api/admin/users/:id', requireAdminAuth, requireAdminRole, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Administrador inválido.' });
    }
    const { isActive, password, role, fullName, email, title, phone, allowedClientIds } = req.body || {};
    if (allowedClientIds !== undefined && !isClientIdList(allowedClientIds)) {
      return res.status(400).json({ error: 'Lista de clientes inválida.' });
    }
    if (fullName !== undefined && (typeof fullName !== 'string' || !fullName.trim())) {
      return res.status(400).json({ error: 'El nombre completo es obligatorio.' });
    }
    if (email !== undefined && (typeof email !== 'string' || !EMAIL_RE.test(email.trim()))) {
      return res.status(400).json({ error: 'Ingrese un correo válido.' });
    }
    if (role !== undefined && !isRole(role)) {
      return res.status(400).json({ error: 'Perfil inválido.' });
    }
    const target = await getUserById(id);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const finalRole = isRole(role) ? role : target.role;
    if (finalRole === 'client') {
      const finalIds = allowedClientIds !== undefined ? allowedClientIds : target.allowedClientIds;
      if (!(Array.isArray(finalIds) && finalIds.length === 1)) {
        return res.status(400).json({ error: 'Elija la empresa que verá el usuario Cliente.' });
      }
    }
    if (req.adminUser?.role !== 'admin' && (target.role === 'admin' || role === 'admin')) {
      return res.status(403).json({ error: 'Solo un Admin puede modificar perfiles Admin.' });
    }
    if (role !== undefined && req.adminUser?.id === id) {
      return res.status(400).json({ error: 'No puede cambiar su propio rol.' });
    }
    if (typeof isActive === 'boolean' && !isActive && req.adminUser?.id === id) {
      return res.status(400).json({ error: 'No puede desactivar su propia cuenta.' });
    }
    if (password !== undefined && (typeof password !== 'string' || password.length < 4)) {
      return res.status(400).json({ error: 'La clave temporal debe tener al menos 4 caracteres.' });
    }
    if (typeof email === 'string') {
      const other = await getUserByEmail(email);
      if (other && other.id !== id) {
        return res.status(400).json({ error: 'Ese correo ya está en uso por otro usuario.' });
      }
    }
    const updated = await updateAdminUser(id, {
      fullName: typeof fullName === 'string' ? fullName : undefined,
      email: typeof email === 'string' ? email : undefined,
      title: typeof title === 'string' ? title : undefined,
      phone: typeof phone === 'string' ? phone : undefined,
      isActive: typeof isActive === 'boolean' ? isActive : undefined,
      passwordHash: typeof password === 'string' ? hashPassword(password) : undefined,
      // A password set by an administrator is temporary: ask for a new one at next login
      mustChangePassword: typeof password === 'string' ? true : undefined,
      role: isRole(role) ? role : undefined,
      // Client restriction applies to Team and Cliente; any other profile sees every client
      allowedClientIds:
        allowedClientIds !== undefined || (isRole(role) && role !== 'team' && role !== 'client')
          ? finalRole === 'team' || finalRole === 'client'
            ? (allowedClientIds ?? null)
            : null
          : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'Administrador no encontrado.' });
    return res.json({ ok: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al actualizar administrador.' });
  }
});

app.delete('/api/admin/users/:id', requireAdminAuth, requireAdminRole, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Administrador inválido.' });
    }
    if (req.adminUser?.id === id) {
      return res.status(400).json({ error: 'No puede eliminar su propia cuenta.' });
    }
    const target = await getUserById(id);
    if (target && target.role === 'admin' && req.adminUser?.role !== 'admin') {
      return res.status(403).json({ error: 'Solo un Admin puede eliminar a otro Admin.' });
    }
    const ok = await deleteAdminUser(id);
    if (!ok) return res.status(404).json({ error: 'Administrador no encontrado.' });
    return res.json({ ok: true });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al eliminar administrador.' });
  }
});

// Edit own profile (technical-responsible data shown in reports)
app.put('/api/auth/profile', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.adminUser;
    if (!me || me.id === 0) {
      return res.status(400).json({ error: 'La cuenta maestra no tiene perfil editable.' });
    }
    const { fullName, email, title, phone } = req.body || {};
    if (typeof fullName !== 'string' || !fullName.trim()) {
      return res.status(400).json({ error: 'El nombre completo es obligatorio.' });
    }
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      return res.status(400).json({ error: 'Ingrese un correo válido.' });
    }
    const other = await getUserByEmail(email);
    if (other && other.id !== me.id) {
      return res.status(400).json({ error: 'Ese correo ya está en uso por otro usuario.' });
    }
    const updated = await updateAdminUser(me.id, {
      fullName,
      email,
      title: typeof title === 'string' ? title : '',
      phone: typeof phone === 'string' ? phone : '',
    });
    if (!updated) return res.status(404).json({ error: 'Usuario no encontrado.' });
    return res.json({
      user: {
        id: updated.id,
        username: updated.username,
        email: updated.email,
        fullName: updated.fullName,
        role: updated.role,
        title: updated.title,
        phone: updated.phone,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al guardar el perfil.' });
  }
});

// Change own password (personal accounts; the master account uses ADMIN_PASSCODE)
app.post('/api/auth/change-password', requireAdminAuth, async (req: AuthRequest, res) => {
  try {
    const me = req.adminUser;
    if (!me || me.id === 0) {
      return res.status(400).json({
        error: 'La cuenta maestra usa el código configurado en el servidor y no se cambia desde aquí.',
      });
    }
    const { currentPassword, newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    }
    const user = await getUserById(me.id);
    if (!user || !user.passwordHash) {
      return res.status(400).json({ error: 'Usuario no encontrado.' });
    }
    // Forced change right after logging in with the temporary password: the
    // session already proves it, so the current password is not asked again.
    if (!user.mustChangePassword) {
      if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, user.passwordHash)) {
        return res.status(400).json({ error: 'La contraseña actual no es correcta.' });
      }
    }
    if (verifyPassword(newPassword, user.passwordHash)) {
      return res.status(400).json({ error: 'La nueva contraseña debe ser distinta de la actual.' });
    }
    const passwordHash = hashPassword(newPassword);
    await updateAdminUser(me.id, { passwordHash, mustChangePassword: false });
    // Other devices are signed out; this one gets a session for the new password
    req.sessionPv = passwordVersion(passwordHash);
    return res.json({ ok: true, token: renewSessionToken(req) });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Error al cambiar la contraseña.' });
  }
});

// ---------- Vite Dev Middleware / Production Static Serving ----------
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    // Hashed build files never change: cache them for a year. index.html stays fresh.
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), { immutable: true, maxAge: '365d', fallthrough: false })
    );
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

// On Vercel the app is served as a serverless function (see api-entry.ts);
// static files are served by Vercel's CDN, so we don't start a listener here.
if (!process.env.VERCEL) {
  startServer();
}

export default app;
