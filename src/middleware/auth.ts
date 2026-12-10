import { Request, Response, NextFunction } from 'express';
import { verifySessionToken } from '../lib/session.ts';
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

export const STAFF_ROLES = ['admin', 'manager', 'team'];
/** Roles that can manage users and the company identity data */
export const USER_MANAGER_ROLES = ['admin', 'manager'];

// Routes a user who must change the temporary password can still call
const MUST_CHANGE_ALLOWED = new Set(['/api/auth/me', '/api/auth/change-password']);

export interface AuthRequest extends Request {
  adminUser?: AuthUser;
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
        // Environment passcode fallback admin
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
        allowedClientIds: dbUser.role === 'team' && Array.isArray(dbUser.allowedClientIds) ? dbUser.allowedClientIds : null,
      };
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

/** Client ids the user may access, or null when unrestricted. */
export function clientScope(req: AuthRequest): Set<number> | null {
  const ids = req.adminUser?.allowedClientIds;
  return req.adminUser?.role === 'team' && Array.isArray(ids) ? new Set(ids) : null;
}

/** True when the client is visible to the user (unknown clients are treated as hidden for restricted users). */
export function canSeeClient(req: AuthRequest, clientId: number | null | undefined): boolean {
  const scope = clientScope(req);
  return scope === null || (clientId != null && scope.has(clientId));
}
