'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Address } from '@/components/address';
import { Confirm, ConfirmDelete } from '@/components/confirm';
import { Detail, None } from '@/components/detail';
import { ExpiryBadges } from '@/components/expiry-badge';
import { UserOnly, isManager } from '@/components/gate';
import { PhoneLink } from '@/components/phone-link';
import { Button, FormError, buttonClass, linkClass } from '@/components/ui';
import { WithRecord } from '@/components/with-record';
import { api } from '@/lib/api';
import { payHref } from '@/lib/contractor-pay';
import { formatDay } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { KINDS, addressOf, canManage, otherName, type Kind, type Person } from '@/lib/people';
import { InactiveBadge } from '../inactive-badge';
import { AdminSwitch } from './admin-switch';
import { ContractorPapers } from './contractor-papers';
import { CustomerEquipment } from './customer-equipment';
import { CustomerPlaces } from './customer-places';
import { CustomerWork } from './customer-work';
import { PersonDaysOff } from './person-days-off';
import { ProfilePhotos } from './profile-photos';
import { PersonLogin } from './person-login';

export function PersonDetails({ kind, id }: { kind: Kind; id: string }) {
  const { one, title } = KINDS[kind];
  return (
    <WithRecord<Person>
      path={`/${kind}/${encodeURIComponent(id)}`}
      missing={`This ${one} was not found`}
      back={{ href: `/${kind}`, label: `All ${title.toLowerCase()}` }}
    >
      {(person) => <Details kind={kind} loaded={person} />}
    </WithRecord>
  );
}

function Details({ kind, loaded }: { kind: Kind; loaded: Person }) {
  const [person, setPerson] = useState(loaded);
  const address = addressOf(person);
  const other = otherName(person);

  return (
    <UserOnly>
      {({ user }) => (
        <>
          <p className="mb-5">
            <Link href={`/${kind}`} className={linkClass}>
              All {kind}
            </Link>
          </p>
          {person.isActive === false && <InactiveBadge />}
          <h1 className="mt-2 text-4xl break-words">{person.name}</h1>
          <ExpiryBadges expiries={person.expiries} />
          {canManage(user, kind) && (
            <Actions kind={kind} person={person} canDelete={isManager(user)} onChanged={setPerson} />
          )}
          <dl className="mt-6 grid gap-x-8 gap-y-5 border-t-2 border-stone-200 pt-6 sm:grid-cols-2">
            {other && <Detail label={other.label}>{other.name}</Detail>}
            {person.phone !== undefined && (
              <Detail label="Phone">{person.phone ? <PhoneLink phone={person.phone} /> : <None>None</None>}</Detail>
            )}
            {person.email !== undefined && (
              <Detail label="Email">
                {person.email ? (
                  <a href={`mailto:${encodeURIComponent(person.email)}`} className={linkClass}>
                    {person.email}
                  </a>
                ) : (
                  <None>None</None>
                )}
              </Detail>
            )}
            {person.addressLine1 !== undefined && (
              <Detail label="Address">
                <Address address={address || null} />
              </Detail>
            )}
            {kind === 'employees' && <Detail label="Job title">{person.jobTitle ?? <None>None</None>}</Detail>}
            {kind === 'employees' && <Detail label="Access">{person.role === 'admin' ? 'Admin' : 'Employee'}</Detail>}
            {kind === 'contractors' && <Detail label="Trade">{person.trade ?? <None>None</None>}</Detail>}
            {person.createdAt && <Detail label="Added">{formatDay(person.createdAt)}</Detail>}
          </dl>
          {person.notes !== undefined && (
            <>
              <h2 className="mt-8 text-2xl">Notes</h2>
              <p className="text-stone-600">Only your company sees these.</p>
              <p className="mt-2 max-w-prose text-lg break-words whitespace-pre-line">
                {person.notes ?? <None>None</None>}
              </p>
            </>
          )}
          {kind !== 'customers' && (
            <PersonDaysOff
              field={kind === 'employees' ? 'employeeId' : 'contractorId'}
              personId={person.id}
              canChange={isManager(user)}
            />
          )}
          {kind === 'contractors' && isManager(user) && (
            <section aria-labelledby="pay" className="mt-8">
              <h2 id="pay" className="text-2xl">
                Pay
              </h2>
              <p className="mt-1">
                <Link href={payHref('/contractor-pay', 'owed', person.id)} className={linkClass}>
                  What you owe them and have paid
                </Link>
              </p>
            </section>
          )}
          {kind === 'contractors' && isManager(user) && <ContractorPapers contractor={person} />}
          {kind === 'customers' && person.addressLine1 !== undefined && (
            <CustomerPlaces customerId={person.id} canAdd={isManager(user)} />
          )}
          {kind === 'customers' && <CustomerWork customerId={person.id} seesMoney={isManager(user)} />}
          {kind === 'customers' && <CustomerEquipment customerId={person.id} />}
          {kind === 'customers' && <ProfilePhotos customerId={person.id} canAdd={isManager(user)} />}
          {user.role === 'owner' && kind === 'employees' && <AdminSwitch person={person} onChanged={setPerson} />}
          {user.role === 'owner' && <PersonLogin kind={kind} person={person} onChanged={setPerson} />}
        </>
      )}
    </UserOnly>
  );
}

