import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/session.ts';
import { syncFirebaseAdminUser, getUserById } from '../db/repository.ts';

export interface AuthUser {
  id: number;
  uid: string;
  username: string;
  email: string;
  fullName: string;
  role: string;
}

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

  // 1. Try server-signed local admin session token
  if (token.startsWith('adm.')) {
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
      if (!dbUser || !dbUser.isActive || dbUser.role !== 'admin') {
        return res.status(403).json({ error: 'Usuario administrador inactivo o sin permisos.' });
      }
      req.adminUser = {
        id: dbUser.id,
        uid: dbUser.uid,
        username: dbUser.username,
        email: dbUser.email,
        fullName: dbUser.fullName,
        role: dbUser.role,
      };
      return next();
    } catch (error) {
      console.error('Error validating local session:', error);
      return res.status(500).json({ error: 'Error al validar la sesión de administrador.' });
    }
  }

  // 2. Otherwise verify Firebase ID token (Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email;
    if (!email) {
      return res.status(403).json({ error: 'La cuenta de Google no incluye correo electrónico verificado.' });
    }
    const adminUser = await syncFirebaseAdminUser(
      decoded.uid,
      email,
      decoded.name || email.split('@')[0]
    );
    if (!adminUser) {
      return res.status(403).json({
        error: 'Cuenta de Google no autorizada para acceder al panel administrativo.',
      });
    }
    req.adminUser = {
      id: adminUser.id,
      uid: adminUser.uid,
      username: adminUser.username,
      email: adminUser.email,
      fullName: adminUser.fullName,
      role: adminUser.role,
    };
    return next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Token de autenticación inválido o expirado.' });
  }
};
