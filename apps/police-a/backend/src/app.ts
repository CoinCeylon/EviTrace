import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { query } from './config/db.js';
import { requireAuth, requireRole } from './middleware/authMiddleware.js';
import authRoutes from './routes/authRoutes.js';
import evidenceRoutes from './routes/evidenceRoutes.js';
import blockchainRoutes from './routes/blockchainRoutes.js';
import interInstitutionRoutes from './routes/interInstitutionRoutes.js';
import oversightRoutes from './routes/oversightRoutes.js';
import walletRoutes from './routes/walletRoutes.js';

const app = express();

app.use(cors());
app.use(express.json());

interface DbHealthRow {
  current_database: string;
  now: Date;
}

app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const dbCheck = await query<DbHealthRow>('SELECT current_database(), NOW()');
    res.json({
      status: 'OK',
      institutionID: process.env.INSTITUTION_ID,
      institutionName: process.env.INSTITUTION_NAME,
      role: process.env.INSTITUTION_ROLE,
      port: process.env.PORT,
      database: dbCheck.rows[0].current_database,
      dbConnected: true,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown database error';
    res.status(500).json({ status: 'ERROR', dbConnected: false, error: message });
  }
});

function enforceEvidenceRole(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET') {
    next();
    return;
  }
  requireRole('OFFICER', 'SUPERVISOR')(req, res, next);
}

function enforceBlockchainRole(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET') {
    next();
    return;
  }
  if (req.path === '/registry/initialize') {
    requireRole('ADMIN')(req, res, next);
    return;
  }
  if (req.path === '/registry/update') {
    requireRole('SUPERVISOR', 'ADMIN')(req, res, next);
    return;
  }
  if (req.path.startsWith('/evidence/')) {
    requireRole('OFFICER', 'SUPERVISOR')(req, res, next);
    return;
  }
  next();
}

app.use('/api/auth', authRoutes);
app.use('/api/evidence', requireAuth, enforceEvidenceRole, evidenceRoutes);
app.use('/api/blockchain', requireAuth, enforceBlockchainRole, blockchainRoutes);
app.use('/api/inter-institution', interInstitutionRoutes);
app.use('/api/oversight', oversightRoutes);
app.use('/api/wallet', walletRoutes);

export default app;
