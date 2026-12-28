import express, { Router, type RequestHandler, type Response } from 'express';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import {
  addJobPhotoSchema,
  attachSchema,
  customerParams,
  customerPhotoParams,
  jobParams,
  jobPhotoParams,
  listPhotosSchema,
  noQuerySchema,
  updateJobPhotoSchema,
  updateProfilePhotoSchema,
} from './photos.schemas.ts';
import * as service from './photos.service.ts';

/** Reads the picture itself as the request body. Use it after the permission check. */
const picture: RequestHandler = express.raw({ type: 'image/jpeg', limit: '5mb' });

export const sendPicture = (res: Response, data: Buffer) =>
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' }).send(data);

/** Mounted at /customers/:customerId/photos, behind the customers router's authentication. */
export const profilePhotosRouter = Router({ mergeParams: true });

profilePhotosRouter.get('/', requirePermission('customer_photos:read'), async (req, res) => {
  const { customerId } = parse(customerParams, req.params);
  ok(res, await service.listProfile(getAuth(req), customerId, parse(listPhotosSchema, req.query)));
});

profilePhotosRouter.get('/:photoId/file', requirePermission('customer_photos:read'), async (req, res) => {
  const { customerId, photoId } = parse(customerPhotoParams, req.params);
  sendPicture(res, await service.readProfile(getAuth(req), customerId, photoId));
});

profilePhotosRouter.post('/', requirePermission('customer_photos:manage'), picture, async (req, res) => {
  const { customerId } = parse(customerParams, req.params);
  parse(noQuerySchema, req.query);
  created(res, await service.addToProfile(getAuth(req), customerId, req.body));
});

profilePhotosRouter.patch('/:photoId', requirePermission('customer_photos:manage'), async (req, res) => {
  const { customerId, photoId } = parse(customerPhotoParams, req.params);
  const input = parse(updateProfilePhotoSchema, req.body);
  ok(res, await service.changeInProfile(getAuth(req), customerId, photoId, input));
});

profilePhotosRouter.delete('/:photoId', requirePermission('customer_photos:manage'), async (req, res) => {
  const { customerId, photoId } = parse(customerPhotoParams, req.params);
  ok(res, await service.removeFromProfile(getAuth(req), customerId, photoId));
});

/** Mounted at /jobs/:jobId/photos, behind the jobs router's authentication. */
export const jobPhotosRouter = Router({ mergeParams: true });

jobPhotosRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'job_photos:read');
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.listJob(getAuth(req), scope, jobId, parse(listPhotosSchema, req.query)));
});

jobPhotosRouter.get('/:photoId/file', async (req, res) => {
  const scope = requireScope(req, 'job_photos:read');
  const { jobId, photoId } = parse(jobPhotoParams, req.params);
  sendPicture(res, await service.readJob(getAuth(req), scope, jobId, photoId));
});

jobPhotosRouter.post('/', requirePermission('job_photos:create'), picture, async (req, res) => {
  const scope = requireScope(req, 'job_photos:create');
  const { jobId } = parse(jobParams, req.params);
  const { visibleToCustomer } = parse(addJobPhotoSchema, req.query);
  created(res, await service.addToJob(getAuth(req), scope, jobId, req.body, visibleToCustomer));
});

jobPhotosRouter.patch('/:photoId', requirePermission('job_photos:change'), async (req, res) => {
  const { jobId, photoId } = parse(jobPhotoParams, req.params);
  ok(res, await service.changeOnJob(getAuth(req), jobId, photoId, parse(updateJobPhotoSchema, req.body)));
});

jobPhotosRouter.delete('/:photoId', requirePermission('job_photos:change'), async (req, res) => {
  const { jobId, photoId } = parse(jobPhotoParams, req.params);
  ok(res, await service.removeFromJob(getAuth(req), jobId, photoId));
});

/** Mounted at /jobs/:jobId/profile-photos. */
export const attachedPhotosRouter = Router({ mergeParams: true });

attachedPhotosRouter.put('/', requirePermission('job_photos:attach'), async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.attachToJob(getAuth(req), jobId, parse(attachSchema, req.body).photoIds));
});
