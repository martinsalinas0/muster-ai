import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { costParams, createCostSchema, jobParams, listCostsSchema, updateCostSchema } from './job-costs.schemas.ts';
import * as service from './job-costs.service.ts';

/** Mounted under a job, after its authentication. */
export const jobCostsRouter = Router({ mergeParams: true });

jobCostsRouter.use(requirePermission('job_costs:manage'));

jobCostsRouter.get('/', async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.list(getAuth(req), jobId, parse(listCostsSchema, req.query)));
});

jobCostsRouter.post('/', async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  created(res, await service.create(getAuth(req), jobId, parse(createCostSchema, req.body)));
});

jobCostsRouter.patch('/:costId', async (req, res) => {
  const { jobId, costId } = parse(costParams, req.params);
  ok(res, await service.update(getAuth(req), jobId, costId, parse(updateCostSchema, req.body)));
});

jobCostsRouter.delete('/:costId', async (req, res) => {
  const { jobId, costId } = parse(costParams, req.params);
  ok(res, await service.remove(getAuth(req), jobId, costId));
});
