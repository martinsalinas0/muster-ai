'use client';

import { useState } from 'react';
import { PersonPicker } from '@/components/person-picker';
import { Button, linkClass } from '@/components/ui';
import { crewText } from '@/lib/job-form';
import type { CrewMember } from '@/lib/jobs';
import type { Person } from '@/lib/people';

const MAX = 20;
const KINDS = { employee: 'Employee', contractor: 'Contractor' } as const;

interface Props {
  crew: CrewMember[];
  onChange: (crew: CrewMember[]) => void;
  error?: string;
}

/** Everyone on the job besides its main employee and contractor. */
export function CrewPicker({ crew, onChange, error }: Props) {
  const [adding, setAdding] = useState(false);

  function add(kind: CrewMember['kind'], person: Person | null) {
    if (!person) return;
    setAdding(false);
    if (!crew.some(({ id }) => id === person.id)) onChange([...crew, { kind, id: person.id, name: person.name }]);
  }

  return (
    <fieldset className="min-w-0 sm:col-span-2">
      <legend className="font-semibold">Also on this job</legend>
      <input type="hidden" name="crew" value={crewText(crew)} />
      {crew.length > 0 && (
        <ul className="mt-1 border-t border-stone-300">
          {crew.map((member) => (
            <li key={member.id} className="flex items-baseline justify-between gap-4 border-b border-stone-300 py-2">
              <span className="min-w-0 break-words">
                {member.name} <span className="text-stone-600">({KINDS[member.kind].toLowerCase()})</span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${member.name}`}
                className={`cursor-pointer ${linkClass}`}
                onClick={() => onChange(crew.filter(({ id }) => id !== member.id))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {(['employee', 'contractor'] as const).map((kind) => (
            <PersonPicker
              key={kind}
              label={`Another ${kind}`}
              name={`add-${kind}`}
              path={`/${kind}s`}
              value={null}
              onChange={(person) => add(kind, person)}
            />
          ))}
        </div>
      ) : (
        crew.length < MAX && (
          <div className="mt-3">
            <Button type="button" kind="secondary" inline onClick={() => setAdding(true)}>
              Add someone
            </Button>
          </div>
        )
      )}
      {error && <p className="mt-2 font-medium text-red-700">{error}</p>}
    </fieldset>
  );
}
