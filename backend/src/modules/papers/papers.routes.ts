import express, { Router, type Request, type RequestHandler, type Response } from 'express';
import { forbidden } from '../../lib/errors.ts';
import { created, ok } from '../../lib/http.ts';
import { CONTENT_TYPES, type FileType } from '../../lib/photo-storage.ts';
import { parse } from '../../lib/validation.ts';
import { authenticate, getAuth, requirePermission, requireScope } from '../../middleware/authenticate.ts';
import {
  contractorParams,
  createPaperSchema,
  listPapersSchema,
  ownPaperParams,
  paperParams,
  updatePaperSchema,
} from './papers.schemas.ts';
import * as service from './papers.service.ts';

const MANAGE = requirePermission('contractor_papers:manage');

/** Reads the file itself as the request body. Use it after the permission check. */
const file: RequestHandler = express.raw({ type: Object.values(CONTENT_TYPES), limit: '10mb' });

/** Always a download: a PDF is somebody else's file, and never runs as a page of ours. */
const sendFile = (res: Response, { data, type }: { data: Buffer; type: FileType }) =>
  res
    .set({
      'Content-Type': CONTENT_TYPES[type],
      'Content-Disposition': `attachment; filename="paper.${type === 'pdf' ? 'pdf' : 'jpg'}"`,
      'Cache-Control': 'private, no-store',
    })
    .send(data);

function readAs(req: Request, scope: 'all' | 'own') {
  if (requireScope(req, 'contractor_papers:read') !== scope) throw forbidden();
  return getAuth(req);
}

/** Mounted at /contractors/:contractorId/papers, behind the contractors router's authentication. */
export const papersRouter = Router({ mergeParams: true });

papersRouter.get('/', async (req, res) => {
  const auth = readAs(req, 'all');
  ok(res, await service.list(auth, parse(contractorParams, req.params), parse(listPapersSchema, req.query)));
});

papersRouter.post('/', MANAGE, async (req, res) => {
  const { contractorId } = parse(contractorParams, req.params);
  created(res, await service.create(getAuth(req), contractorId, parse(createPaperSchema, req.body)));
});

papersRouter.patch('/:paperId', MANAGE, async (req, res) => {
  const { contractorId, paperId } = parse(paperParams, req.params);
  ok(res, await service.update(getAuth(req), contractorId, paperId, parse(updatePaperSchema, req.body)));
});

papersRouter.delete('/:paperId', MANAGE, async (req, res) => {
  const { contractorId, paperId } = parse(paperParams, req.params);
  ok(res, await service.remove(getAuth(req), contractorId, paperId));
});

papersRouter.get('/:paperId/file', async (req, res) => {
  const auth = readAs(req, 'all');
  const { contractorId, paperId } = parse(paperParams, req.params);
  sendFile(res, await service.readFile(auth, { contractorId }, paperId));
});

papersRouter.put('/:paperId/file', MANAGE, file, async (req, res) => {
  const { contractorId, paperId } = parse(paperParams, req.params);
  ok(res, await service.putFile(getAuth(req), contractorId, paperId, req.body));
});

papersRouter.delete('/:paperId/file', MANAGE, async (req, res) => {
  const { contractorId, paperId } = parse(paperParams, req.params);
  ok(res, await service.removeFile(getAuth(req), contractorId, paperId));
});

/** Mounted at /my/papers: a contractor's own. */
export const myPapersRouter = Router();

myPapersRouter.use(authenticate);

myPapersRouter.get('/', async (req, res) => {
  const auth = readAs(req, 'own');
  ok(res, await service.list(auth, { userId: auth.userId }, parse(listPapersSchema, req.query)));
});

myPapersRouter.get('/:paperId/file', async (req, res) => {
  const auth = readAs(req, 'own');
  sendFile(res, await service.readFile(auth, { userId: auth.userId }, parse(ownPaperParams, req.params).paperId));
});
