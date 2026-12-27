import { z } from 'zod';
import { nonEmpty } from '../../lib/validation.ts';

export const roleParams = z.strictObject({ role: z.enum(['employee', 'contractor']) });

const shared = {
  phone: z.boolean().optional(),
  email: z.boolean().optional(),
  address: z.boolean().optional(),
};

/** What can be switched for each role. Contractors never see notes, so theirs has none. */
export const updateAccessSchemas = {
  employee: z.strictObject({ ...shared, notes: z.boolean().optional() }).refine(nonEmpty, 'At least one field is required'),
  contractor: z.strictObject(shared).refine(nonEmpty, 'At least one field is required'),
};
