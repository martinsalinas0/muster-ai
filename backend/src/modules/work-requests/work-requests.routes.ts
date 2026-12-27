import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import {
  createWorkRequestSchema,
  listWorkRequestsSchema,
  setCustomerSchema,
  updateLinkSchema,
  updateWorkRequestSchema,
} from './work-requests.schemas.ts';
import * as service from './work-requests.service.ts';

export const workRequestsRouter = Router();

workRequestsRouter.use(authenticate);

workRequestsRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'work_requests:read');
  ok(res, await service.list(getAuth(req), scope, parse(listWorkRequestsSchema, req.query)));
});

workRequestsRouter.post('/', requirePermission('work_requests:create'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createWorkRequestSchema, req.body)));
});

// Before "/:id", which would take "link" for an id.
workRequestsRouter.get('/link', requirePermission('work_requests:manage'), async (req, res) => {
  ok(res, await service.getLink(getAuth(req)));
});

workRequestsRouter.patch('/link', requirePermission('work_requests:manage_link'), async (req, res) => {
  ok(res, await service.updateLink(getAuth(req), parse(updateLinkSchema, req.body)));
});

workRequestsRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'work_requests:read');
  const { id } = parse(idParams, req.params);
  ok(res, await service.get(getAuth(req), scope, id));
});

workRequestsRouter.patch('/:id', requirePermission('work_requests:manage'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateWorkRequestSchema, req.body).status));
});

workRequestsRouter.post('/:id/customer', requirePermission('work_requests:manage'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.setCustomer(getAuth(req), id, parse(setCustomerSchema, req.body)));
});

workRequestsRouter.delete('/:id', requirePermission('work_requests:manage'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
