import { describe, expect, it } from 'vitest';
import { pool, withTransaction } from '../src/db/pool.ts';
import { assertSeedAllowed, seedDatabase, truncateAll } from '../src/db/seed.ts';

describe('seed', () => {
  it('refuses to run in production', () => {
    expect(() => assertSeedAllowed('production')).toThrow(/production/);
    expect(() => assertSeedAllowed('development')).not.toThrow();
  });

  it('creates two companies whose data never crosses tenants', async () => {
    await truncateAll(pool);
    const summary = await withTransaction((c) => seedDatabase(c, 'not-a-real-hash'));
    expect(summary.companies).toHaveLength(2);

    const counts = await pool.query(`
      SELECT c.name,
        (SELECT count(*)::int FROM users u WHERE u.company_id = c.id AND u.role = 'owner') AS owners,
        (SELECT count(*)::int FROM employees e WHERE e.company_id = c.id) AS employees,
        (SELECT count(*)::int FROM contractors k WHERE k.company_id = c.id) AS contractors,
        (SELECT count(*)::int FROM customers cu WHERE cu.company_id = c.id) AS customers,
        (SELECT count(DISTINCT j.status)::int FROM jobs j WHERE j.company_id = c.id) AS statuses,
        (SELECT count(*)::int FROM job_notes n WHERE n.company_id = c.id) AS notes,
        (SELECT count(*)::int FROM invoices i WHERE i.company_id = c.id) AS invoices,
        (SELECT count(*)::int FROM quotes q WHERE q.company_id = c.id) AS quotes,
        (SELECT count(*)::int FROM work_requests r WHERE r.company_id = c.id) AS requests,
        (SELECT count(*)::int FROM equipment q WHERE q.company_id = c.id) AS equipment,
        (SELECT count(*)::int FROM checklists q WHERE q.company_id = c.id) AS checklists,
        (SELECT count(*)::int FROM contractor_papers q WHERE q.company_id = c.id) AS papers
      FROM companies c ORDER BY c.name`);
    for (const row of counts.rows) {
      expect(row).toMatchObject({ owners: 1, employees: 3, contractors: 3, customers: 6, statuses: 5, invoices: 2, quotes: 1, requests: 1, equipment: 1, checklists: 1, papers: 2 });
      expect(row.notes).toBeGreaterThan(0);
    }

    const cross = await pool.query(`
      SELECT count(*)::int AS n FROM jobs j
      LEFT JOIN customers cu ON cu.id = j.customer_id
      LEFT JOIN contractors k ON k.id = j.contractor_id
      LEFT JOIN employees e ON e.id = j.assigned_employee_id
      WHERE cu.company_id <> j.company_id
         OR (j.contractor_id IS NOT NULL AND k.company_id <> j.company_id)
         OR (j.assigned_employee_id IS NOT NULL AND e.company_id <> j.company_id)`);
    expect(cross.rows[0].n).toBe(0);

    await truncateAll(pool);
  });
});
