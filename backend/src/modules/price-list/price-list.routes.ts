import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { idParams, parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { createItemSchema, listItemsSchema, updateItemSchema } from './price-list.schemas.ts';
import * as service from './price-list.service.ts';

export const priceListRouter = Router();

priceListRouter.use(authenticate, requirePermission('price_list:manage'));

priceListRouter.get('/', async (req, res) => {
  ok(res, await service.list(getAuth(req), parse(listItemsSchema, req.query)));
});

priceListRouter.post('/', async (req, res) => {
  created(res, await service.create(getAuth(req), parse(createItemSchema, req.body)));
});

priceListRouter.patch('/:id', async (req, res) => {
  const { id } = parse(idParams, req.params);
  ok(res, await service.update(getAuth(req), id, parse(updateItemSchema, req.body)));
});
