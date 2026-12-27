import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { emailStatementSchema, statementSchema } from './statements.schemas.ts';
import * as service from './statements.service.ts';

const params = z.object({ customerId: z.uuid('Invalid id') });

/** Under /customers/:customerId/statement, which has already checked the login. */
export const statementsRouter = Router({ mergeParams: true });

// Those who may bill a customer. A customer reads their own invoices one by one.
statementsRouter.use(requirePermission('invoices:update'));

statementsRouter.get('/', async (req, res) => {
  const { customerId } = parse(params, req.params);
  ok(res, await service.get(getAuth(req), customerId, parse(statementSchema, req.query).timeZone));
});

statementsRouter.post('/email', async (req, res) => {
  const { customerId } = parse(params, req.params);
  const { email, timeZone } = parse(emailStatementSchema, req.body);
  ok(res, await service.email(getAuth(req), customerId, email, timeZone));
});
