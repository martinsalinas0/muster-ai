import { z } from 'zod';
import { personName } from '../../lib/names.ts';
import { requiredName } from '../../lib/validation.ts';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Invalid email address').max(254));

// bcrypt only uses the first 72 bytes, so longer passwords are rejected.
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine((p) => Buffer.byteLength(p, 'utf8') <= 72, 'Password must be at most 72 bytes');

export const registerSchema = z.strictObject({
  /** From the link in an invitation, which also decides the email. */
  token: z.string().min(1, 'Required').max(200),
  companyName: requiredName,
  ...personName,
  password: passwordSchema,
});

// Do not enforce password rules on an existing password; just bound the size.
const existingPassword = z.string().min(1, 'Required').max(1000);

export const loginSchema = z.strictObject({ email: emailSchema, password: existingPassword });

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });

export const resetPasswordSchema = z.strictObject({
  token: z.string().min(1, 'Required').max(200),
  password: passwordSchema,
});

export const changePasswordSchema = z.strictObject({ currentPassword: existingPassword, newPassword: passwordSchema });

/** Renames the caller. */
export const renameSchema = z.strictObject(personName);

export const confirmEmailSchema = z.strictObject({
  token: z.string().min(1, 'Required').max(200),
  password: existingPassword,
});

export const changeEmailSchema = z.strictObject({ currentPassword: existingPassword, email: emailSchema });