interface ActionsProps {
  kind: Kind;
  person: Person;
  canDelete: boolean;
  onChanged: (person: Person) => void;
}

function Actions({ kind, person, canDelete, onChanged }: ActionsProps) {
  const router = useRouter();
  const { one, canDeactivate, deleting } = KINDS[kind];
  const status = useRef<HTMLParagraphElement>(null);
  const [asking, setAsking] = useState<'deactivate' | 'delete' | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const path = `/${kind}/${person.id}`;

  async function setActive(isActive: boolean) {
    onChanged(await api.request<Person>('PATCH', path, { isActive }));
    setMessage(isActive ? 'Reactivated' : 'Deactivated');
    setAsking(null);
    status.current?.focus();
  }

  async function reactivate() {
    setPending(true);
    setError(null);
    try {
      await setActive(true);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  function ask(what: 'deactivate' | 'delete') {
    setMessage('');
    setError(null);
    setAsking(what);
  }

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`${path}/edit`} className={buttonClass('secondary')}>
          Edit
        </Link>
        {canDeactivate && person.isActive === false && (
          <Button kind="secondary" inline pending={pending} onClick={reactivate}>
            Reactivate
          </Button>
        )}
        {canDeactivate && person.isActive && asking !== 'deactivate' && (
          <Button kind="secondary" inline onClick={() => ask('deactivate')}>
            Deactivate
          </Button>
        )}
        {canDelete && asking !== 'delete' && (
          <Button kind="secondary" inline onClick={() => ask('delete')}>
            Delete
          </Button>
        )}
        <p ref={status} tabIndex={-1} role="status" className="text-stone-600 outline-none">
          {message}
        </p>
      </div>
      <FormError>{error}</FormError>
      {asking === 'deactivate' && (
        <Confirm
          key="deactivate"
          question={`Deactivate ${person.name}?`}
          consequence="They can no longer log in or be given new jobs, but stay on the jobs they have. You can reactivate them later."
          confirm="Deactivate"
          cancel="Cancel"
          onCancel={() => setAsking(null)}
          action={() => setActive(false)}
        />
      )}
      {asking === 'delete' && (
        <ConfirmDelete
          key="delete"
          path={path}
          question={`Delete ${person.name}?`}
          consequence={deleting}
          confirm={`Delete ${one}`}
          cancel={`Keep ${one}`}
          onCancel={() => setAsking(null)}
          onDeleted={() => router.replace(`/${kind}`)}
        />
      )}
    </div>
  );
}
