import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { createProblemSchema, jobParams, listProblemsSchema, problemParams, resolveProblemSchema } from './job-problems.schemas.ts';
import * as service from './job-problems.service.ts';

/** Mounted at /jobs/:jobId/problems, behind the jobs router's authentication. */
export const jobProblemsRouter = Router({ mergeParams: true });

jobProblemsRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'job_problems:read');
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.list(getAuth(req), scope, jobId, parse(listProblemsSchema, req.query)));
});

jobProblemsRouter.post('/', async (req, res) => {
  const scope = requireScope(req, 'job_problems:create');
  const { jobId } = parse(jobParams, req.params);
  created(res, await service.create(getAuth(req), scope, jobId, parse(createProblemSchema, req.body).body));
});

jobProblemsRouter.patch('/:problemId', requirePermission('job_problems:resolve'), async (req, res) => {
  const { jobId, problemId } = parse(problemParams, req.params);
  ok(res, await service.resolve(getAuth(req), jobId, problemId, parse(resolveProblemSchema, req.body).resolved));
});
