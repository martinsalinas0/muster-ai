'use client';

import { useState } from 'react';
import { Problem, Waiting } from '@/components/gate';
import { Checkbox, FormError } from '@/components/ui';
import { api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { useLoad } from '@/lib/use-load';

const PARTS = { phone: 'Phone', email: 'Email', address: 'Address', notes: 'Notes' } as const;
type Part = keyof typeof PARTS;

const ROLES = {
  employee: {
    title: 'Employees',
    about: 'On customer pages. They always see the name. Admins see everything.',
    parts: ['phone', 'email', 'address', 'notes'],
  },
  contractor: {
    title: 'Contractors',
    about: 'On their own jobs only. They always see the name, and never your notes about a customer.',
    parts: ['phone', 'email', 'address'],
  },
} as const;
type Role = keyof typeof ROLES;

type Access = Record<Role, Partial<Record<Part, boolean>>>;

/** Chooses what employees and contractors see of a customer. */
export function Permissions() {
  const { data, error, reload } = useLoad<Access>('/customer-access');
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Permissions</h1>
      <p className="mt-2 text-lg text-stone-600">
        What employees and contractors can see about your customers. A change applies the next time they open a page.
      </p>
      {error ? <Problem message={messageFor(error)} retry={reload} /> : !data ? <Waiting /> : <Switches loaded={data} />}
    </div>
  );
}

function Switches({ loaded }: { loaded: Access }) {
  const [access, setAccess] = useState(loaded);
  return (Object.keys(ROLES) as Role[]).map((role) => (
    <RoleSwitches key={role} role={role} access={access[role]} onChanged={setAccess} />
  ));
}

interface RoleProps {
  role: Role;
  access: Access[Role];
  onChanged: (access: Access) => void;
}

/** Saves each switch as soon as it is changed. */
function RoleSwitches({ role, access, onChanged }: RoleProps) {
  const { title, about, parts } = ROLES[role];
  const [saving, setSaving] = useState<Part | null>(null);
  const [done, setDone] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function change(part: Part, on: boolean) {
    if (saving) return;
    setSaving(part);
    setDone('');
    setError(null);
    try {
      onChanged(await api.request<Access>('PATCH', `/customer-access/${role}`, { [part]: on }));
      setDone(`Saved. ${title} ${on ? 'can now see' : 'no longer see'} the customer's ${PARTS[part].toLowerCase()}.`);
    } catch (err) {
      setError(`This was not changed. ${messageFor(err)}`);
    } finally {
      setSaving(null);
    }
  }

  return (
    <fieldset className="mt-8 border-t-2 border-stone-200 pt-6" aria-describedby={`${role}-about`}>
      <legend className="float-left w-full font-display text-2xl font-bold">{title}</legend>
      <p id={`${role}-about`} className="clear-left pt-1 text-stone-600">
        {about}
      </p>
      <div className="mt-3 space-y-1">
        {parts.map((part) => (
          <Checkbox
            key={part}
            name={part}
            label={PARTS[part]}
            // Shows the new choice while it is being saved.
            checked={saving === part ? !access[part] : access[part] === true}
            onChange={(e) => change(part, e.currentTarget.checked)}
          />
        ))}
      </div>
      <p role="status" className="mt-2 min-h-6 text-stone-600">
        {saving ? 'Saving...' : done}
      </p>
      <FormError>{error}</FormError>
    </fieldset>
  );
}
