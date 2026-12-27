import { z } from 'zod';

export const searchSchema = z.strictObject({ search: z.string().trim().min(2).max(200) });
