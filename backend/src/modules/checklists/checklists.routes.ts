import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import {
  addStepsSchema,
  createChecklistSchema,
  itemParams,
  jobParams,
  listSchema,
  tickSchema,
  updateChecklistSchema,
} from './checklists.schemas.ts';
import * as service from './checklists.service.ts';

/** The company's saved lists. */
export const checklistsRouter = Router();

checklistsRouter.use(authenticate);

checklistsRouter.get('/', requirePermission('checklists:read'), async (req, res) => {
  ok(res, await service.list(getAuth(req), parse(listSchema, req.query)));
});

checklistsRouter.get('/:id', requirePermission('checklists:read'), async (req, res) => {
  ok(res, await service.get(getAuth(req), parse(idParams, req.params).id));
});

checklistsRouter.post('/', requirePermission('checklists:manage'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createChecklistSchema, req.body)));
});

checklistsRouter.patch('/:id', requirePermission('checklists:manage'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateChecklistSchema, req.body)));
});

checklistsRouter.delete('/:id', requirePermission('checklists:manage'), async (req, res) => {
  ok(res, await service.remove(getAuth(req), parse(idParams, req.params).id));
});

/** Mounted at /jobs/:jobId/checklist, behind the jobs router's authentication. */
export const jobChecklistRouter = Router({ mergeParams: true });

jobChecklistRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'job_checklist:read');
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.listSteps(getAuth(req), scope, jobId, parse(listSchema, req.query)));
});

jobChecklistRouter.post('/', requirePermission('job_checklist:change'), async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  created(res, await service.addSteps(getAuth(req), jobId, parse(addStepsSchema, req.body)));
});

jobChecklistRouter.patch('/:itemId', async (req, res) => {
  const scope = requireScope(req, 'job_checklist:tick');
  const { jobId, itemId } = parse(itemParams, req.params);
  ok(res, await service.tick(getAuth(req), scope, jobId, itemId, parse(tickSchema, req.body).isDone));
});

jobChecklistRouter.delete('/:itemId', requirePermission('job_checklist:change'), async (req, res) => {
  const { jobId, itemId } = parse(itemParams, req.params);
  ok(res, await service.removeStep(getAuth(req), jobId, itemId));
});
