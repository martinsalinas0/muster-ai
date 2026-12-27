'use client';

import { useId, useState, type ChangeEvent } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { Problem, Waiting } from '@/components/gate';
import { PaperDownload, PaperFacts } from '@/components/paper-facts';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { dayFromNow } from '@/lib/invoices';
import { formatTime } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { paperNames, readPaperFile, readPaperForm, type Paper, type PaperKind } from '@/lib/papers';
import type { Person } from '@/lib/people';
import { PhotoError } from '@/lib/photos';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

const SECTIONS = [
  { kind: 'license', title: 'Licenses', add: 'Add a license' },
  { kind: 'insurance', title: 'Insurance', add: 'Add insurance' },
  { kind: 'w9', title: 'W-9', add: 'W-9 received' },
] as const;

const textButton = `cursor-pointer ${linkClass}`;

/** A contractor's license, insurance, and W-9, for owners and admins. */
export function ContractorPapers({ contractor }: { contractor: Person }) {
  const path = `/contractors/${contractor.id}/papers`;
  const { data, error, reload } = useLoad<Paper[]>(path, loadAll);
  const [adding, setAdding] = useState<PaperKind | null>(null);
  const [message, setMessage] = useState('');

  function changed(done: string) {
    setAdding(null);
    setMessage(done);
    reload();
  }

  return (
    <section aria-labelledby="paperwork" className="mt-8 max-w-3xl">
      <h2 id="paperwork" className="text-2xl">
        Paperwork
      </h2>
      <p className="text-stone-600">
        The contractor sees this in their login. Employees only see when something runs out. To renew one, edit its date and
        replace the copy.
      </p>
      <p role="status" className="min-h-6 text-stone-600">
        {message}
      </p>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : (
        <div className="space-y-6">
          {SECTIONS.map(({ kind, title, add }) => {
            const papers = data.filter((paper) => paper.kind === kind);
            return (
              <section key={kind} aria-label={title} className="rounded-sm border-2 border-stone-300 p-4">
                <h3 className="text-xl">{title}</h3>
                {kind === 'w9' && (
                  <p className="text-sm text-stone-600">
                    Keep the form itself somewhere safe. It shows a Social Security number, so Muster only keeps the date.
                  </p>
                )}
                {papers.length === 0 && adding !== kind && <p className="mt-2 text-lg text-stone-600">Not on file.</p>}
                {papers.length > 0 && (
                  <ul className="mt-2">
                    {papers.map((paper) => (
                      <Row key={paper.id} paper={paper} path={path} who={contractor.name} onChanged={changed} />
                    ))}
                  </ul>
                )}
                {adding === kind ? (
                  <div className="mt-3">
                    <PaperForm
                      kind={kind}
                      submitLabel="Save"
                      onCancel={() => setAdding(null)}
                      onSubmit={async (body) => {
                        await api.request('POST', path, body);
                        changed(kind === 'w9' ? 'W-9 saved' : `${paperNames[kind]} added. You can now add a copy.`);
                      }}
                    />
                  </div>
                ) : (
                  (kind !== 'w9' || papers.length === 0) && (
                    <div className="mt-3">
                      <Button kind="secondary" inline onClick={() => setAdding(kind)}>
                        {add}
                      </Button>
                    </div>
                  )
                )}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface RowProps {
  paper: Paper;
  path: string;
  who: string;
  onChanged: (message: string) => void;
}

function Row({ paper, path, who, onChanged }: RowProps) {
  const [doing, setDoing] = useState<'edit' | 'delete' | null>(null);
  const name = paperNames[paper.kind];
  const own = `${path}/${paper.id}`;

  if (doing === 'edit') {
    return (
      <li className="border-t border-stone-300 py-4 first:border-t-0">
        <PaperForm
          kind={paper.kind}
          paper={paper}
          submitLabel="Save changes"
          onCancel={() => setDoing(null)}
          onSubmit={async (body) => {
            if (Object.keys(body).length > 0) await api.request('PATCH', own, body);
            setDoing(null);
            onChanged(`${name} saved`);
          }}
        />
      </li>
    );
  }
  return (
    <li className="space-y-2 border-t border-stone-300 py-4 first:border-t-0">
      <PaperFacts paper={paper} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {paper.fileType && <PaperDownload path={path} paper={paper} who={who} />}
        {paper.kind !== 'w9' && (
          <AddCopy label={paper.fileType ? 'Replace copy' : 'Add photo or PDF'} path={`${own}/file`} onAdded={() => onChanged('Copy saved')} />
        )}
        <button type="button" className={textButton} onClick={() => setDoing('edit')}>
          Edit
        </button>
        <button type="button" className={textButton} onClick={() => setDoing('delete')}>
          Delete
        </button>
      </div>
      {paper.updatedAt && (
        <p className="text-sm text-stone-600">
          Last changed by {paper.updatedByName}, {formatTime(paper.updatedAt)}
        </p>
      )}
      {doing === 'delete' && (
        <ConfirmDelete
          path={own}
          question={`Delete this ${paper.kind === 'w9' ? 'W-9 record' : name.toLowerCase()}?`}
          consequence={paper.fileType ? 'Its copy is deleted too. This cannot be undone.' : 'This cannot be undone.'}
          confirm="Delete"
          cancel="Keep"
          onCancel={() => setDoing(null)}
          onDeleted={() => onChanged(`${name} deleted`)}
        />
      )}
    </li>
  );
}

function AddCopy({ label, path, onAdded }: { label: string; path: string; onAdded: () => void }) {
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      await api.request('PUT', path, await readPaperFile(file));
      onAdded();
    } catch (err) {
      const refused = err instanceof ApiError && err.fields.file;
      setError(err instanceof PhotoError ? err.message : refused ? 'This is not a picture or a PDF.' : messageFor(err));
    } finally {
      // Lets the same file be picked again.
      input.value = '';
      setPending(false);
    }
  }

  return (
    <>
      <span>
        <input id={id} type="file" accept="image/*,application/pdf" disabled={pending} onChange={onPick} className="peer sr-only" />
        <label
          htmlFor={id}
          className={`${textButton} peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange-700`}
        >
          {pending ? 'Sending...' : label}
        </label>
      </span>
      {error && (
        <div className="order-last w-full">
          <FormError>{error}</FormError>
        </div>
      )}
    </>
  );
}

interface FormProps {
  kind: PaperKind;
  paper?: Paper;
  submitLabel: string;
  onSubmit: (body: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}

function PaperForm({ kind, paper, submitLabel, onSubmit, onCancel }: FormProps) {
  const form = useForm(async (values) => {
    const read = readPaperForm(kind, values, paper);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    await onSubmit(read.body);
  });
  const date = { type: 'date', max: '9999-12-31' };
  return (
    <form method="post" onSubmit={form.onSubmit} className="space-y-4">
      {kind === 'w9' ? (
        <div className="sm:max-w-60">
          <Field label="Received on" name="receivedOn" {...date} required defaultValue={paper?.receivedOn ?? dayFromNow()} error={form.fields.receivedOn} />
        </div>
      ) : (
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field
            label={kind === 'license' ? 'Issued by' : 'Insurance company'}
            name="issuer"
            maxLength={200}
            autoComplete="off"
            defaultValue={paper?.issuer ?? ''}
            error={form.fields.issuer}
          />
          <Field
            label={kind === 'license' ? 'License number' : 'Policy number'}
            name="number"
            maxLength={100}
            autoComplete="off"
            defaultValue={paper?.number ?? ''}
            error={form.fields.number}
          />
          <Field label="Expires on" name="expiresOn" {...date} defaultValue={paper?.expiresOn ?? ''} hint="The last day it is good." error={form.fields.expiresOn} />
        </div>
      )}
      <FormError>{form.message}</FormError>
      <div className="flex flex-wrap gap-3">
        <Button inline pending={form.pending}>
          {submitLabel}
        </Button>
        <Button type="button" kind="secondary" inline disabled={form.pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
