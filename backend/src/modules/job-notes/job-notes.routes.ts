import { Router } from 'express';
import { created, ok } from '../../lib/http.ts';
import { parse } from '../../lib/validation.ts';
import { getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import { createNoteSchema, jobParams, listNotesSchema, noteParams, updateNoteSchema } from './job-notes.schemas.ts';
import * as service from './job-notes.service.ts';

/** Mounted at /jobs/:jobId/notes, behind the jobs router's authentication. */
export const jobNotesRouter = Router({ mergeParams: true });

jobNotesRouter.get('/', async (req, res) => {
  const scope = requireScope(req, 'job_notes:read');
  const { jobId } = parse(jobParams, req.params);
  ok(res, await service.list(getAuth(req), scope, jobId, parse(listNotesSchema, req.query)));
});

jobNotesRouter.post('/', requirePermission('job_notes:create'), async (req, res) => {
  const { jobId } = parse(jobParams, req.params);
  created(res, await service.create(getAuth(req), jobId, parse(createNoteSchema, req.body)));
});

jobNotesRouter.patch('/:noteId', requirePermission('job_notes:update'), async (req, res) => {
  const { jobId, noteId } = parse(noteParams, req.params);
  ok(res, await service.update(getAuth(req), jobId, noteId, parse(updateNoteSchema, req.body)));
});

jobNotesRouter.delete('/:noteId', requirePermission('job_notes:delete'), async (req, res) => {
  const { jobId, noteId } = parse(noteParams, req.params);
  ok(res, await service.remove(getAuth(req), jobId, noteId));
});
