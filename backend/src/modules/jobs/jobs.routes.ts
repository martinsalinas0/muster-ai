import { Router } from 'express';
import { scopeFor } from '../../auth/permissions.ts';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { jobChecklistRouter } from '../checklists/checklists.routes.ts';
import { jobEquipmentRouter } from '../equipment/equipment.routes.ts';
import { jobCostsRouter } from '../job-costs/job-costs.routes.ts';
import { jobNotesRouter } from '../job-notes/job-notes.routes.ts';
import { jobProblemsRouter } from '../job-problems/job-problems.routes.ts';
import { jobReportRouter } from '../job-reports/job-reports.routes.ts';
import { attachedPhotosRouter, jobPhotosRouter } from '../photos/photos.routes.ts';
import { jobSuppliesRouter } from '../supplies/supplies.routes.ts';
import * as history from './jobs.history.ts';
import { createJobSchema, emailCustomerSchema, listHistorySchema, listJobsSchema, updateJobSchema, updateJobStatusSchema } from './jobs.schemas.ts';
import * as service from './jobs.service.ts';

export const jobsRouter = Router();

jobsRouter.use(authenticate);
jobsRouter.use('/:jobId/notes', jobNotesRouter);
jobsRouter.use('/:jobId/problems', jobProblemsRouter);
jobsRouter.use('/:jobId/checklist', jobChecklistRouter);
jobsRouter.use('/:jobId/equipment', jobEquipmentRouter);
jobsRouter.use('/:jobId/costs', jobCostsRouter);
jobsRouter.use('/:jobId/report', jobReportRouter);
jobsRouter.use('/:jobId/supplies', jobSuppliesRouter);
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

jobsRouter.get('/:id/history', async (req, res) => {
  const scope = requireScope(req, 'jobs:read');
  const { id } = parse(idParams, req.params);
  ok(res, await history.list(getAuth(req), scope, id, parse(listHistorySchema, req.query)));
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

jobsRouter.post('/:id/email', async (req, res) => {
  const auth = getAuth(req);
  // Whoever may send neither kind is refused before the body is read.
  const onTheWayScope = requireScope(req, 'jobs:email_on_the_way');
  const { id } = parse(idParams, req.params);
  const input = parse(emailCustomerSchema, req.body);
  const scope = input.kind === 'visit' ? requireScope(req, 'jobs:email_visit') : onTheWayScope;
  ok(res, await service.emailCustomer(auth, scope, id, input));
});

jobsRouter.delete('/:id', requirePermission('jobs:delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
