import type { NextFunction, Request, Response } from 'express';
import { query } from '../config/db.js';
import { verifySessionToken, type StationRole } from '../services/authService.js';

export interface AuthenticatedStationUser {
  user_id: string;
  username: string;
  full_name: string;
  role: StationRole;
  bound_key_hash: string | null;
  is_active: boolean;
}

declare global {
  namespace Express {
    interface Request {
      stationUser?: AuthenticatedStationUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }

  const decoded = verifySessionToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  const userRes = await query<AuthenticatedStationUser>(
    `SELECT user_id, username, full_name, role, bound_key_hash, is_active
     FROM station_users
     WHERE user_id = $1`,
    [decoded.sub]
  );

  const user = userRes.rows[0];
  if (!user || !user.is_active) {
    res.status(403).json({ error: 'User account is disabled or not found.' });
    return;
  }

  req.stationUser = user;
  next();
}

export function requireRole(...allowedRoles: StationRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.stationUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.stationUser.role)) {
      res.status(403).json({
        error: `Access denied for role ${req.stationUser.role}. Required: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
