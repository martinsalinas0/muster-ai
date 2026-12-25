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
