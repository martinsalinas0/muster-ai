'use client';

import { useEffect, useRef, useState } from 'react';
import { ConfirmDelete } from '@/components/confirm-delete';
import { Problem, Waiting } from '@/components/gate';
import { Button, Checkbox, FormError, TextArea, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { formatTime, type Job, type Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { audienceOf, readNoteForm, type JobNote } from '@/lib/notes';
import { useSession } from '@/lib/session';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

const textButton = `cursor-pointer ${linkClass}`;

/** The notes of a job, newest first, and a form to add one. */
export function JobNotes({ job }: { job: Job }) {
  const path = `/jobs/${job.id}/notes`;
  const heading = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState(1);
  const [added, setAdded] = useState(0);
  const [message, setMessage] = useState('');
  const { data, error, loading, reload } = useLoad<Page<JobNote>>(`${path}?page=${page}`);

  /** Loads the notes again after a change. */
  function refresh(done: string, toPage = page) {
    setMessage(done);
    setPage(toPage);
    reload();
    heading.current?.focus();
  }

  function turn(to: number) {
    setMessage('');
    setPage(to);
    heading.current?.focus();
  }

  return (
    <section aria-labelledby="notes" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <h2 ref={heading} id="notes" tabIndex={-1} className="text-2xl outline-none">
        Notes
      </h2>
      <p role="status" className="text-stone-600">
        {message}
      </p>
      <div className="mt-4">
        <NoteForm
          // A new form after each note, so it starts empty and not shared.
          key={added}
          path={path}
          hasContractor={job.contractorId !== null}
          onSaved={() => {
            setAdded((n) => n + 1);
            refresh('Note added', 1);
          }}
        />
      </div>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.pagination.total === 0 ? (
        <p className="mt-6 text-lg text-stone-600">No notes yet.</p>
      ) : (
        <div aria-busy={loading}>
          <ul className="mt-6 border-t border-stone-300">
            {data.items.map((note) => (
              <Note
                key={note.id}
                note={note}
                path={`${path}/${note.id}`}
                hasContractor={job.contractorId !== null}
                onSaved={() => {
                  setMessage('Note saved');
                  reload();
                }}
                onDeleted={() => refresh('Note deleted', data.items.length === 1 ? Math.max(1, page - 1) : page)}
              />
            ))}
          </ul>
          {data.pagination.totalPages > 1 && (
            <nav aria-label="Note pages" className="mt-4 flex justify-between text-lg">
              <span>
                {page > 1 && (
                  <button type="button" className={textButton} onClick={() => turn(page - 1)}>
                    Newer notes
                  </button>
                )}
              </span>
              <span>
                {page < data.pagination.totalPages && (
                  <button type="button" className={textButton} onClick={() => turn(page + 1)}>
                    Older notes
                  </button>
                )}
              </span>
            </nav>
          )}
        </div>
      )}
    </section>
  );
}

interface NoteProps {
  note: JobNote;
  path: string;
  hasContractor: boolean;
  onSaved: () => void;
  onDeleted: () => void;
}

function Note({ note, path, hasContractor, onSaved, onDeleted }: NoteProps) {
  const { state } = useSession();
  const item = useRef<HTMLLIElement>(null);
  const [mode, setMode] = useState<'edit' | 'delete' | null>(null);
  const shared = note.visibleToCustomer || note.visibleToContractor;

  function close() {
    setMode(null);
    item.current?.focus();
  }

  return (
    <li ref={item} tabIndex={-1} className="space-y-2 border-b border-stone-300 py-4 outline-none">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-stone-600">
        <span className="min-w-0 font-semibold break-words text-charcoal">{note.authorName}</span>
        <span>
          {formatTime(note.createdAt)}
          {note.updatedAt !== note.createdAt && ' (edited)'}
        </span>
        <span
          className={`rounded-sm px-2.5 py-0.5 text-sm font-semibold ${
            shared ? 'bg-orange-100 text-orange-900' : 'bg-stone-200 text-stone-700'
          }`}
        >
          {audienceOf(note)}
        </span>
      </p>
      {mode === 'edit' ? (
        <NoteForm
          note={note}
          path={path}
          hasContractor={hasContractor}
          onCancel={close}
          onSaved={() => {
            close();
            onSaved();
          }}
        />
      ) : (
        <>
          <p className="text-lg break-words whitespace-pre-line">{note.body}</p>
          {mode === 'delete' ? (
            <ConfirmDelete
              path={path}
              question="Delete this note?"
              consequence="This cannot be undone."
              confirm="Delete note"
              cancel="Keep note"
              onCancel={close}
              onDeleted={onDeleted}
            />
          ) : (
            <p className="flex gap-5">
              <button type="button" className={textButton} onClick={() => setMode('edit')}>
                Edit
              </button>
              {state.status === 'user' && state.user.role === 'owner' && (
                <button type="button" className={textButton} onClick={() => setMode('delete')}>
                  Delete
                </button>
              )}
            </p>
          )}
        </>
      )}
    </li>
  );
}

interface NoteFormProps {
  /** Where to send it: the job's notes, or the note being edited. */
  path: string;
  note?: JobNote;
  hasContractor: boolean;
  onSaved: () => void;
  onCancel?: () => void;
}

function NoteForm({ path, note, hasContractor, onSaved, onCancel }: NoteFormProps) {
  const element = useRef<HTMLFormElement>(null);
  const form = useForm(async (values) => {
    const body = readNoteForm(values, note);
    if (!body) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', { body: 'Write something first' });
    if (!note) await api.request('POST', path, body);
    else if (Object.keys(body).length > 0) await api.request('PATCH', path, body);
    onSaved();
  });

  useEffect(() => {
    if (note) element.current?.querySelector('textarea')?.focus();
  }, [note]);

  return (
    <form ref={element} method="post" onSubmit={form.onSubmit} className="space-y-3">
      <TextArea
        label={note ? 'Edit note' : 'New note'}
        name="body"
        rows={3}
        maxLength={5000}
        required
        defaultValue={note?.body}
        error={form.fields.body}
      />
      <div className="flex flex-wrap gap-x-8 gap-y-1">
        <Checkbox label="Customer can see this" name="visibleToCustomer" defaultChecked={note?.visibleToCustomer} />
        <Checkbox
          label="Contractor can see this"
          name="visibleToContractor"
          defaultChecked={note?.visibleToContractor}
          hint={hasContractor ? undefined : 'No contractor yet. One assigned later will see it.'}
        />
      </div>
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          {note ? 'Save note' : 'Add note'}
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
