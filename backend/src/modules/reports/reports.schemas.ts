import { z } from 'zod';
import { timeZoneQuery } from '../../lib/validation.ts';
import { rangeSchema } from '../exports/exports.schemas.ts';

/** Both days are included, in the caller's time zone. */
export const zonedRangeSchema = rangeSchema.safeExtend({ timeZone: timeZoneQuery });
export type ZonedRange = z.output<typeof zonedRangeSchema>;

/** The time zone decides what is late today. */
export const owedSchema = z.strictObject({ timeZone: timeZoneQuery });
