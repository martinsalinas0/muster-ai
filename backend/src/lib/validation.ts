import { z } from 'zod';
import { validationError } from './errors.ts';

/** Parses input with a Zod schema and throws a 400 VALIDATION_ERROR on failure. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw validationError(
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

export const idParams = z.strictObject({ id: z.uuid('Invalid id') });

/** Optional text field: trimmed, empty string becomes null, null clears it. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => (s === '' ? null : s))
    .nullable()
    .optional();

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) => (s === '' ? null : s))
  .pipe(z.email('Invalid email address').max(254).nullable())
  .nullable()
  .optional();

export const requiredName = z.string().trim().min(1, 'Required').max(200);

/** Rejects an update body with no fields. */
export const nonEmpty = <T extends Record<string, unknown>>(v: T) =>
  Object.values(v).some((x) => x !== undefined);
