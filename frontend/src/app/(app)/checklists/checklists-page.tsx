'use client';

import { useState } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { Problem, Waiting } from '@/components/gate';
import { Button, Field, FormError, TextArea, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { readChecklistForm, type Checklist } from '@/lib/checklists';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

const textButton = `cursor-pointer ${linkClass}`;

/** The saved lists of steps that can be put on a job. */
export function ChecklistsPage() {
  const { data, error, reload } = useLoad<Checklist[]>('/checklists', loadAll);
  const [added, setAdded] = useState(0);
  const [message, setMessage] = useState('');

  function changed(done: string) {
    setMessage(done);
    reload();
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Checklists</h1>
      <p className="mt-2 text-stone-600">
        Put one on a job and tick the steps off as they are done. Changing a list here does not change jobs that already
        have it.
      </p>
      <div className="mt-5 rounded-sm border-2 border-stone-300 p-4">
        <h2 className="mb-3 text-2xl">Add a checklist</h2>
        <ChecklistForm
          // A new form each time, so it starts empty.
          key={added}
          submitLabel="Add checklist"
          onSubmit={async (body) => {
            await api.request('POST', '/checklists', body);
            setAdded((n) => n + 1);
            changed(`${body.name} added`);
          }}
        />
      </div>
      <p role="status" className="mt-4 min-h-6 text-stone-600">
        {message}
      </p>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.length === 0 ? (
        <p className="mt-4 text-lg text-stone-600">No checklists yet.</p>
      ) : (
        <ul aria-label="Checklists" className="mt-2 border-t-2 border-stone-200">
          {data.map((checklist) => (
            <Row key={checklist.id} checklist={checklist} onChanged={changed} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ checklist, onChanged }: { checklist: Checklist; onChanged: (message: string) => void }) {
  const [doing, setDoing] = useState<'edit' | 'delete' | null>(null);
  const { name, items } = checklist;
  const path = `/checklists/${checklist.id}`;

  if (doing === 'edit') {
    return (
      <li className="border-b border-stone-300 py-4">
        <ChecklistForm
          checklist={checklist}
          submitLabel="Save"
          onCancel={() => setDoing(null)}
          onSubmit={async (body) => {
            await api.request('PATCH', path, body);
            setDoing(null);
            onChanged(`${body.name} saved`);
          }}
        />
      </li>
    );
  }
  return (
    <li className="space-y-3 border-b border-stone-300 py-4">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <h3 className="min-w-0 flex-1 basis-60 text-xl break-words">{name}</h3>
        <span className="flex gap-5">
          <button type="button" aria-label={`Edit ${name}`} className={textButton} onClick={() => setDoing('edit')}>
            Edit
          </button>
          <button type="button" aria-label={`Delete ${name}`} className={textButton} onClick={() => setDoing('delete')}>
            Delete
          </button>
        </span>
      </div>
      <ol className="list-decimal space-y-1 pl-6">
        {items.map((step, i) => (
          <li key={i} className="break-words">
            {step}
          </li>
        ))}
      </ol>
      {doing === 'delete' && (
        <ConfirmDelete
          path={path}
          question={`Delete ${name}?`}
          consequence="Jobs that already have it keep their steps."
          confirm="Delete checklist"
          cancel="Keep checklist"
          onCancel={() => setDoing(null)}
          onDeleted={() => onChanged(`${name} deleted`)}
        />
      )}
    </li>
  );
}

interface FormProps {
  checklist?: Checklist;
  submitLabel: string;
  onSubmit: (body: { name: string; items: string[] }) => Promise<void>;
  onCancel?: () => void;
}

function ChecklistForm({ checklist, submitLabel, onSubmit, onCancel }: FormProps) {
  const form = useForm(async (values) => {
    const read = readChecklistForm(values);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    await onSubmit(read.body);
  });
  return (
    <form method="post" onSubmit={form.onSubmit} className="space-y-4">
      <Field
        label="Name"
        name="name"
        maxLength={200}
        required
        autoComplete="off"
        defaultValue={checklist?.name}
        hint="For example: Water heater install."
        error={form.fields.name}
      />
      <TextArea
        label="Steps"
        name="items"
        rows={Math.max(5, checklist?.items.length ?? 0)}
        required
        defaultValue={checklist?.items.join('\n')}
        hint="One step per line."
        error={form.fields.items}
      />
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
