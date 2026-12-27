'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { CompanyRequestBadge } from '@/components/company-request-badge';
import { Problem, Waiting } from '@/components/gate';
import { Pager, filterClass } from '@/components/list';
import { Button, Field, FormError, Notice, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import {
  COMPANY_STATUSES,
  companyRequestsHref,
  companyStatusNames,
  readCompanyFilters,
  type CompanyRequest,
  type CompanyStatus,
} from '@/lib/company-requests';
import { formatTime, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

export function CompanyRequestsList() {
  const router = useRouter();
  const filters = readCompanyFilters(useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<CompanyRequest>>(companyRequestsHref(filters));
  const [inviting, setInviting] = useState(false);
  const [invited, setInvited] = useState<string | null>(null);
  return (
    <>
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-4xl">Company requests</h1>
        {!inviting && (
          <Button
            inline
            onClick={() => {
              setInvited(null);
              setInviting(true);
            }}
          >
            Invite a company
          </Button>
        )}
      </div>
      <p className="mt-2 text-lg text-stone-600">Companies that want to use Muster. Only you see this page.</p>
      {inviting && (
        <InviteForm
          onCancel={() => setInviting(false)}
          onSent={(email) => {
            setInviting(false);
            setInvited(email);
            reload();
          }}
        />
      )}
      {invited && (
        <div className="mt-6">
          <Notice>Invitation sent to {invited}. The link works once, for 7 days.</Notice>
        </div>
      )}
      <select
        aria-label="Status"
        value={filters.status}
        onChange={(e) => router.push(companyRequestsHref({ status: e.target.value as CompanyStatus | '' }))}
        className={`mt-6 w-full sm:w-60 ${filterClass}`}
      >
        <option value="">All statuses</option>
        {COMPANY_STATUSES.map((s) => (
          <option key={s} value={s}>
            {companyStatusNames[s]}
          </option>
        ))}
      </select>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.pagination.total === 0 ? (
        <p role="status" className="mt-8 border-l-4 border-stone-300 px-4 py-2 text-lg">
          {filters.status ? (
            <>
              No requests match.{' '}
              <Link href="/company-requests" className={linkClass}>
                Show all requests
              </Link>
            </>
          ) : (
            'No requests yet. They appear here when a company asks for access.'
          )}
        </p>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          <ul className="mt-6 border-t-2 border-charcoal">
            {data.items.map((request) => (
              <li key={request.id} className="border-b border-stone-300">
                <Link
                  href={`/company-requests/${request.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:px-3"
                >
                  <span className="text-lg font-semibold break-words">{request.companyName ?? request.email}</span>
                  <span>
                    <CompanyRequestBadge request={request} />
                  </span>
                  <span className="col-span-2 break-words">
                    {request.fromForm ? `${request.firstName} ${request.lastName}, ${request.email}` : 'Invited by you'}
                  </span>
                  <span className="col-span-2 text-stone-600">{formatTime(request.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager data={data} href={(page) => companyRequestsHref({ ...filters, page })} />
        </div>
      )}
    </>
  );
}

function InviteForm({ onSent, onCancel }: { onSent: (email: string) => void; onCancel: () => void }) {
  const form = useForm(async ({ email = '' }) => {
    onSent((await api.request<CompanyRequest>('POST', '/company-requests', { email })).email);
  });
  return (
    <form method="post" onSubmit={form.onSubmit} className="mt-6 max-w-xl space-y-4 border-l-4 border-stone-300 pl-4">
      <Field
        label="Owner's email"
        name="email"
        type="email"
        maxLength={254}
        required
        autoFocus
        autoComplete="off"
        hint="They get a link to set up their company, and will log in with this email."
        error={form.fields.email}
      />
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          Send invitation
        </Button>
        <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
