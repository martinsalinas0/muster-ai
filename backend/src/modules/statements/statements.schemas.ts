import { z } from 'zod';
import { timeZoneQuery } from '../../lib/validation.ts';
import { emailSchema } from '../auth/auth.schemas.ts';

/** The time zone decides what is past due today. */
export const statementSchema = z.strictObject({ timeZone: timeZoneQuery });
export const emailStatementSchema = z.strictObject({ email: emailSchema, timeZone: timeZoneQuery.unwrap() });
