import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';

const id = z.uuid('Invalid id');

export const jobParams = z.strictObject({ jobId: id });
export const problemParams = z.strictObject({ jobId: id, problemId: id });
export const listProblemsSchema = z.strictObject(paginationShape);
export const createProblemSchema = z.strictObject({ body: z.string().trim().min(1, 'Required').max(2000) });
export const resolveProblemSchema = z.strictObject({ resolved: z.boolean() });

export type ListProblemsInput = z.output<typeof listProblemsSchema>;
