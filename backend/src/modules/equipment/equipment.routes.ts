import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import {
  attachSchema,
  createEquipmentSchema,
  createOnJobSchema,
  jobParams,
  listEquipmentSchema,
  updateEquipmentSchema,
  updateOnJobSchema,
} from './equipment.schemas.ts';
import * as service from './equipment.service.ts';

export const equipmentRouter = Router();

equipmentRouter.use(authenticate);

equipmentRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'equipment:read');
  ok(res, await service.list(getAuth(req), scope, parse(listEquipmentSchema, req.query)));
});

equipmentRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'equipment:read');
  ok(res, await service.get(getAuth(req), scope, parse(idParams, req.params).id));
});

equipmentRouter.post('/', async (req, res) => {
  const scope = requireScope(req, 'equipment:edit');
  const input = scope === 'all' ? parse(createEquipmentSchema, req.body) : parse(createOnJobSchema, req.body);
  created(res, await service.create(getAuth(req), scope, input));
});

equipmentRouter.patch('/:id', async (req, res) => {
  const scope = requireScope(req, 'equipment:edit');
  const { id } = parse(idParams, req.params);
  const input = scope === 'all' ? parse(updateEquipmentSchema, req.body) : parse(updateOnJobSchema, req.body);
  ok(res, await service.update(getAuth(req), scope, id, input));
});

equipmentRouter.delete('/:id', requirePermission('equipment:delete'), async (req, res) => {
  ok(res, await service.remove(getAuth(req), parse(idParams, req.params).id));
});

/** Mounted at /jobs/:jobId/equipment, behind the jobs router's authentication. */
export const jobEquipmentRouter = Router({ mergeParams: true });

jobEquipmentRouter.put('/', requirePermission('equipment:attach'), async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.attachToJob(getAuth(req), jobId, parse(attachSchema, req.body).equipmentIds));
});
