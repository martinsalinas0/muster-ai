import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { createInvoiceSchema, emailInvoiceSchema, listInvoicesSchema, paymentParams, paymentSchema, remindSchema, updateInvoiceSchema } from './invoices.schemas.ts';
import * as service from './invoices.service.ts';

export const invoicesRouter = Router();

invoicesRouter.use(authenticate);

invoicesRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'invoices:read');
  ok(res, await service.list(getAuth(req), scope, parse(listInvoicesSchema, req.query)));
});

invoicesRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'invoices:read');
  const { id } = parse(idParams, req.params);
  ok(res, await service.get(getAuth(req), scope, id));
});

invoicesRouter.post('/', requirePermission('invoices:create'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createInvoiceSchema, req.body)));
});

invoicesRouter.patch('/:id', requirePermission('invoices:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateInvoiceSchema, req.body)));
});

for (const action of service.INVOICE_ACTIONS) {
  invoicesRouter.post(`/:id/${action}`, requirePermission('invoices:update'), async (req, res) => {
    const { id } = parse(idParams, req.params);
    ok(res, await service.act(getAuth(req), id, action));
  });
}

invoicesRouter.post('/:id/email', requirePermission('invoices:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.email(getAuth(req), id, parse(emailInvoiceSchema, req.body).email));
});

invoicesRouter.post('/:id/remind', requirePermission('invoices:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  const { email, timeZone } = parse(remindSchema, req.body);
  ok(res, await service.email(getAuth(req), id, email, timeZone));
});

invoicesRouter.post('/:id/payments', requirePermission('invoices:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  created(res, await service.addPayment(getAuth(req), id, parse(paymentSchema, req.body)));
});

invoicesRouter.delete('/:id/payments/:paymentId', requirePermission('invoices:update'), async (req, res) => {
  const { id, paymentId } = parse(paymentParams, req.params);
  ok(res, await service.removePayment(getAuth(req), id, paymentId));
});

invoicesRouter.delete('/:id', requirePermission('invoices:delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
