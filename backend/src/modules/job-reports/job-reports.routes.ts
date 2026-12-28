import { Router } from 'express';
import { z } from 'zod';
import { ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { getAuth, requirePermission } from '../../middleware/authenticate.ts';
import { sendPicture } from '../photos/photos.routes.ts';
import * as service from './job-reports.service.ts';

const id = z.uuid('Invalid id');
const jobParams = z.strictObject({ jobId: id });
const photoParams = z.strictObject({ jobId: id, index: z.coerce.number().int().min(0) });
const emptySchema = z.strictObject({}).optional();

/** Mounted at /jobs/:jobId/report, behind the jobs router's authentication. For staff, to look before sending. */
export const jobReportRouter = Router({ mergeParams: true });

jobReportRouter.use(requirePermission('jobs:email_report'));

jobReportRouter.get('/', async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.get(getAuth(req).companyId, jobId));
});

jobReportRouter.get('/photos/:index', async (req, res) => {
  const { jobId, index } = parse(photoParams, req.params);
  sendPicture(res, await service.readPhoto(getAuth(req).companyId, jobId, index));
});

jobReportRouter.post('/email', async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  parse(emptySchema, req.body);
  ok(res, await service.email(getAuth(req), jobId));
});
