'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { StatusBadge } from '@/components/status-badge';
import { buttonClass } from '@/components/ui';
import {
  barWidths,
  dashboardPath,
  formatDollars,
  formatMonth,
  type Dashboard,
  type DashboardJob,
} from '@/lib/dashboard';
import { invoicesHref } from '@/lib/invoices';
import { formatSchedule, jobQuery, workersOf, type JobStatus } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { requestsHref } from '@/lib/work-requests';
import { useLoad } from '@/lib/use-load';

export function DashboardPage() {
  const { data, error, reload } = useLoad<Dashboard>(dashboardPath());
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl">Home</h1>
        <Link href="/jobs/new" className={buttonClass()}>
          New job
        </Link>
      </div>
      {error ? <Problem message={messageFor(error)} retry={reload} /> : data ? <Content data={data} /> : <Waiting />}
    </>
  );
}

const countInvoices = (n: number) => `${n} ${n === 1 ? 'invoice' : 'invoices'}`;
const jobsWith = (status: JobStatus) => `/jobs${jobQuery({ search: '', status, page: 1 })}`;

function Content({ data: { counts, today, needsAttention, people, completed, money, newRequests } }: { data: Dashboard }) {
  const [lastMonth, thisMonth] = completed.slice(-2);
  const [lastMoney, thisMoney] = money?.completed.slice(-2) ?? [];
  return (
    <div className="mt-6 space-y-10">
      <Section title="Jobs">
        <Tiles>
          {newRequests !== undefined && (
            <Tile label="New requests" value={newRequests} href={requestsHref({ status: 'new' })} alert={newRequests > 0} />
          )}
          <Tile label="Today" value={counts.today} />
          <Tile label="New" value={counts.new} href={jobsWith('new')} />
          <Tile label="Scheduled" value={counts.scheduled} href={jobsWith('scheduled')} />
          <Tile label="In progress" value={counts.inProgress} href={jobsWith('in_progress')} />
          <Tile label="Late" value={counts.late} note="Past the scheduled day" alert={counts.late > 0} />
          <Tile label="Not assigned" value={counts.unassigned} note="Nobody on the job" alert={counts.unassigned > 0} />
          <Tile
            label="Completed this month"
            value={thisMonth?.jobs ?? 0}
            note={`${lastMonth?.jobs ?? 0} last month`}
          />
        </Tiles>
      </Section>

      <div className="grid gap-10 md:grid-cols-2 md:gap-8">
        <Section title="Needs attention">
          <JobList jobs={needsAttention} total={counts.needsAttention} empty="Nothing is late or waiting for someone." />
        </Section>
        <Section title="Today's jobs">
          <JobList jobs={today} total={counts.today} empty="No jobs scheduled today." />
        </Section>
      </div>

      {money && (
        <Section title="Invoices">
          <Tiles>
            <Tile
              label="Past due"
              value={formatDollars(money.invoices.overdueCents)}
              note={countInvoices(money.invoices.overdueCount)}
              href={invoicesHref({ status: 'overdue' })}
              alert={money.invoices.overdueCount > 0}
            />
            <Tile
              label="Unpaid"
              value={formatDollars(money.invoices.unpaidCents)}
              note={`${countInvoices(money.invoices.unpaidCount)}, with past due`}
              href={invoicesHref({ status: 'sent' })}
            />
            <Tile label="Paid this month" value={formatDollars(money.invoices.paidThisMonthCents)} />
          </Tiles>
        </Section>
      )}

      {money && (
        <Section title="Job value" hint="Based on job prices, whether or not they were invoiced.">
          <Tiles>
            <Tile
              label="Completed this month"
              value={formatDollars(thisMoney?.cents ?? 0)}
              note={`${formatDollars(lastMoney?.cents ?? 0)} last month`}
            />
            <Tile
              label="Average job this month"
              value={money.averageCents === null ? 'None yet' : formatDollars(money.averageCents)}
              note="Completed jobs with a price"
            />
            <Tile label="Open jobs" value={formatDollars(money.openCents)} note="Priced, not finished yet" />
          </Tiles>
        </Section>
      )}

      {money ? (
        <Section title="Value of completed jobs by month">
          <Bars rows={money.completed.map(({ month, cents }) => ({ month, value: cents, text: formatDollars(cents) }))} />
        </Section>
      ) : (
        <Section title="Completed jobs by month">
          <Bars rows={completed.map(({ month, jobs }) => ({ month, value: jobs, text: String(jobs) }))} />
        </Section>
      )}

      <Section title="People">
        <Tiles>
          <Tile label="Customers" value={people.customers} note={`${people.newCustomers} new this month`} href="/customers" />
          <Tile label="Active employees" value={people.employees} href="/employees" />
          <Tile label="Active contractors" value={people.contractors} href="/contractors" />
        </Tiles>
      </Section>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h2 className="text-2xl">{title}</h2>
      {hint && <p className="text-stone-600">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Tiles = ({ children }: { children: ReactNode }) => (
  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{children}</ul>
);

interface TileProps {
  label: string;
  value: number | string;
  note?: string;
  href?: string;
  /** Stands out, because someone should act on it. */
  alert?: boolean;
}

function Tile({ label, value, note, href, alert }: TileProps) {
  const look = `flex h-full flex-col rounded-sm border-2 p-3 sm:p-4 ${alert ? 'border-brand bg-orange-50' : 'border-stone-300'}`;
  const content = (
    <>
      <span className="font-semibold">{label}</span>
      <span className="font-display text-3xl font-bold break-words sm:text-4xl">
        {typeof value === 'number' ? value.toLocaleString('en-US') : value}
      </span>
      {note && <span className="text-sm text-stone-600">{note}</span>}
    </>
  );
  return (
    <li className="min-w-0">
      {href ? (
        <Link
          href={href}
          className={`${look} hover:border-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700`}
        >
          {content}
        </Link>
      ) : (
        <div className={look}>{content}</div>
      )}
    </li>
  );
}

function JobList({ jobs, total, empty }: { jobs: DashboardJob[]; total: number; empty: string }) {
  if (jobs.length === 0) return <p className="border-l-4 border-stone-300 px-4 py-2 text-lg">{empty}</p>;
  return (
    <>
      <ul className="border-t-2 border-charcoal">
        {jobs.map((job) => (
          <li key={job.id} className="border-b border-stone-300">
            <Link
              href={`/jobs/${job.id}`}
              className="block px-1 py-3 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700"
            >
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 text-lg leading-snug font-semibold break-words">{job.title}</span>
                <StatusBadge status={job.status} />
              </span>
              <span className="block break-words text-stone-600">
                {job.customerName}, {workersOf(job) || 'not assigned'}
              </span>
              <span className="block">
                {formatSchedule(job.scheduledStart, null) ?? formatSchedule(null, job.scheduledEnd) ?? 'Not scheduled'}
                {job.isLate && <strong className="text-red-700"> (late)</strong>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {total > jobs.length && <p className="mt-3 text-stone-600">And {total - jobs.length} more.</p>}
    </>
  );
}

/** One bar per month. Every value is written out, so the bars are only decoration. */
function Bars({ rows }: { rows: { month: string; value: number; text: string }[] }) {
  const widths = barWidths(rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map(({ month, text }, i) => (
        <li key={month} className="grid grid-cols-[5rem_1fr_6rem] items-center gap-3">
          <span>{formatMonth(month)}</span>
          <span aria-hidden className="border-l-2 border-stone-300">
            <span className="block h-5 rounded-r-sm bg-brand" style={{ width: `${widths[i]}%` }} />
          </span>
          <span className="text-right font-semibold tabular-nums">{text}</span>
        </li>
      ))}
    </ul>
  );
}
