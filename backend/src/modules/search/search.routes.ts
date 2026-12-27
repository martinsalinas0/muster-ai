import { Router } from 'express';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth } from '../../middleware/authenticate.ts';
import { searchSchema } from './search.schemas.ts';
import * as service from './search.service.ts';

export const searchRouter = Router();

searchRouter.use(authenticate);

searchRouter.get('/', async (req, res) => {
  const auth = getAuth(req);
  service.assertMaySearch(auth);
  ok(res, await service.search(auth, parse(searchSchema, req.query).search));
});
