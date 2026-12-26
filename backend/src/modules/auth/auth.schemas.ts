import { z } from 'zod';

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

const nameSchema = z.string().trim().min(1, 'Required').max(200);

export const registerSchema = z.strictObject({
  companyName: nameSchema,
  name: nameSchema,
  email: emailSchema,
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

/** Renames the caller, or their company. */
export const renameSchema = z.strictObject({ name: nameSchema });

export const changeEmailSchema = z.strictObject({ currentPassword: existingPassword, email: emailSchema });
