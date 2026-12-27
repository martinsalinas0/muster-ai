import { Router } from 'express';
import { scopeFor } from '../../auth/permissions.ts';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { jobNotesRouter } from '../job-notes/job-notes.routes.ts';
import { attachedPhotosRouter, jobPhotosRouter } from '../photos/photos.routes.ts';
import { createJobSchema, listJobsSchema, updateJobSchema, updateJobStatusSchema } from './jobs.schemas.ts';
import * as service from './jobs.service.ts';

export const jobsRouter = Router();

jobsRouter.use(authenticate);
jobsRouter.use('/:jobId/notes', jobNotesRouter);
jobsRouter.use('/:jobId/photos', jobPhotosRouter);
jobsRouter.use('/:jobId/profile-photos', attachedPhotosRouter);

jobsRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'jobs:read');
  ok(res, await service.list(getAuth(req), scope, parse(listJobsSchema, req.query)));
});

jobsRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'jobs:read');
  const { id } = parse(idParams, req.params);
  ok(res, await service.get(getAuth(req), scope, id));
});

jobsRouter.post('/', requirePermission('jobs:create'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createJobSchema, req.body)));
});

jobsRouter.patch('/:id', async (req, res) => {
  const auth = getAuth(req);
  const fullScope = scopeFor(auth.role, 'jobs:update');
  // Without full update rights, the caller may still change the status.
  const scope = fullScope ?? requireScope(req, 'jobs:update_status');
  const { id } = parse(idParams, req.params);
  const input = fullScope ? parse(updateJobSchema, req.body) : parse(updateJobStatusSchema, req.body);
  ok(res, await service.update(auth, scope, id, input));
});

jobsRouter.delete('/:id', requirePermission('jobs:delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
