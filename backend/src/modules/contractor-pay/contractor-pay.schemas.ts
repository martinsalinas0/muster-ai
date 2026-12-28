import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';

const id = z.uuid('Invalid id');
const day = z.iso.date('Must be a date such as 2027-01-31');

/** Owed is for completed jobs, and upcoming for jobs that are not. */
export const PAY_STATES = ['owed', 'upcoming', 'paid'] as const;

const ownShape = {
  ...paginationShape,
  state: z.enum(PAY_STATES),
  /** The days it was paid on, both included. Only for what was paid. */
  from: day.optional(),
  to: day.optional(),
};
const inOrder = ({ from, to }: { from?: string | undefined; to?: string | undefined }) => !from || !to || from <= to;
const orderError = { error: 'to must not be before from', path: ['to'] };

export const listOwnPaySchema = z.strictObject(ownShape).refine(inOrder, orderError);
export const listPaySchema = z.strictObject({ ...ownShape, contractorId: id.optional() }).refine(inOrder, orderError);

/** Marks several as paid on a day, or with null as not paid. */
export const paidSchema = z.strictObject({ ids: z.array(id).min(1).max(500), paidOn: day.nullable() });

export type ListPayInput = z.output<typeof listPaySchema>;
