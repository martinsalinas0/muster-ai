'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { Detail, None } from '@/components/detail';
import { NotInUse } from '@/components/equipment-rows';
import { Problem, UserOnly, Waiting, isManager, isStaff } from '@/components/gate';
import { StatusBadge } from '@/components/status-badge';
import { Button, buttonClass, linkClass } from '@/components/ui';
import type { User } from '@/lib/api';
import { canEditEquipment, warrantyText, type Equipment } from '@/lib/equipment';
import { formatDate } from '@/lib/invoices';
import { formatSchedule, formatTime, type Page, type SharedJob } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';
import { WithEquipment } from '../with-equipment';

export function EquipmentDetails({ id }: { id: string }) {
  return (
    <UserOnly>
      {({ user }) => <WithEquipment id={id}>{(equipment) => <Details item={equipment} user={user} />}</WithEquipment>}
    </UserOnly>
  );
}

function backTo({ customerId, customerName }: Equipment, user: User) {
  if (customerId) return { href: `/customers/${customerId}`, label: customerName ?? 'Customer' };
  return user.role === 'customer' ? { href: '/equipment', label: 'All equipment' } : { href: '/jobs', label: 'All jobs' };
}

function Details({ item, user }: { item: Equipment; user: User }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const back = backTo(item, user);
  const facts = [
    ['Make', item.make],
    ['Model', item.model],
    ['Serial number', item.serialNumber],
    ['Location', item.location],
    ['Installed', item.installedOn && formatDate(item.installedOn)],
    ['Warranty', warrantyText(item)],
  ] as const;

  return (
    <>
      <p className="mb-5">
        <Link href={back.href} className={linkClass}>
          {back.label}
        </Link>
      </p>
      {!item.isActive && <NotInUse />}
      <h1 className="mt-2 text-4xl break-words">{item.name}</h1>
      {canEditEquipment(user) && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap gap-3">
            <Link href={`/equipment/${item.id}/edit`} className={buttonClass('secondary')}>
              Edit
            </Link>
            {isManager(user) && !deleting && (
              <Button kind="secondary" inline onClick={() => setDeleting(true)}>
                Delete
              </Button>
            )}
          </div>
          {deleting && (
            <ConfirmDelete
              path={`/equipment/${item.id}`}
              question={`Delete ${item.name}?`}
              consequence="It is taken off every job too. If it was replaced, edit it and untick Still in use instead. This cannot be undone."
              confirm="Delete equipment"
              cancel="Keep equipment"
              onCancel={() => setDeleting(false)}
              onDeleted={() => router.replace(back.href)}
            />
          )}
        </div>
      )}
      <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2">
        {item.placeLabel && (
          <Detail label="Place">
            {item.placeId && item.customerId ? (
              <Link href={`/customers/${item.customerId}/places/${item.placeId}`} className={linkClass}>
                {item.placeLabel}
              </Link>
            ) : (
              item.placeLabel
            )}
          </Detail>
        )}
        {facts.map(([label, value]) => (
          <Detail key={label} label={label}>
            {value || <None>Not filled in</None>}
          </Detail>
        ))}
      </dl>
      {item.notes !== undefined && (
        <>
          <h2 className="mt-8 text-2xl">Notes</h2>
          <p className="text-stone-600">Only your company sees these.</p>
          <p className="mt-2 max-w-prose text-lg break-words whitespace-pre-line">{item.notes ?? <None>None</None>}</p>
        </>
      )}
      {item.updatedAt && (
        <p className="mt-6 text-stone-600">
          Last changed by {item.updatedByName}, {formatTime(item.updatedAt)}
        </p>
      )}
      {(isStaff(user) || user.role === 'contractor') && <Jobs equipmentId={item.id} own={!isStaff(user)} />}
    </>
  );
}

/** The latest jobs done on it. A contractor gets only their own. */
function Jobs({ equipmentId, own }: { equipmentId: string; own: boolean }) {
  const [page, setPage] = useState(1);
  const { data, error, reload } = useLoad<Page<SharedJob>>(`/jobs?equipmentId=${equipmentId}&page=${page}`);
  return (
    <section aria-labelledby="jobs" className="mt-8 max-w-3xl">
      <h2 id="jobs" className="text-2xl">
        {own ? 'Your jobs on it' : 'Jobs on it'}
      </h2>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.pagination.total === 0 ? (
        <p className="mt-2 text-lg text-stone-600">None yet.</p>
      ) : (
        <>
          <ul className="mt-3 border-t-2 border-stone-200">
            {data.items.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-stone-300 py-3">
                <span className="min-w-0 break-words">
                  <Link href={`/jobs/${job.id}`} className={linkClass}>
                    {job.title}
                  </Link>
                  <span className="block text-stone-600">
                    {formatSchedule(job.scheduledStart, job.scheduledEnd) ?? 'Not scheduled'}
                  </span>
                </span>
                <StatusBadge status={job.status} />
              </li>
            ))}
          </ul>
          {data.pagination.totalPages > 1 && (
            <div className="mt-4 flex gap-3">
              <Button kind="secondary" inline disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button kind="secondary" inline disabled={page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
