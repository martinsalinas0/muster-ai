'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { ExpiryBadges } from '@/components/expiry-badge';
import { Problem, UserOnly, Waiting, isManager } from '@/components/gate';
import { Pager, SearchButton, filterClass } from '@/components/list';
import { buttonClass, linkClass } from '@/components/ui';
import type { Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import {
  KINDS,
  canAdd,
  otherName,
  personQuery,
  readPersonFilters,
  type Kind,
  type Person,
  type PersonFilters,
} from '@/lib/people';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';
import { InactiveBadge } from './inactive-badge';

export function PeopleList({ kind }: { kind: Kind }) {
  const router = useRouter();
  const { title, one, canDeactivate } = KINDS[kind];
  const { state } = useSession();
  // Employees may not see, or search, a customer's email and phone.
  const nameOnly = kind === 'customers' && state.status === 'user' && !isManager(state.user);
  const filters = readPersonFilters(kind, useSearchParams());
  const { data, error, loading, reload } = useLoad<Page<Person>>(`/${kind}${personQuery(filters)}`);

  function onFilter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '');
    router.push(`/${kind}${personQuery(readPersonFilters(kind, { get: read }))}`);
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-4xl">{title}</h1>
        <UserOnly>
          {({ user }) =>
            canAdd(user) && (
              <Link href={`/${kind}/new`} className={buttonClass()}>
                New {one}
              </Link>
            )
          }
        </UserOnly>
      </div>
      <form
        // Starts over when the address changes, for example on Back.
        key={`${filters.isActive} ${filters.search}`}
        role="search"
        onSubmit={onFilter}
        className={`mt-5 grid gap-3 ${canDeactivate ? 'sm:grid-cols-[1fr_auto_auto]' : 'sm:grid-cols-[1fr_auto]'}`}
      >
        <input
          type="search"
          name="search"
          aria-label={nameOnly ? 'Search by name' : 'Search by name, email, or phone'}
          placeholder={nameOnly ? 'Name' : 'Name, email, or phone'}
          maxLength={200}
          defaultValue={filters.search}
          className={filterClass}
        />
        {canDeactivate && (
          <select
            name="isActive"
            aria-label="Active or deactivated"
            defaultValue={filters.isActive}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
            className={filterClass}
          >
            <option value="">Everyone</option>
            <option value="true">Active</option>
            <option value="false">Deactivated</option>
          </select>
        )}
        <SearchButton />
      </form>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
          <Results kind={kind} data={data} filters={filters} />
        </div>
      )}
    </>
  );
}

function Results({ kind, data, filters }: { kind: Kind; data: Page<Person>; filters: PersonFilters }) {
  const { title, one } = KINDS[kind];
  const { page, total, totalPages } = data.pagination;

  if (total === 0) {
    const filtered = filters.search !== '' || filters.isActive !== '';
    return (
      <div role="status" className="mt-8 border-l-4 border-stone-300 px-4 py-2 text-lg">
        <p>{filtered ? 'No one matches.' : `No ${kind} yet.`}</p>
        {filtered && (
          <p className="mt-2">
            <Link href={`/${kind}`} className={linkClass}>
              Show all {kind}
            </Link>
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <p role="status" className="mt-6 text-stone-600">
        {total} {total === 1 ? one : kind}
        {totalPages > 1 && `, page ${page} of ${totalPages}`}
      </p>
      <ul aria-label={title} className="mt-3 border-t-2 border-stone-200">
        {data.items.map((person) => {
          const role = [otherName(person)?.name, person.jobTitle || person.trade, person.role === 'admin' && 'Admin'].filter(Boolean).join(', ');
          return (
            <li key={person.id} className="border-b border-stone-300">
              <Link
                href={`/${kind}/${person.id}`}
                className="block space-y-1 px-1 py-4 hover:bg-orange-50 focus-visible:outline-3 focus-visible:outline-orange-700 md:grid md:grid-cols-[minmax(0,4fr)_minmax(0,2fr)_minmax(0,4fr)] md:items-center md:gap-x-5 md:space-y-0 md:px-3"
              >
                <span className="block min-w-0 break-words">
                  <span className="mr-3 text-lg leading-snug font-semibold">{person.name}</span>
                  {person.isActive === false && <InactiveBadge />}
                  {role && <span className="block text-stone-600">{role}</span>}
                  <ExpiryBadges expiries={person.expiries} />
                </span>
                <span className="block min-w-0 break-words">{person.phone}</span>
                <span className="block min-w-0 break-words">{person.email}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Pager data={data} href={(to) => `/${kind}${personQuery({ ...filters, page: to })}`} />
    </>
  );
}
