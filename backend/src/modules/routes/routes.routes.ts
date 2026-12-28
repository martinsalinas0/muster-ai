import { Router } from 'express';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requireScope } from '../../middleware/authenticate.ts';
import { getRouteSchema, saveRouteSchema } from './routes.schemas.ts';
import * as service from './routes.service.ts';

/** One person's stops on one day. */
export const routesRouter = Router();

routesRouter.use(authenticate);

routesRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'routes:read');
  ok(res, await service.get(getAuth(req), scope, parse(getRouteSchema, req.query)));
});

routesRouter.put('/', async (req, res) => {
  const scope = requireScope(req, 'routes:change');
  ok(res, await service.save(getAuth(req), scope, parse(saveRouteSchema, req.body)));
});
