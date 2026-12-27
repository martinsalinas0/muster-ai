import { z } from 'zod';
import { personName } from '../../lib/names.ts';
import { booleanQuery, paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText } from '../../lib/validation.ts';
import { emailSchema, passwordSchema } from '../auth/auth.schemas.ts';

const fields = {
  ...personName,
  phone: optionalText(50),
  jobTitle: optionalText(100),
};

// Every employee has a login (role employee), so email and password are required.
export const createEmployeeSchema = z.strictObject({
  ...fields,
  email: emailSchema,
  password: passwordSchema,
});

export const updateEmployeeSchema = z
  .strictObject({
    ...fields,
    firstName: personName.firstName.optional(),
    lastName: personName.lastName.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

export const listEmployeesSchema = z.strictObject({
  ...paginationShape,
  search: z.string().trim().min(1).max(200).optional(),
  isActive: booleanQuery.optional(),
});

export const setRoleSchema = z.strictObject({ role: z.enum(['employee', 'admin']) });

export type CreateEmployeeInput = z.output<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.output<typeof updateEmployeeSchema>;
export type ListEmployeesInput = z.output<typeof listEmployeesSchema>;
