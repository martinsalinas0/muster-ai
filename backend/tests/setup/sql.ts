import { pool } from '../../src/db/pool.ts';

/** Inserts a row with raw SQL and returns its id. Test-only helper. */
export async function insertRow(table: string, values: Record<string, unknown>): Promise<string> {
  const cols = Object.keys(values);
  const params = cols.map((_, i) => `$${i + 1}`);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${params.join(', ')}) RETURNING id`,
    Object.values(values),
  );
  return rows[0]!.id;
}

/** Resolves to the Postgres error code the promise rejects with. */
export async function pgErrorCode(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (err) {
    return (err as { code?: string }).code;
  }
}
