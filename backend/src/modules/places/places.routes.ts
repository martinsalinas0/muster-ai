import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { createPlaceSchema, listPlacesSchema, placeParams, placesParams, updatePlaceSchema } from './places.schemas.ts';
import * as service from './places.service.ts';

/** Under /customers/:customerId/places, which has already checked the login. */
export const placesRouter = Router({ mergeParams: true });

placesRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'customer_places:read');
  const { customerId } = parse(placesParams, req.params);
  ok(res, await service.list(getAuth(req), scope, customerId, parse(listPlacesSchema, req.query)));
});

placesRouter.get('/:id', async (req, res) => {
  const scope = requireScope(req, 'customer_places:read');
  const { customerId, id } = parse(placeParams, req.params);
  ok(res, await service.get(getAuth(req), scope, customerId, id));
});

placesRouter.post('/', requirePermission('customer_places:manage'), async (req, res) => {
  const { customerId } = parse(placesParams, req.params);
  created(res, await service.create(getAuth(req), customerId, parse(createPlaceSchema, req.body)));
});

placesRouter.patch('/:id', requirePermission('customer_places:manage'), async (req, res) => {
  const { customerId, id } = parse(placeParams, req.params);
  ok(res, await service.update(getAuth(req), customerId, id, parse(updatePlaceSchema, req.body)));
});

/** A customer's own places, at /my/places. */
export const myPlacesRouter = Router();

myPlacesRouter.get('/', authenticate, async (req, res) => {
  requireScope(req, 'customer_places:read');
  ok(res, await service.listOwn(getAuth(req), parse(listPlacesSchema, req.query)));
});
