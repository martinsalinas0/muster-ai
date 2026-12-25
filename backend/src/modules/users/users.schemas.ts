import { z } from 'zod';
import { emailSchema, passwordSchema } from '../auth/auth.schemas.ts';

export const setEmailSchema = z.strictObject({ email: emailSchema });
export const setPasswordSchema = z.strictObject({ password: passwordSchema });
