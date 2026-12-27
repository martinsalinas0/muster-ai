import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { answerSchema, createQuoteSchema, emailQuoteSchema, listQuotesSchema, remindSchema, updateQuoteSchema } from './quotes.schemas.ts';
import * as service from './quotes.service.ts';

export const quotesRouter = Router();

quotesRouter.use(authenticate);

quotesRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'quotes:read');
  ok(res, await service.list(getAuth(req), scope, parse(listQuotesSchema, req.query)));
});

quotesRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'quotes:read');
  const { id } = parse(idParams, req.params);
  ok(res, await service.get(getAuth(req), scope, id));
});

quotesRouter.post('/', requirePermission('quotes:create'), async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createQuoteSchema, req.body)));
});

quotesRouter.patch('/:id', requirePermission('quotes:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateQuoteSchema, req.body)));
});

quotesRouter.post('/:id/send', requirePermission('quotes:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.send(getAuth(req), id));
});

quotesRouter.post('/:id/email', requirePermission('quotes:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.email(getAuth(req), id, parse(emailQuoteSchema, req.body).email));
});

quotesRouter.post('/:id/remind', requirePermission('quotes:update'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  const { email, timeZone } = parse(remindSchema, req.body);
  ok(res, await service.email(getAuth(req), id, email, timeZone));
});

for (const answer of service.QUOTE_ANSWERS) {
  quotesRouter.post(`/:id/${answer}`, async (req, res) => {
    const scope = requireScope(req, 'quotes:answer');
    const { id } = parse(idParams, req.params);
    ok(res, await service.answer(getAuth(req), scope, id, answer, parse(answerSchema, req.body).revision));
  });
}

quotesRouter.delete('/:id', requirePermission('quotes:delete'), async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.remove(getAuth(req), id));
});
