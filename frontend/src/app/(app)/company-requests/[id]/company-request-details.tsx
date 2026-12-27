'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CompanyRequestBadge } from '@/components/company-request-badge';
import { ConfirmDelete } from '@/components/confirm';
import { Detail, None } from '@/components/detail';
import { PhoneLink } from '@/components/phone-link';
import { Button, FormError, Notice, linkClass } from '@/components/ui';
import { WithRecord } from '@/components/with-record';
import { api } from '@/lib/api';
import { isExpired, teamSizeNames, type CompanyRequest } from '@/lib/company-requests';
import { formatTime } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { planOf } from '@/lib/plans';

export function CompanyRequestDetails({ id }: { id: string }) {
  return (
    <WithRecord<CompanyRequest>
      path={`/company-requests/${encodeURIComponent(id)}`}
      missing="Request not found"
      back={{ href: '/company-requests', label: 'All company requests' }}
    >
      {(request) => <Details loaded={request} />}
    </WithRecord>
  );
}

function Details({ loaded }: { loaded: CompanyRequest }) {
  const router = useRouter();
  const [request, setRequest] = useState(loaded);
  const [pending, setPending] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/company-requests/${request.id}`;
  const { status, fromForm, hasLogin } = request;

  async function save(method: 'POST' | 'PATCH', to: string, body?: object) {
    setPending(true);
    setError(null);
    setSent(false);
    try {
      setRequest(await api.request<CompanyRequest>(method, to, body));
      setSent(method === 'POST');
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Link href="/company-requests" className={linkClass}>
        All company requests
      </Link>
      <div className="mt-4">
        <CompanyRequestBadge request={request} />
        <h1 className="mt-1 text-4xl break-words">{request.companyName ?? request.email}</h1>
        <p className="mt-1 text-stone-600">
          {fromForm ? 'Asked for access' : 'Invited by you'}, {formatTime(request.createdAt)}
        </p>
      </div>
      <dl className="mt-6 grid gap-5 border-y-2 border-stone-200 py-6 sm:grid-cols-2">
        {fromForm && (
          <Detail label="Name">
            {request.firstName} {request.lastName}
          </Detail>
        )}
        <Detail label="Email">
          <a href={`mailto:${encodeURIComponent(request.email)}`} className={linkClass}>
            {request.email}
          </a>
        </Detail>
        {fromForm && (
          <>
            <Detail label="Phone">{request.phone ? <PhoneLink phone={request.phone} /> : <None>Not given</None>}</Detail>
            <Detail label="Type of work">{request.trade ?? <None>Not given</None>}</Detail>
            <Detail label="Company size">
              {request.teamSize ? teamSizeNames[request.teamSize] : <None>Not given</None>}
            </Detail>
            <Detail label="Plan">{request.plan ? planOf(request.plan).name : <None>Not sure yet</None>}</Detail>
            <div className="sm:col-span-2">
              <Detail label="Message">{request.message ?? <None>None</None>}</Detail>
            </div>
          </>
        )}
        {status === 'invited' && request.invitedAt && request.inviteExpiresAt && (
          <>
            <Detail label="Invited">{formatTime(request.invitedAt)}</Detail>
            <Detail label={isExpired(request) ? 'Link expired' : 'Link works until'}>
              {formatTime(request.inviteExpiresAt)}
            </Detail>
          </>
        )}
      </dl>
      <div className="mt-6 space-y-6">
        {sent && <Notice>Invitation sent to {request.email}. The link works once, for 7 days.</Notice>}
        {status !== 'joined' && hasLogin && (
          <p className="border-l-4 border-stone-300 px-4 py-2 text-lg">
            This email already has a login in Muster, so it cannot be invited. Ask them for another email.
          </p>
        )}
        <FormError>{error}</FormError>
        {deleting ? (
          <ConfirmDelete
            question="Delete this request?"
            consequence={
              status === 'joined'
                ? 'This cannot be undone. The company and its login stay.'
                : status === 'invited'
                  ? 'This cannot be undone, and the link that was sent stops working.'
                  : 'This cannot be undone.'
            }
            confirm="Yes, delete"
            cancel="Keep it"
            onCancel={() => setDeleting(false)}
            path={path}
            onDeleted={() => router.replace('/company-requests')}
          />
        ) : (
          <div className="flex flex-wrap gap-3">
            {status !== 'joined' && !hasLogin && (
              <Button
                inline
                kind={status === 'new' ? 'primary' : 'secondary'}
                pending={pending}
                onClick={() => save('POST', `${path}/invite`)}
              >
                {status === 'invited' ? 'Send again' : 'Invite'}
              </Button>
            )}
            {status === 'invited' && (
              <Button inline kind="secondary" disabled={pending} onClick={() => save('PATCH', path, { status: 'new' })}>
                Cancel invitation
              </Button>
            )}
            {status === 'new' && (
              <Button inline kind="secondary" disabled={pending} onClick={() => save('PATCH', path, { status: 'declined' })}>
                Decline
              </Button>
            )}
            {status === 'declined' && (
              <Button inline kind="secondary" disabled={pending} onClick={() => save('PATCH', path, { status: 'new' })}>
                Move back to New
              </Button>
            )}
            <Button inline kind="secondary" disabled={pending} onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </div>
        )}
        {status === 'new' && <p className="text-stone-600">Declining sends no email, so contact them yourself.</p>}
        {status === 'invited' && (
          <p className="text-stone-600">Sending again makes a new link, and the one before stops working.</p>
        )}
      </div>
    </>
  );
}
