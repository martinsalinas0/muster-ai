import { z } from 'zod';
import { timeZoneQuery } from '../../lib/validation.ts';

export const dashboardSchema = z.strictObject({ timeZone: timeZoneQuery });
