import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import {
  createSupplySchema,
  gotSchema,
  jobParams,
  listOnJobSchema,
  listSuppliesSchema,
  supplyParams,
  updateSupplySchema,
} from './supplies.schemas.ts';
import * as service from './supplies.service.ts';

/** What the coming jobs need, in one list. */
export const suppliesRouter = Router();

suppliesRouter.use(authenticate, requirePermission('job_supplies:manage'));

suppliesRouter.get('/', async (req, res) => {
  ok(res, await service.listOpen(getAuth(req), parse(listSuppliesSchema, req.query)));
});

suppliesRouter.put('/got', async (req, res) => {
  const { ids, isGot } = parse(gotSchema, req.body);
  ok(res, await service.setGot(getAuth(req), ids, isGot));
});

/** Mounted at /jobs/:jobId/supplies, behind the jobs router's authentication. */
export const jobSuppliesRouter = Router({ mergeParams: true });

jobSuppliesRouter.use(requirePermission('job_supplies:manage'));

jobSuppliesRouter.get('/', async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.listOnJob(getAuth(req), jobId, parse(listOnJobSchema, req.query)));
});

jobSuppliesRouter.post('/', async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  created(res, await service.create(getAuth(req), jobId, parse(createSupplySchema, req.body)));
});

jobSuppliesRouter.patch('/:supplyId', async (req, res) => {
  const { jobId, supplyId } = parse(supplyParams, req.params);
  ok(res, await service.update(getAuth(req), jobId, supplyId, parse(updateSupplySchema, req.body)));
});

jobSuppliesRouter.delete('/:supplyId', async (req, res) => {
  const { jobId, supplyId } = parse(supplyParams, req.params);
  ok(res, await service.remove(getAuth(req), jobId, supplyId));
});
