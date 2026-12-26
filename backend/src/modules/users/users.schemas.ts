import { z } from 'zod';
import { emailSchema, passwordSchema } from '../auth/auth.schemas.ts';

export const setEmailSchema = z.strictObject({ email: emailSchema });
/** The login given to a customer or contractor, on creation or later. */
export const accountSchema = z.strictObject({ email: emailSchema, password: passwordSchema });
export const setPasswordSchema = z.strictObject({ password: passwordSchema });

export type AccountInput = z.output<typeof accountSchema>;
