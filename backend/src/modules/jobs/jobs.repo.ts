import type { Queryable } from '../../db/pool.ts';
import { addressText, placeLabel } from '../../lib/addresses.ts';
import { tenantQuery } from '../../db/tenant.ts';
import { nameSearch } from '../../lib/names.ts';
import { likePattern, offsetOf } from '../../lib/pagination.ts';
import { buildSet } from '../../lib/sql.ts';
import { copySupplies } from '../supplies/supplies.repo.ts';
import { copySteps } from '../checklists/checklists.repo.ts';
import { copyLinks } from '../equipment/equipment.repo.ts';
import { jobViews } from './jobs.views.ts';
import type { CrewMember, JobStatus, ListJobsInput, Repeat, UpdateJobInput } from './jobs.schemas.ts';

interface JobRow {
  id: string;
  customer_id: string;
  contractor_id: string | null;
  assigned_employee_id: string | null;
  crew: CrewMember[];
  title: string;
  description: string | null;
  status: JobStatus;
  scheduled_start: Date | null;
  scheduled_end: Date | null;
  place_id: string | null;
  place: JobPlace | null;
  service_address: string | null;
  amount_cents: number | null;
  completed_at: Date | null;
  repeat_every: number | null;
  repeat_unit: Repeat['unit'] | null;
  repeat_time_zone: string | null;
  next_job_id: string | null;
  callback_of: string | null;
  callback_of_title: string | null;
  visit_emailed_at: Date | null;
  visit_emailed_start: Date | null;
  visit_emailed_end: Date | null;
  on_the_way_emailed_at: Date | null;
  report_emailed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** What the job's page says of the place, besides the address, which is the job's own. */
export interface JobPlace {
  label: string;
  isMain: boolean;
  contactName: string | null;
  contactPhone: string | null;
  entryNote: string | null;
}

export interface Job {
  id: string;
  customerId: string;
  /** The main ones. */
  contractorId: string | null;
  assignedEmployeeId: string | null;
  /** Everyone else on the job. */
  crew: CrewMember[];
  title: string;
  description: string | null;
  status: JobStatus;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  placeId: string | null;
  place: JobPlace | null;
  serviceAddress: string | null;
  amountCents: number | null;
  completedAt: Date | null;
  repeat: Repeat | null;
  /** The visit after this one, once this one is over. */
  nextJobId: string | null;
  /** The earlier job that this return visit puts right. */
  callbackOfId: string | null;
  callbackOfTitle: string | null;
  /** When the customer was last emailed about the visit, and the times that email gave. */
  visitEmailedAt: Date | null;
  visitEmailedStart: Date | null;
  visitEmailedEnd: Date | null;
  onTheWayEmailedAt: Date | null;
  /** When the customer was last sent the report of what was done. */
  reportEmailedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const COLUMNS = `id, customer_id, contractor_id, assigned_employee_id, title, description, status,
  scheduled_start, scheduled_end, service_address, amount_cents, completed_at, place_id,
  repeat_every, repeat_unit, repeat_time_zone, next_job_id, callback_of,
  visit_emailed_at, visit_emailed_start, visit_emailed_end, on_the_way_emailed_at, report_emailed_at, created_at, updated_at,
  (SELECT COALESCE(json_agg(json_build_object('kind', CASE WHEN w.employee_id IS NULL THEN 'contractor' ELSE 'employee' END,
      'id', COALESCE(w.employee_id, w.contractor_id)) ORDER BY w.position), '[]')
   FROM job_crew w WHERE w.company_id = jobs.company_id AND w.job_id = jobs.id) AS crew,
  (SELECT json_build_object('label', ${placeLabel('p')}, 'isMain', p.is_main,
      'contactName', p.contact_name, 'contactPhone', p.contact_phone, 'entryNote', p.entry_note)
   FROM customer_places p WHERE p.company_id = jobs.company_id AND p.id = jobs.place_id) AS place,
  (SELECT o.title FROM jobs o WHERE o.company_id = jobs.company_id AND o.id = jobs.callback_of) AS callback_of_title`;

const UPDATABLE: Record<string, string> = {
  customerId: 'customer_id',
  contractorId: 'contractor_id',
  assignedEmployeeId: 'assigned_employee_id',
  title: 'title',
  description: 'description',
  status: 'status',
  scheduledStart: 'scheduled_start',
  scheduledEnd: 'scheduled_end',
  placeId: 'place_id',
  callbackOfId: 'callback_of',
  serviceAddress: 'service_address',
  amountCents: 'amount_cents',
  completedAt: 'completed_at',
  repeatEvery: 'repeat_every',
  repeatUnit: 'repeat_unit',
  repeatTimeZone: 'repeat_time_zone',
  visitEmailedAt: 'visit_emailed_at',
  visitEmailedStart: 'visit_emailed_start',
  visitEmailedEnd: 'visit_emailed_end',
  onTheWayEmailedAt: 'on_the_way_emailed_at',
  reportEmailedAt: 'report_emailed_at',
  reportTokenHash: 'report_token_hash',
};

const repeatColumns = (repeat: Repeat | null) => ({
  repeatEvery: repeat?.every ?? null,
  repeatUnit: repeat?.unit ?? null,
  repeatTimeZone: repeat?.timeZone ?? null,
});

/** Foreign keys on jobs and their crew, by the request field they guard. */
export const REFERENCE_CONSTRAINTS = {
  jobs_company_id_customer_id_fkey: 'customerId',
  jobs_company_id_contractor_id_fkey: 'contractorId',
  jobs_company_id_assigned_employee_id_fkey: 'assignedEmployeeId',
  jobs_place_fkey: 'placeId',
  jobs_callback_fkey: 'callbackOfId',
  job_crew_employee_fkey: 'crew',
  job_crew_contractor_fkey: 'crew',
} as const;

const toJob = (r: JobRow): Job => ({
  id: r.id,
  customerId: r.customer_id,
  contractorId: r.contractor_id,
  assignedEmployeeId: r.assigned_employee_id,
  crew: r.crew,
  title: r.title,
  description: r.description,
  status: r.status,
  scheduledStart: r.scheduled_start,
  scheduledEnd: r.scheduled_end,
  placeId: r.place_id,
  place: r.place,
  serviceAddress: r.service_address,
  amountCents: r.amount_cents,
  completedAt: r.completed_at,
  repeat:
    r.repeat_every && r.repeat_unit && r.repeat_time_zone
      ? { every: r.repeat_every, unit: r.repeat_unit, timeZone: r.repeat_time_zone }
      : null,
  nextJobId: r.next_job_id,
  callbackOfId: r.callback_of,
  callbackOfTitle: r.callback_of_title,
  visitEmailedAt: r.visit_emailed_at,
  visitEmailedStart: r.visit_emailed_start,
  visitEmailedEnd: r.visit_emailed_end,
  onTheWayEmailedAt: r.on_the_way_emailed_at,
  reportEmailedAt: r.report_emailed_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

type Emailed = Pick<Job, 'visitEmailedAt' | 'visitEmailedStart' | 'visitEmailedEnd' | 'onTheWayEmailedAt'>;

/** Ends the link to a job's report. */
export const NO_REPORT = { reportTokenHash: null, reportEmailedAt: null } as const;

export const NEVER_EMAILED: Emailed = {
  visitEmailedAt: null,
  visitEmailedStart: null,
  visitEmailedEnd: null,
  onTheWayEmailedAt: null,
};

/** Restricts a query to jobs of the caller's own customer or contractor record. */
export type Visibility = { own?: { as: 'customer' | 'contractor'; userId: string } };

/** Whether someone is on the job, as the main one or in the crew. */
const isOn = (kind: CrewMember['kind'], id: string) =>
  `(jobs.${kind === 'employee' ? 'assigned_employee_id' : 'contractor_id'} = ${id}
    OR jobs.id IN (SELECT w.job_id FROM job_crew w WHERE w.company_id = $1 AND w.${kind}_id = ${id}))`;

const ownFilter = (as: 'customer' | 'contractor', param: string) =>
  as === 'customer'
    ? `customer_id IN (SELECT id FROM customers WHERE company_id = $1 AND user_id = ${param})`
    : `EXISTS (SELECT 1 FROM contractors k WHERE k.company_id = $1 AND k.user_id = ${param} AND ${isOn('contractor', 'k.id')})`;

export async function list(
  db: Queryable,
  companyId: string,
  q: ListJobsInput,
  vis: Visibility,
): Promise<{ items: Job[]; total: number }> {
  const where = ['company_id = $1'];
  const params: unknown[] = [];
  const add = (value: unknown, sql: (param: string) => string) => {
    params.push(value);
    where.push(sql(`$${params.length + 1}`));
  };
  const { own } = vis;
  if (own) add(own.userId, (p) => ownFilter(own.as, p));
  if (q.status) add(q.status, (p) => `status = ${p}`);
  if (q.customerId) add(q.customerId, (p) => `customer_id = ${p}`);
  if (q.contractorId) add(q.contractorId, (p) => isOn('contractor', p));
  if (q.assignedEmployeeId) add(q.assignedEmployeeId, (p) => isOn('employee', p));
  if (q.placeId) add(q.placeId, (p) => `place_id = ${p}`);
  if (q.callbackOfId) add(q.callbackOfId, (p) => `callback_of = ${p}`);
  if (q.view) {
    const { view } = q;
    // Not every view needs the time zone, and an unused parameter has no type.
    if (view === 'unassigned' || view === 'problems' || view === 'open') where.push(jobViews('jobs', '')[view]);
    else add(q.timeZone, (p) => jobViews('jobs', p)[view]);
  }
  if (q.equipmentId) {
    add(q.equipmentId, (p) => `id IN (SELECT job_id FROM job_equipment WHERE company_id = $1 AND equipment_id = ${p})`);
  }
  if (q.search) {
    // A contractor knows only the name shown of a customer, so theirs must not search the contact person.
    const byCustomer = (p: string) =>
      own ? '' : ` OR customer_id IN (SELECT id FROM customers WHERE company_id = $1 AND ${nameSearch()} ILIKE ${p})`;
    add(likePattern(q.search), (p) => `(title ILIKE ${p} OR service_address ILIKE ${p}${byCustomer(p)})`);
  }
  // A job with only one of its two times counts as being at that time.
  if (q.scheduledFrom) add(q.scheduledFrom, (p) => `COALESCE(scheduled_end, scheduled_start) >= ${p}`);
  if (q.scheduledTo) add(q.scheduledTo, (p) => `COALESCE(scheduled_start, scheduled_end) < ${p}`);
  if (q.day) {
    const { day } = q;
    add(q.timeZone, (zone) => {
      params.push(day);
      const start = (plus: number) => `(($${params.length + 1}::date + ${plus})::timestamp AT TIME ZONE ${zone}::text)`;
      return `(COALESCE(scheduled_end, scheduled_start) >= ${start(0)} AND COALESCE(scheduled_start, scheduled_end) < ${start(1)})`;
    });
  }
  const whereSql = where.join(' AND ');
  const byTime = q.day || q.scheduledFrom || q.scheduledTo || q.view === 'today' || q.view === 'late';

  const total = (
    await tenantQuery<{ n: number }>(db, companyId, `SELECT count(*)::int AS n FROM jobs WHERE ${whereSql}`, params)
  ).rows[0]!.n;

  const limitIdx = params.length + 2;
  const { rows } = await tenantQuery<JobRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM jobs WHERE ${whereSql}
     ORDER BY ${byTime ? 'COALESCE(scheduled_start, scheduled_end), id' : 'created_at DESC, id DESC'}
     LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
    [...params, q.pageSize, offsetOf(q)],
  );
  return { items: rows.map(toJob), total };
}

export async function findById(
  db: Queryable,
  companyId: string,
  id: string,
  vis: Visibility = {},
  options: { forUpdate?: boolean } = {},
): Promise<Job | undefined> {
  const params: unknown[] = [id];
  let extra = '';
  if (vis.own) {
    params.push(vis.own.userId);
    extra = ` AND ${ownFilter(vis.own.as, '$3')}`;
  }
  const { rows } = await tenantQuery<JobRow>(
    db,
    companyId,
    `SELECT ${COLUMNS} FROM jobs WHERE company_id = $1 AND id = $2${extra}${options.forUpdate ? ' FOR UPDATE' : ''}`,
    params,
  );
  return rows[0] ? toJob(rows[0]) : undefined;
}

export async function insert(
  db: Queryable,
  companyId: string,
  j: Omit<Job, 'id' | 'createdAt' | 'updatedAt' | 'nextJobId' | 'crew' | 'place' | 'callbackOfTitle' | 'reportEmailedAt' | keyof Emailed>,
): Promise<Job> {
  const { rows } = await tenantQuery<JobRow>(
    db,
    companyId,
    `INSERT INTO jobs
       (company_id, customer_id, contractor_id, assigned_employee_id, title, description, status,
        scheduled_start, scheduled_end, service_address, amount_cents, completed_at,
        repeat_every, repeat_unit, repeat_time_zone, place_id, callback_of)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
     RETURNING ${COLUMNS}`,
    [
      j.customerId,
      j.contractorId,
      j.assignedEmployeeId,
      j.title,
      j.description,
      j.status,
      j.scheduledStart,
      j.scheduledEnd,
      j.serviceAddress,
      j.amountCents,
      j.completedAt,
      ...Object.values(repeatColumns(j.repeat)),
      j.placeId,
      j.callbackOfId,
    ],
  );
  return toJob(rows[0]!);
}

/** Whether other jobs came back to put this one right. */
export async function hasCallbacks(db: Queryable, companyId: string, id: string): Promise<boolean> {
  const sql = 'SELECT 1 FROM jobs WHERE company_id = $1 AND callback_of = $2 LIMIT 1';
  return (await tenantQuery(db, companyId, sql, [id])).rowCount === 1;
}

/** Replaces everyone in the crew. Run it before `update`, which returns the job with its crew. */
export async function setCrew(db: Queryable, companyId: string, jobId: string, crew: readonly CrewMember[]): Promise<void> {
  await tenantQuery(db, companyId, 'DELETE FROM job_crew WHERE company_id = $1 AND job_id = $2', [jobId]);
  if (crew.length === 0) return;
  const ids = (kind: CrewMember['kind']) => crew.map((member) => (member.kind === kind ? member.id : null));
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_crew (company_id, job_id, employee_id, contractor_id, position)
     SELECT $1, $2, m.employee_id, m.contractor_id, m.position
     FROM unnest($3::uuid[], $4::uuid[]) WITH ORDINALITY AS m (employee_id, contractor_id, position)`,
    [jobId, ids('employee'), ids('contractor')],
  );
}

/** Changes the job itself; the crew has `setCrew`. */
export async function update(
  db: Queryable,
  companyId: string,
  id: string,
  input: UpdateJobInput & Partial<Pick<Job, 'completedAt'> & Emailed & typeof NO_REPORT>,
): Promise<Job | undefined> {
  const { repeat, crew: _, ...fields } = input;
  const changes = { ...fields, ...(repeat !== undefined && repeatColumns(repeat)) };
  const { clause, values } = buildSet(UPDATABLE, changes, 3);
  const { rows } = await tenantQuery<JobRow>(
    db,
    companyId,
    `UPDATE jobs SET ${clause || 'updated_at = now()'} WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [id, ...values],
  );
  return rows[0] ? toJob(rows[0]) : undefined;
}

// Enough to find a coming date for a weekly job that was left open for years.
const MAX_STEPS = 1000;

/**
 * Creates the visit after a repeating job: the same work for the same people,
 * at the first coming date in its rhythm, counted from the job's own start. A
 * visit on the 31st therefore moves to the last day of a shorter month and stays
 * on that day. Anyone deactivated is left out. Returns the job as it is then, or undefined if there was nothing to do.
 */
export async function createNext(db: Queryable, companyId: string, id: string): Promise<Job | undefined> {
  const next = await tenantQuery<{ id: string }>(
    db,
    companyId,
    `INSERT INTO jobs
       (company_id, customer_id, contractor_id, assigned_employee_id, title, description, status,
        scheduled_start, scheduled_end, service_address, amount_cents, repeat_every, repeat_unit, repeat_time_zone, place_id)
     SELECT j.company_id, j.customer_id,
        (SELECT k.id FROM contractors k WHERE k.company_id = $1 AND k.id = j.contractor_id AND k.is_active),
        (SELECT e.id FROM employees e WHERE e.company_id = $1 AND e.id = j.assigned_employee_id AND e.is_active),
        j.title, j.description, 'scheduled',
        n.start, n.start + (j.scheduled_end - j.scheduled_start), j.service_address, j.amount_cents,
        j.repeat_every, j.repeat_unit, j.repeat_time_zone, j.place_id
     FROM jobs j
     CROSS JOIN LATERAL (
       SELECT s.start
       FROM generate_series(1, ${MAX_STEPS}) AS step
       CROSS JOIN LATERAL (
         SELECT ((j.scheduled_start AT TIME ZONE j.repeat_time_zone)
           + step * j.repeat_every * ('1 ' || j.repeat_unit)::interval) AT TIME ZONE j.repeat_time_zone AS start
       ) s
       WHERE s.start > now()
       ORDER BY step LIMIT 1
     ) n
     WHERE j.company_id = $1 AND j.id = $2 AND j.repeat_every IS NOT NULL AND j.next_job_id IS NULL
     RETURNING id`,
    [id],
  );
  const nextId = next.rows[0]?.id;
  if (!nextId) return undefined;
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_profile_photos (company_id, job_id, photo_id)
     SELECT company_id, $3::uuid, photo_id FROM job_profile_photos WHERE company_id = $1 AND job_id = $2`,
    [id, nextId],
  );
  await tenantQuery(
    db,
    companyId,
    `INSERT INTO job_crew (company_id, job_id, employee_id, contractor_id, position)
     SELECT w.company_id, $3::uuid, w.employee_id, w.contractor_id, w.position
     FROM job_crew w
     LEFT JOIN employees e ON e.company_id = w.company_id AND e.id = w.employee_id
     LEFT JOIN contractors k ON k.company_id = w.company_id AND k.id = w.contractor_id
     WHERE w.company_id = $1 AND w.job_id = $2 AND COALESCE(e.is_active, k.is_active)`,
    [id, nextId],
  );
  await copySteps(db, companyId, id, nextId);
  await copySupplies(db, companyId, id, nextId);
  await copyLinks(db, companyId, id, nextId);
  const { rows } = await tenantQuery<JobRow>(
    db,
    companyId,
    `UPDATE jobs SET next_job_id = $3 WHERE company_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
    [id, nextId],
  );
  return toJob(rows[0]!);
}

export interface PersonOnJob {
  id: string;
  name: string;
  /** Only read for customers. */
  phone: string | null;
  email: string | null;
  address: string | null;
}

/** The customers, contractors, and employees on the given jobs, by id. */
export async function findPeople(
  db: Queryable,
  companyId: string,
  jobs: readonly Job[],
): Promise<ReadonlyMap<string, PersonOnJob>> {
  if (jobs.length === 0) return new Map();
  const ids = (pick: (j: Job) => (string | null)[]) => [...new Set(jobs.flatMap(pick).filter((id) => id !== null))];
  const crew = (j: Job, kind: CrewMember['kind']) => j.crew.filter((member) => member.kind === kind).map(({ id }) => id);
  const { rows } = await tenantQuery<PersonOnJob>(
    db,
    companyId,
    `SELECT id, name, phone, email,
            ${addressText('customers')} AS address
     FROM customers WHERE company_id = $1 AND id = ANY($2::uuid[])
     UNION ALL
     SELECT id, name, NULL, NULL, NULL FROM contractors WHERE company_id = $1 AND id = ANY($3::uuid[])
     UNION ALL
     SELECT id, name, NULL, NULL, NULL FROM employees WHERE company_id = $1 AND id = ANY($4::uuid[])`,
    [
      ids((j) => [j.customerId]),
      ids((j) => [j.contractorId, ...crew(j, 'contractor')]),
      ids((j) => [j.assignedEmployeeId, ...crew(j, 'employee')]),
    ],
  );
  return new Map(rows.map((r) => [r.id, r]));
}

/** Deletes the job and its notes. Returns false if it does not exist. */
export async function remove(db: Queryable, companyId: string, id: string): Promise<boolean> {
  const result = await tenantQuery(db, companyId, 'DELETE FROM jobs WHERE company_id = $1 AND id = $2', [id]);
  return result.rowCount === 1;
}
