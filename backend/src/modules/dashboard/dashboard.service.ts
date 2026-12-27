import type { AuthContext } from '../../auth/roles.ts';
import { scopeFor } from '../../auth/permissions.ts';
import { pool } from '../../db/pool.ts';
import { summarize } from '../invoices/invoices.repo.ts';
import { countNew } from '../work-requests/work-requests.repo.ts';
import * as repo from './dashboard.repo.ts';

/** The company at a glance. `money`, `newRequests`, and `papers` are there only for those who may see them. */
export async function get({ companyId, role }: AuthContext, timeZone: string) {
  const seesMoney = scopeFor(role, 'dashboard:read_money') !== null;
  const [counts, today, needsAttention, months, people, openCents, invoices, newRequests, papers] = await Promise.all([
    repo.countJobs(pool, companyId, timeZone),
    repo.listJobs(pool, companyId, timeZone, 'today'),
    repo.listJobs(pool, companyId, timeZone, 'needsAttention'),
    repo.listMonths(pool, companyId, timeZone),
    repo.countPeople(pool, companyId, timeZone),
    seesMoney ? repo.sumOpenCents(pool, companyId) : null,
    seesMoney ? summarize(pool, companyId, timeZone) : null,
    scopeFor(role, 'work_requests:manage') ? countNew(pool, companyId) : null,
    scopeFor(role, 'contractor_papers:read') === 'all' ? repo.expiringPapers(pool, companyId, timeZone) : null,
  ]);
  const thisMonth = months.at(-1)!;
  return {
    counts,
    today,
    needsAttention,
    people,
    completed: months.map(({ month, completedJobs }) => ({ month, jobs: completedJobs })),
    ...(newRequests !== null && { newRequests }),
    ...(papers !== null && { papers }),
    ...(seesMoney && {
      money: {
        invoices,
        openCents,
        averageCents: thisMonth.pricedJobs ? Math.round(thisMonth.completedCents / thisMonth.pricedJobs) : null,
        completed: months.map(({ month, completedCents }) => ({ month, cents: completedCents })),
      },
    }),
  };
}
