import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText } from '../../lib/validation.ts';

export const PAPER_KINDS = ['license', 'insurance', 'w9'] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];

const id = z.uuid('Invalid id');
const date = z.iso.date('Must be a date such as 2027-01-31');

const fields = {
  number: optionalText(100).refine(
    (text) => !text || !/^\d{3}-\d{2}-\d{4}$/.test(text),
    'Never enter a Social Security number here',
  ),
  issuer: optionalText(200),
  expiresOn: date.nullable().optional(),
  // For a W-9, which has nothing else.
  receivedOn: date.optional(),
};

export const createPaperSchema = z.strictObject({ kind: z.enum(PAPER_KINDS), ...fields });
export const updatePaperSchema = z.strictObject(fields).refine(nonEmpty, 'At least one field is required');
export const listPapersSchema = z.strictObject(paginationShape);

export const contractorParams = z.strictObject({ contractorId: id });
export const paperParams = z.strictObject({ contractorId: id, paperId: id });
export const ownPaperParams = z.strictObject({ paperId: id });

export type CreatePaperInput = z.output<typeof createPaperSchema>;
export type UpdatePaperInput = z.output<typeof updatePaperSchema>;
export type ListPapersInput = z.output<typeof listPapersSchema>;
