/**
 * Builds the SET clause of an UPDATE from a whitelist of camelCase field ->
 * column names. Only keys present in `input` (including explicit nulls) are
 * set. Placeholders start at `firstParam`.
 */
export function buildSet(
  columns: Record<string, string>,
  input: Record<string, unknown>,
  firstParam: number,
): { clause: string; values: unknown[] } {
  const parts: string[] = [];
  const values: unknown[] = [];
  for (const [field, column] of Object.entries(columns)) {
    if (Object.hasOwn(input, field) && input[field] !== undefined) {
      values.push(input[field]);
      parts.push(`${column} = $${firstParam + values.length - 1}`);
    }
  }
  return { clause: parts.join(', '), values };
}
