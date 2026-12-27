'use client';

import { Select } from '@/components/ui';
import { loadAll } from '@/lib/calendar';
import type { Checklist } from '@/lib/checklists';
import { useLoad } from '@/lib/use-load';

/** Chooses a saved list for a new job. Says nothing when there are none. */
export function ChecklistSelect({ error }: { error?: string }) {
  const { data } = useLoad<Checklist[]>('/checklists', loadAll);
  if (!data || data.length === 0) return null;
  return (
    <Select label="Checklist" name="checklistId" defaultValue="" hint="The steps to tick off on this job." error={error}>
      <option value="">No checklist</option>
      {data.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </Select>
  );
}
