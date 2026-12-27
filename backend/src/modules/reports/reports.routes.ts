import { Router } from 'express';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { profitSchema } from './reports.schemas.ts';
import * as service from './reports.service.ts';

export const reportsRouter = Router();

reportsRouter.use(authenticate);

// Whoever sees what each job cost may see it added up.
reportsRouter.get('/profit', requirePermission('job_costs:manage'), async (req, res) => {
  ok(res, await service.profit(getAuth(req), parse(profitSchema, req.query)));
});
