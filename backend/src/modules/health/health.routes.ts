import { Router } from 'express';
import { pool } from '../../db/pool.ts';
import { ok } from '../../lib/http.ts';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
  } catch {
    res.status(503).json({
      success: false,
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Database unavailable' },
    });
    return;
  }
  ok(res, { status: 'ok', database: 'ok' });
});
