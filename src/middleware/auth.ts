import { Request, Response, NextFunction } from 'express';
import { passwordVersion, signSessionToken, verifySessionToken } from '../lib/session.ts';
import { getUserById } from '../db/repository.ts';

export interface AuthUser {
  id: number;
  uid: string;
  username: string;
  email: string;
  fullName: string;
  role: string;
  mustChangePassword?: boolean;
  title?: string;
  phone?: string;
  /** Team users restricted to some clients; null/undefined = all clients */
  allowedClientIds?: number[] | null;
}

export const STAFF_ROLES = ['admin', 'manager', 'team', 'client'];
/** Roles whose access can be limited to some clients (Cliente is always limited to its own company). */
export const SCOPED_ROLES = ['team', 'client'];
/** Cliente only reads data; these are the only write routes it may call. */
const CLIENT_WRITE_ALLOWED = new Set(['/api/auth/profile', '/api/auth/change-password']);
/** Roles that can manage users and the company identity data */
export const USER_MANAGER_ROLES = ['admin', 'manager'];

// Routes a user who must change the temporary password can still call
const MUST_CHANGE_ALLOWED = new Set(['/api/auth/me', '/api/auth/change-password']);

export interface AuthRequest extends Request {
  adminUser?: AuthUser;
  /** Password fingerprint of the signed-in user, used to issue renewed sessions. */
  sessionPv?: string;
}

/** New session token (full lifetime) for the signed-in user. */
export function renewSessionToken(req: AuthRequest): string | null {
  const u = req.adminUser;
  if (!u) return null;
  return signSessionToken({
    userId: u.id,
    username: u.username,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    pv: req.sessionPv,
  });
}

export const requireAdminAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Acceso restringido. Debe iniciar sesión como administrador.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Token de sesión inválido.' });
  }

  // Server-signed admin session token
  {
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Sesión expirada o inválida. Vuelva a iniciar sesión.' });
    }
    try {
      if (payload.userId === 0) {
        // Environment passcode fallback admin: changing ADMIN_PASSCODE ends its sessions
        const masterPv = passwordVersion(process.env.ADMIN_PASSCODE?.trim());
        if (payload.pv && payload.pv !== masterPv) {
          return res.status(401).json({ error: 'La contraseña cambió. Vuelva a iniciar sesión.' });
        }
        req.sessionPv = masterPv;
        req.adminUser = {
          id: 0,
          uid: 'env-admin',
          username: payload.username,
          email: payload.email,
          fullName: payload.fullName,
          role: 'admin',
        };
        return next();
      }
      const dbUser = await getUserById(payload.userId);
      if (!dbUser || !dbUser.isActive || !STAFF_ROLES.includes(dbUser.role)) {
        return res.status(403).json({ error: 'Usuario inactivo o sin permisos.' });
      }
      // Sessions signed before a password change are no longer valid (older tokens without pv: until they expire)
      const pv = passwordVersion(dbUser.passwordHash);
      if (payload.pv && payload.pv !== pv) {
        return res.status(401).json({ error: 'La contraseña cambió. Vuelva a iniciar sesión.' });
      }
      req.sessionPv = pv;
      req.adminUser = {
        id: dbUser.id,
        uid: dbUser.uid,
        username: dbUser.username,
        email: dbUser.email,
        fullName: dbUser.fullName,
        role: dbUser.role,
        mustChangePassword: dbUser.mustChangePassword,
        title: dbUser.title,
        phone: dbUser.phone,
        allowedClientIds: scopedClientIds(dbUser.role, dbUser.allowedClientIds),
      };
      if (dbUser.role === 'client' && req.method !== 'GET' && !CLIENT_WRITE_ALLOWED.has(req.path)) {
        return res.status(403).json({ error: 'El perfil Cliente solo puede consultar información.' });
      }
      if (dbUser.mustChangePassword && !MUST_CHANGE_ALLOWED.has(req.path)) {
        return res.status(403).json({
          error: 'Debe cambiar su contraseña temporal antes de continuar.',
          code: 'MUST_CHANGE_PASSWORD',
        });
      }
      return next();
    } catch (error) {
      console.error('Error validating local session:', error);
      return res.status(500).json({ error: 'Error al validar la sesión de administrador.' });
    }
  }
};

/** Use after requireAdminAuth: only Admin and Manager profiles (not Team). */
export const requireAdminRole = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!USER_MANAGER_ROLES.includes(req.adminUser?.role || '')) {
    return res.status(403).json({ error: 'Solo un Admin o Manager puede realizar esta acción.' });
  }
  return next();
};

/** Stored client list for the role: Team may be unrestricted (null); Cliente always gets a list. */
export function scopedClientIds(role: string, ids: unknown): number[] | null {
  if (role === 'client') return Array.isArray(ids) ? ids : [];
  return role === 'team' && Array.isArray(ids) ? ids : null;
}

/** Client ids the user may access, or null when unrestricted. */
export function clientScope(req: AuthRequest): Set<number> | null {
  const role = req.adminUser?.role || '';
  if (!SCOPED_ROLES.includes(role)) return null;
  const ids = req.adminUser?.allowedClientIds;
  if (role === 'client') return new Set(Array.isArray(ids) ? ids : []);
  return Array.isArray(ids) ? new Set(ids) : null;
}

/** True when the client is visible to the user (unknown clients are treated as hidden for restricted users). */
export function canSeeClient(req: AuthRequest, clientId: number | null | undefined): boolean {
  const scope = clientScope(req);
  return scope === null || (clientId != null && scope.has(clientId));
}
