'use client';

import { useRef, useState } from 'react';
import { Confirm } from '@/components/confirm';
import { Button } from '@/components/ui';
import { api } from '@/lib/api';
import type { Person } from '@/lib/people';

/** Lets an owner make an employee an admin, or an employee again. */
export function AdminSwitch({ person, onChanged }: { person: Person; onChanged: (person: Person) => void }) {
  const status = useRef<HTMLParagraphElement>(null);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState('');
  const isAdmin = person.role === 'admin';

  async function change() {
    onChanged(await api.request<Person>('PUT', `/employees/${person.id}/role`, { role: isAdmin ? 'employee' : 'admin' }));
    setMessage(isAdmin ? 'No longer an admin' : 'Now an admin');
    setAsking(false);
    status.current?.focus();
  }

  return (
    <section aria-labelledby="access" className="mt-10 max-w-3xl space-y-4 border-t-2 border-stone-200 pt-6">
      <h2 id="access" className="text-2xl">
        Access
      </h2>
      <p ref={status} tabIndex={-1} role="status" className="font-semibold outline-none empty:hidden">
        {message}
      </p>
      <p>
        Admins also see invoices, money totals, and everything about customers. They can add people, manage customers
        and contractors, set permissions, and delete records. They cannot change or delete employees, other
        people&apos;s logins, or the company&apos;s settings.
      </p>
      {asking ? (
        <Confirm
          question={isAdmin ? `Remove ${person.name} as admin?` : `Make ${person.name} an admin?`}
          consequence="They are logged out and get the new access when they log in again. It can take up to 15 minutes to apply."
          confirm={isAdmin ? 'Remove as admin' : 'Make admin'}
          cancel="Cancel"
          onCancel={() => setAsking(false)}
          action={change}
        />
      ) : (
        <Button
          kind="secondary"
          inline
          onClick={() => {
            setMessage('');
            setAsking(true);
          }}
        >
          {isAdmin ? 'Remove as admin' : 'Make admin'}
        </Button>
      )}
    </section>
  );
}
