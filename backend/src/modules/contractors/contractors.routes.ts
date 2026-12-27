import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { createContractorSchema, listContractorsSchema, updateContractorSchema } from './contractors.schemas.ts';
import { papersRouter } from '../papers/papers.routes.ts';
import { accountSchema } from '../users/users.schemas.ts';
import { createLogin } from '../users/users.service.ts';
import * as service from './contractors.service.ts';

export const contractorsRouter = Router();

contractorsRouter.use(authenticate);
contractorsRouter.use('/:contractorId/papers', papersRouter);

contractorsRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'contractors:read');
  ok(res, await service.list(getAuth(req), scope, parse(listContractorsSchema, req.query)));
});

contractorsRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'contractors:read');
  const { id } = parse(idParams, req.params);
  ok(res, await service.get(getAuth(req), scope, id));
});

contractorsRouter.post('/', requirePermission('contractors:create'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createContractorSchema, req.body)));
});

contractorsRouter.post('/:id/login', requirePermission('users:manage_login'), async (req, res) => {
  const auth = getAuth(req);
  const { id } = parse(idParams, req.params);
  await createLogin(auth, 'contractors', id, parse(accountSchema, req.body));
  created(res, await service.get(auth, 'all', id));
});

contractorsRouter.patch('/:id', requirePermission('contractors:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateContractorSchema, req.body)));
});

contractorsRouter.delete('/:id', requirePermission('contractors:delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
