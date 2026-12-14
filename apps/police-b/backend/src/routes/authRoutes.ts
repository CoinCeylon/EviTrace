import { Router, type Request, type Response } from 'express';
import { query } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  type StationRole,
} from '../services/authService.js';
import { generateId } from '../utils/crypto.js';

const router = Router();

interface StationUserRow {
  user_id: string;
  username: string;
  full_name: string;
  role: StationRole;
  password_hash: string;
  bound_key_hash: string | null;
  is_active: boolean;
  created_at: string;
}

const VALID_ROLES: StationRole[] = ['ADMIN', 'SUPERVISOR', 'OFFICER', 'TREASURY'];

router.post('/login', async (req: Request, res: Response) => {
  const { username, password } = (req.body ?? {}) as {
    username?: string;
    password?: string;
  };

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const result = await query<StationUserRow>(
    'SELECT * FROM station_users WHERE LOWER(username) = LOWER($1)',
    [username.trim()]
  );

  const user = result.rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({ error: 'This user account has been deactivated by Admin.' });
    return;
  }

  const institutionId = process.env.INSTITUTION_ID || 'POLICE_A';
  const token = signSessionToken({
    sub: user.user_id,
    username: user.username,
    role: user.role,
    institutionId,
  });

  res.json({
    token,
    user: {
      user_id: user.user_id,
      username: user.username,
      full_name: user.full_name,
      role: user.role,
      bound_key_hash: user.bound_key_hash,
      is_active: user.is_active,
      institution_id: institutionId,
    },
  });
});

router.get('/me', requireAuth, (req: Request, res: Response) => {
  res.json({
    user: {
      ...req.stationUser,
      institution_id: process.env.INSTITUTION_ID || 'POLICE_A',
    },
  });
});

router.get(
  '/users',
  requireAuth,
  requireRole('ADMIN'),
  async (_req: Request, res: Response) => {
    const result = await query<Omit<StationUserRow, 'password_hash'>>(
      `SELECT user_id, username, full_name, role, bound_key_hash, is_active, created_at
       FROM station_users
       ORDER BY created_at ASC`
    );
    res.json({ users: result.rows });
  }
);

router.post(
  '/users',
  requireAuth,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const { username, full_name, role, password, bound_key_hash } =
      (req.body ?? {}) as {
        username?: string;
        full_name?: string;
        role?: string;
        password?: string;
        bound_key_hash?: string;
      };

    if (!username || !full_name || !role || !password) {
      res.status(400).json({
        error: 'username, full_name, role, and password are required.',
      });
      return;
    }

    const normalizedRole = role.toUpperCase() as StationRole;
    if (!VALID_ROLES.includes(normalizedRole)) {
      res.status(400).json({ error: `Role must be one of: ${VALID_ROLES.join(', ')}` });
      return;
    }

    const cleanKey = bound_key_hash?.trim().toLowerCase() || null;
    if (cleanKey && !/^[0-9a-f]{56}$/.test(cleanKey)) {
      res.status(400).json({ error: 'bound_key_hash must be a 56-character hex Cardano key hash.' });
      return;
    }

    try {
      const userId = generateId('USR');
      const inserted = await query<Omit<StationUserRow, 'password_hash'>>(
        `INSERT INTO station_users (user_id, username, full_name, role, password_hash, bound_key_hash)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING user_id, username, full_name, role, bound_key_hash, is_active, created_at`,
        [
          userId,
          username.trim().toLowerCase(),
          full_name.trim(),
          normalizedRole,
          hashPassword(password),
          cleanKey,
        ]
      );
      res.status(201).json({ user: inserted.rows[0] });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create user';
      res.status(400).json({ error: message });
    }
  }
);

router.patch(
  '/users/:userId',
  requireAuth,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const userId = String(req.params.userId);
    const { full_name, role, bound_key_hash, is_active, password } =
      (req.body ?? {}) as {
        full_name?: string;
        role?: string;
        bound_key_hash?: string | null;
        is_active?: boolean;
        password?: string;
      };

    const existing = await query<StationUserRow>(
      'SELECT * FROM station_users WHERE user_id = $1',
      [userId]
    );
    if (existing.rowCount === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const current = existing.rows[0];
    const nextRole = role ? (role.toUpperCase() as StationRole) : current.role;
    if (!VALID_ROLES.includes(nextRole)) {
      res.status(400).json({ error: `Invalid role ${role}` });
      return;
    }

    const nextKeyHash =
      bound_key_hash === undefined
        ? current.bound_key_hash
        : bound_key_hash?.trim().toLowerCase() || null;

    if (nextKeyHash && !/^[0-9a-f]{56}$/.test(nextKeyHash)) {
      res.status(400).json({ error: 'bound_key_hash must be a 56-character hex string.' });
      return;
    }

    const nextPasswordHash = password ? hashPassword(password) : current.password_hash;
    const nextActive = typeof is_active === 'boolean' ? is_active : current.is_active;

    const updated = await query<Omit<StationUserRow, 'password_hash'>>(
      `UPDATE station_users
       SET full_name = $1,
           role = $2,
           bound_key_hash = $3,
           is_active = $4,
           password_hash = $5,
           updated_at = NOW()
       WHERE user_id = $6
       RETURNING user_id, username, full_name, role, bound_key_hash, is_active, created_at`,
      [
        full_name?.trim() || current.full_name,
        nextRole,
        nextKeyHash,
        nextActive,
        nextPasswordHash,
        userId,
      ]
    );

    res.json({ user: updated.rows[0] });
  }
);

router.get(
  '/institutions',
  requireAuth,
  requireRole('ADMIN'),
  async (_req: Request, res: Response) => {
    const result = await query(
      'SELECT institution_id, institution_name, api_url, created_at FROM institutions ORDER BY institution_id ASC'
    );
    res.json({ institutions: result.rows });
  }
);

router.post(
  '/institutions',
  requireAuth,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const { institution_id, institution_name, api_url, api_key } =
      (req.body ?? {}) as {
        institution_id?: string;
        institution_name?: string;
        api_url?: string;
        api_key?: string;
      };

    if (!institution_id || !institution_name || !api_url) {
      res.status(400).json({
        error: 'institution_id, institution_name, and api_url are required.',
      });
      return;
    }

    const cleanId = institution_id.trim().toUpperCase();
    const cleanUrl = api_url.trim().replace(/\/+$/, '');

    const saved = await query(
      `INSERT INTO institutions (institution_id, institution_name, api_url, api_key)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (institution_id) DO UPDATE
         SET institution_name = EXCLUDED.institution_name,
             api_url = EXCLUDED.api_url,
             api_key = COALESCE(EXCLUDED.api_key, institutions.api_key)
       RETURNING institution_id, institution_name, api_url, created_at`,
      [cleanId, institution_name.trim(), cleanUrl, api_key?.trim() || null]
    );

    res.status(201).json({ institution: saved.rows[0] });
  }
);

export default router;
