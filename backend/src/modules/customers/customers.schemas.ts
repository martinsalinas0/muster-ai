import { z } from 'zod';
import { checkNamed, personOrBusiness } from '../../lib/names.ts';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalEmail, optionalText } from '../../lib/validation.ts';
import { accountSchema } from '../users/users.schemas.ts';

const fields = {
  ...personOrBusiness,
  email: optionalEmail,
  phone: optionalText(50),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  state: optionalText(100),
  postalCode: optionalText(20),
  notes: optionalText(5000),
};

export const createCustomerSchema = z
  .strictObject({
    ...fields,
    // Optional login for the customer portal (role customer).
    account: accountSchema.optional(),
  })
  .superRefine(checkNamed);

export const updateCustomerSchema = z.strictObject(fields).refine(nonEmpty, 'At least one field is required');

export const listCustomersSchema = z.strictObject({
  ...paginationShape,
  search: z.string().trim().min(1).max(200).optional(),
});

export type CreateCustomerInput = z.output<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.output<typeof updateCustomerSchema>;
export type ListCustomersInput = z.output<typeof listCustomersSchema>;
