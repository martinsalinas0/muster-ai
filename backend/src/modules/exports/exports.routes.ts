import { Router } from 'express';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { exportParams, noRangeSchema, rangeSchema } from './exports.schemas.ts';
import * as service from './exports.service.ts';

export const exportsRouter = Router();

exportsRouter.use(authenticate, requirePermission('exports:read'));

/** The answer is the file itself, not JSON. */
exportsRouter.get('/:kind', async (req, res) => {
  const { kind } = parse(exportParams, req.params);
  let csv: string;
  if (kind === 'customers') {
    parse(noRangeSchema, req.query);
    csv = await service.customers(getAuth(req));
  } else {
    csv = await service.forPeriod(getAuth(req), kind, parse(rangeSchema, req.query));
  }
  res
    .set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${kind}.csv"`,
      'Cache-Control': 'private, no-store',
    })
    .send(csv);
});
