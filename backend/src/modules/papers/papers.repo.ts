import type { Queryable } from '../../db/pool.ts';
import { tenantQuery } from '../../db/tenant.ts';
import type { FileType } from '../../lib/photo-storage.ts';
import { offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import type { ListPapersInput, PaperKind, UpdatePaperInput } from './papers.schemas.ts';

export interface Paper {
  id: string;
  kind: PaperKind;
  number: string | null;
  issuer: string | null;
  /** Dates without a time, such as 2027-01-31. */
  expiresOn: string | null;
  receivedOn: string | null;
  fileId: string | null;
  fileType: FileType | null;
  updatedByName: string;
  updatedAt: Date;
}

export interface StoredFile {
  id: string;
  type: FileType;
}

const COLUMNS = `id, kind, number, issuer, expires_on::text AS "expiresOn", received_on::text AS "receivedOn",
  file_id AS "fileId", file_type AS "fileType", updated_by_name AS "updatedByName", updated_at AS "updatedAt"`;

const UPDATABLE: Record<string, string> = {
  number: 'number',
  issuer: 'issuer',
  expiresOn: 'expires_on',
  receivedOn: 'received_on',
  fileId: 'file_id',
  fileType: 'file_type',
  updatedByName: 'updated_by_name',
};

/** Unique index behind the rule that a contractor has one W-9. */
export const ONE_W9_CONSTRAINT = 'contractor_papers_one_w9_key';

/** Whose papers: a contractor of the company, or the one with this login. */
export type Whose = { contractorId: string } | { userId: string };

const whoseFilter = (whose: Whose) =>
  'contractorId' in whose
    ? 'contractor_id = $2'
    : 'contractor_id IN (SELECT id FROM contractors WHERE company_id = $1 AND user_id = $2)';
const whoseId = (whose: Whose) => ('contractorId' in whose ? whose.contractorId : whose.userId);

export async function count(db: Queryable, companyId: string, whose: Whose): Promise<number> {
  const sql = `SELECT count(*)::int AS n FROM contractor_papers WHERE company_id = $1 AND ${whoseFilter(whose)}`;
  return (await tenantQuery<{ n: number }>(db, companyId, sql, [whoseId(whose)])).rows[0]!.n;
}

export async function list(db: Queryable, companyId: string, whose: Whose, q: ListPapersInput) {
  const { rows } = await tenantQuery<Paper>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM contractor_papers WHERE company_id = $1 AND ${whoseFilter(whose)}
     ORDER BY kind, expires_on NULLS LAST, created_at, id LIMIT $3 OFFSET $4`,
    [whoseId(whose), q.pageSize, offsetOf(q)],
  );
  return { items: rows, total: await count(db, companyId, whose) };
}

export async function findById(
  db: Queryable,
  companyId: string,
  whose: Whose,
  id: string,
  options: { forUpdate?: boolean } = {},
): Promise<Paper | undefined> {
  const { rows } = await tenantQuery<Paper>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM contractor_papers WHERE company_id = $1 AND ${whoseFilter(whose)} AND id = $3${
      options.forUpdate ? ' FOR UPDATE' : ''
    }`,
    [whoseId(whose), id],
  );
  return rows[0];
}

export async function insert(
  db: Queryable,
  companyId: string,
  contractorId: string,
  p: Pick<Paper, 'kind' | 'number' | 'issuer' | 'expiresOn' | 'receivedOn' | 'updatedByName'>,
): Promise<Paper> {
  const { rows } = await tenantQuery<Paper>(
    db,
    companyId,
    `INSERT INTO contractor_papers
       (company_id, contractor_id, kind, number, issuer, expires_on, received_on, updated_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLUMNS}`,
    [contractorId, p.kind, p.number, p.issuer, p.expiresOn, p.receivedOn, p.updatedByName],
  );
  return rows[0]!;
}

export type PaperChanges = UpdatePaperInput & Partial<Pick<Paper, 'fileId' | 'fileType'>>;

export async function update(
  db: Queryable,
  companyId: string,
  id: string,
  changes: PaperChanges & { updatedByName: string },
): Promise<Paper> {
  const { clause, values } = buildSet(UPDATABLE, changes, 3);
  const { rows } = await tenantQuery<Paper>(
    db,
    companyId,
    `UPDATE contractor_papers SET ${clause} WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [id, ...values],
  );
  return rows[0]!;
}

/** Deletes one paper, or all of a contractor's, and returns the copies to remove from storage. */
export async function remove(db: Queryable, companyId: string, contractorId: string, id: string | null) {
  const { rows } = await tenantQuery<{ id: string | null; type: FileType | null }>(
    db,
    companyId,
    `DELETE FROM contractor_papers
      WHERE company_id = $1 AND contractor_id = $2 AND ($3::uuid IS NULL OR id = $3)
      RETURNING file_id AS id, file_type AS type`,
    [contractorId, id],
  );
  return { count: rows.length, files: rows.filter((row): row is StoredFile => row.id !== null) };
}
