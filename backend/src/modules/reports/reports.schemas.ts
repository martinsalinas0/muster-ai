import type { z } from 'zod';
import { timeZoneQuery } from '../../lib/validation.ts';
import { rangeSchema } from '../exports/exports.schemas.ts';

/** Both days are included, in the caller's time zone. */
export const profitSchema = rangeSchema.safeExtend({ timeZone: timeZoneQuery });
export type ProfitInput = z.output<typeof profitSchema>;
