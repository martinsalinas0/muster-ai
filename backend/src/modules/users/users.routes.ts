import { Router } from 'express';
import { ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { setEmailSchema, setPasswordSchema } from './users.schemas.ts';
import * as service from './users.service.ts';

export const usersRouter = Router();

usersRouter.use(authenticate);

usersRouter.get('/:id', requirePermission('users:manage_login'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.getLogin(getAuth(req), id));
});

usersRouter.post('/:id/reset-link', requirePermission('users:manage_login'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.sendResetLink(getAuth(req), id));
});

usersRouter.patch('/:id/email', requirePermission('users:manage_login'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.setEmail(getAuth(req), id, parse(setEmailSchema, req.body).email));
});

usersRouter.put('/:id/password', requirePermission('users:manage_login'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.setPassword(getAuth(req), id, parse(setPasswordSchema, req.body).password));
});
