import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { profilePhotosRouter } from '../photos/photos.routes.ts';
import { placesRouter } from '../places/places.routes.ts';
import { statementsRouter } from '../statements/statements.routes.ts';
import { createCustomerSchema, listCustomersSchema, updateCustomerSchema } from './customers.schemas.ts';
import { accountSchema } from '../users/users.schemas.ts';
import { createLogin } from '../users/users.service.ts';
import * as service from './customers.service.ts';

export const customersRouter = Router();

customersRouter.use(authenticate);
customersRouter.use('/:customerId/photos', profilePhotosRouter);
customersRouter.use('/:customerId/places', placesRouter);
customersRouter.use('/:customerId/statement', statementsRouter);

customersRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'customers:read');
  ok(res, await service.list(getAuth(req), scope, parse(listCustomersSchema, req.query)));
});

customersRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'customers:read');
  const { id } = parse(idParams, req.params);
  ok(res, await service.get(getAuth(req), scope, id));
});

customersRouter.post('/', requirePermission('customers:create'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createCustomerSchema, req.body)));
});

customersRouter.post('/:id/login', requirePermission('users:manage_login'), async (req, res) => {
  const auth = getAuth(req);
  const { id } = parse(idParams, req.params);
  await createLogin(auth, 'customers', id, parse(accountSchema, req.body));
  created(res, await service.get(auth, 'all', id));
});

customersRouter.patch('/:id', requirePermission('customers:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateCustomerSchema, req.body)));
});

customersRouter.delete('/:id', requirePermission('customers:delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
