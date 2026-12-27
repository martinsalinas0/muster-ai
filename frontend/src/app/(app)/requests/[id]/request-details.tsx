'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { Detail, None } from '@/components/detail';
import { PersonPicker } from '@/components/person-picker';
import { PhoneLink } from '@/components/phone-link';
import { RequestBadge } from '@/components/request-badge';
import { Button, FormError, buttonClass, linkClass } from '@/components/ui';
import { api } from '@/lib/api';
import { formatTime } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { addressOf, otherName, personDetail, type Person } from '@/lib/people';
import type { FullRequest } from '@/lib/work-requests';
import { WithRequest } from '../with-request';

export function RequestDetails({ id }: { id: string }) {
  return <WithRequest id={id}>{(request) => <Details loaded={request} />}</WithRequest>;
}

function Details({ loaded }: { loaded: FullRequest }) {
  const router = useRouter();
  const [request, setRequest] = useState(loaded);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/work-requests/${request.id}`;
  const used = request.jobId !== null || request.quoteId !== null;
  const other = otherName({ ...request });

  async function save(method: 'POST' | 'PATCH', to: string, body: object) {
    setPending(true);
    setError(null);
    try {
      setRequest(await api.request<FullRequest>(method, to, body));
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Link href="/requests" className={linkClass}>
        All requests
      </Link>
      <div className="mt-4">
        <RequestBadge status={request.status} />
        <h1 className="mt-1 text-4xl break-words">{request.name}</h1>
        <p className="mt-1 text-stone-600">
          {request.fromCustomer ? 'Sent from their login' : 'Sent through your link'}, {formatTime(request.createdAt)}
        </p>
      </div>
      <dl className="mt-6 grid gap-5 border-y-2 border-stone-200 py-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Detail label="What they need">{request.description}</Detail>
        </div>
        <Detail label="Preferred time">{request.preferredTime ?? <None>Not given</None>}</Detail>
        {other && <Detail label={other.label}>{other.name}</Detail>}
        <Detail label="Phone">{request.phone ? <PhoneLink phone={request.phone} /> : <None>None</None>}</Detail>
        <Detail label="Email">
          {request.email ? (
            <a href={`mailto:${encodeURIComponent(request.email)}`} className={linkClass}>
              {request.email}
            </a>
          ) : (
            <None>None</None>
          )}
        </Detail>
        {request.placeLabel && <Detail label="Place">{request.placeLabel}</Detail>}
        <Detail label="Address">{addressOf(request) || <None>None</None>}</Detail>
        {!(request.status === 'new' && !request.customerId) && (
          <Detail label="Customer">
            {request.customerId ? (
              <Link href={`/customers/${request.customerId}`} className={linkClass}>
                {request.customerName}
              </Link>
            ) : (
              <None>None</None>
            )}
          </Detail>
        )}
        {request.jobId && (
          <Detail label="Job">
            <Link href={`/jobs/${request.jobId}`} className={linkClass}>
              {request.jobTitle}
            </Link>
          </Detail>
        )}
        {request.quoteId && (
          <Detail label="Quote">
            <Link href={`/quotes/${request.quoteId}`} className={linkClass}>
              Quote #{request.quoteNumber}
            </Link>
          </Detail>
        )}
      </dl>
      <div className="mt-6 space-y-6">
        {request.status === 'new' && (
          <CustomerStep request={request} pending={pending} onChoose={(body) => save('POST', `${path}/customer`, body)} />
        )}
        {request.status === 'new' && request.customerId && (
          <div className="flex flex-wrap gap-3">
            <Link href={`/quotes/new?request=${request.id}`} className={buttonClass()}>
              Create quote
            </Link>
            <Link href={`/jobs/new?request=${request.id}`} className={buttonClass()}>
              Create job
            </Link>
          </div>
        )}
        {request.status === 'accepted' && !used && (
          <p className="text-lg">Its job or quote was deleted. Move it back to New to make another one.</p>
        )}
        <FormError>{error}</FormError>
        {deleting ? (
          <ConfirmDelete
            question="Delete this request?"
            consequence="This cannot be undone. A job, quote, or customer made from it stays."
            confirm="Yes, delete"
            cancel="Keep it"
            onCancel={() => setDeleting(false)}
            path={path}
            onDeleted={() => router.replace('/requests')}
          />
        ) : (
          <div className="flex flex-wrap gap-3 border-t-2 border-stone-200 pt-6">
            {request.status === 'new' ? (
              <Button inline kind="secondary" pending={pending} onClick={() => save('PATCH', path, { status: 'declined' })}>
                Decline
              </Button>
            ) : (
              !used && (
                <Button inline kind="secondary" pending={pending} onClick={() => save('PATCH', path, { status: 'new' })}>
                  Move back to New
                </Button>
              )
            )}
            <Button inline kind="secondary" disabled={pending} onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </div>
        )}
        {request.status === 'new' && (
          <p className="text-stone-600">
            Declining sends no message, so contact them yourself.
            {request.fromCustomer && ' They see the new status in their login.'}
          </p>
        )}
      </div>
    </>
  );
}

/** Says which customer the request is from, before it can become a quote or job. */
function CustomerStep({
  request,
  pending,
  onChoose,
}: {
  request: FullRequest;
  pending: boolean;
  onChoose: (body: { customerId: string } | { create: true }) => Promise<void>;
}) {
  const [changing, setChanging] = useState(false);
  const [picked, setPicked] = useState<Person | null>(null);

  if (request.customerId && !changing) {
    if (request.fromCustomer) return null;
    return (
      <button type="button" onClick={() => setChanging(true)} className={`cursor-pointer ${linkClass}`}>
        Choose a different customer
      </button>
    );
  }

  async function choose(body: { customerId: string } | { create: true }) {
    await onChoose(body);
    setPicked(null);
    setChanging(false);
  }

  return (
    <section aria-labelledby="who" className="max-w-xl space-y-4">
      <h2 id="who" className="text-2xl">
        Who is the customer?
      </h2>
      {request.matches.length > 0 && (
        <div className="space-y-3 rounded-sm border-2 border-brand bg-orange-50 p-4">
          <p className="font-semibold">Already a customer? The phone or email is the same.</p>
          <ul className="space-y-3">
            {request.matches.map((match) => (
              <li key={match.id} className="flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0 break-words">
                  <span className="block font-semibold">{match.name}</span>
                  <span className="block text-stone-600">{personDetail(match)}</span>
                </span>
                <Button inline disabled={pending} onClick={() => choose({ customerId: match.id })}>
                  Use this customer
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!request.customerId && (
        <Button
          inline
          kind={request.matches.length > 0 ? 'secondary' : 'primary'}
          pending={pending}
          onClick={() => choose({ create: true })}
        >
          Add as new customer
        </Button>
      )}
      <PersonPicker
        label={request.customerId ? 'Choose a customer' : 'Or choose an existing customer'}
        name="customerId"
        path="/customers"
        value={picked}
        onChange={setPicked}
      />
      <div className="flex flex-wrap gap-3">
        {picked && (
          <Button inline kind="secondary" pending={pending} onClick={() => choose({ customerId: picked.id })}>
            Use {picked.name}
          </Button>
        )}
        {changing && (
          <Button inline kind="secondary" disabled={pending} onClick={() => setChanging(false)}>
            Cancel
          </Button>
        )}
      </div>
    </section>
  );
}
