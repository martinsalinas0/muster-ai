'use client';

import { useState } from 'react';
import { ConfirmDelete } from '@/components/confirm';
import { Detail, None } from '@/components/detail';
import { Problem, Waiting } from '@/components/gate';
import { Button, Field, FormError, Select, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { COST_KINDS, costKindNames, readCostForm, type JobCost, type JobCostList } from '@/lib/job-costs';
import { priceText } from '@/lib/job-form';
import { formatMoney } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

const textButton = `cursor-pointer ${linkClass}`;

/** What the job cost and what is left of its price. For owners and admins. */
export function JobCosts({ jobId }: { jobId: string }) {
  const path = `/jobs/${jobId}/costs`;
  // A job has at most 100.
  const { data, error, reload } = useLoad<JobCostList>(`${path}?pageSize=100`);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');

  function changed(done: string) {
    setAdding(false);
    setMessage(done);
    reload();
  }

  return (
    <section aria-labelledby="costs" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <h2 id="costs" className="text-2xl">
        Costs and profit
      </h2>
      <p className="text-stone-600">Only owners and admins see this. Your employees&apos; pay is not counted.</p>
      <p role="status" className="min-h-6 text-stone-600">
        {message}
      </p>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : (
        <>
          <Totals totals={data.totals} />
          {data.items.length > 0 && (
            <ul className="mt-5 border-t border-stone-300">
              {data.items.map((cost) => (
                <Row key={cost.id} cost={cost} path={`${path}/${cost.id}`} onChanged={changed} />
              ))}
            </ul>
          )}
          <div className="mt-4">
            {adding ? (
              <CostForm
                submitLabel="Add cost"
                onCancel={() => setAdding(false)}
                onSubmit={async (body) => {
                  await api.request('POST', path, body);
                  changed('Cost added');
                }}
              />
            ) : (
              <Button
                kind="secondary"
                inline
                onClick={() => {
                  setMessage('');
                  setAdding(true);
                }}
              >
                Add a cost
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Totals({ totals: { priceCents, costCents, profitCents } }: Pick<JobCostList, 'totals'>) {
  const lost = profitCents !== null && profitCents < 0;
  return (
    <>
      <dl className="mt-2 grid grid-cols-2 gap-x-8 gap-y-4 tabular-nums sm:grid-cols-3">
        <Detail label="Price">{priceCents === null ? <None>Not set</None> : formatMoney(priceCents)}</Detail>
        <Detail label="Costs">{formatMoney(costCents)}</Detail>
        <Detail label={lost ? 'Loss' : 'Profit'}>
          {profitCents === null ? (
            <None>Needs a price</None>
          ) : (
            <span className={lost ? 'text-red-700' : 'text-green-800'}>{formatMoney(Math.abs(profitCents))}</span>
          )}
        </Detail>
      </dl>
      <p className="mt-2 text-sm text-stone-600">Profit is the job&apos;s price minus these costs, whether or not it was invoiced.</p>
    </>
  );
}

function Row({ cost, path, onChanged }: { cost: JobCost; path: string; onChanged: (message: string) => void }) {
  const [doing, setDoing] = useState<'edit' | 'delete' | null>(null);
  if (doing === 'edit') {
    return (
      <li className="border-b border-stone-300 py-4">
        <CostForm
          cost={cost}
          submitLabel="Save cost"
          onCancel={() => setDoing(null)}
          onSubmit={async (body) => {
            if (Object.keys(body).length > 0) await api.request('PATCH', path, body);
            setDoing(null);
            onChanged('Cost saved');
          }}
        />
      </li>
    );
  }
  return (
    <li className="space-y-2 border-b border-stone-300 py-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 break-words">
          <span className="font-semibold">{cost.description ?? costKindNames[cost.kind]}</span>
          {cost.description && <span className="block text-stone-600">{costKindNames[cost.kind]}</span>}
        </span>
        <span className="text-lg font-semibold tabular-nums">{formatMoney(cost.amountCents)}</span>
      </div>
      {doing === 'delete' ? (
        <ConfirmDelete
          path={path}
          question="Delete this cost?"
          consequence="This cannot be undone."
          confirm="Delete"
          cancel="Keep"
          onCancel={() => setDoing(null)}
          onDeleted={() => onChanged('Cost deleted')}
        />
      ) : (
        <p className="flex flex-wrap gap-x-5 gap-y-1">
          <button type="button" className={textButton} onClick={() => setDoing('edit')}>
            Edit
          </button>
          <button type="button" className={textButton} onClick={() => setDoing('delete')}>
            Delete
          </button>
          <span className="text-stone-600">{cost.updatedByName}</span>
        </p>
      )}
    </li>
  );
}

interface FormProps {
  cost?: JobCost;
  submitLabel: string;
  onSubmit: (body: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}

function CostForm({ cost, submitLabel, onSubmit, onCancel }: FormProps) {
  const form = useForm(async (values) => {
    const read = readCostForm(values, cost);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    await onSubmit(read.body);
  });
  return (
    <form method="post" aria-label={submitLabel} onSubmit={form.onSubmit} className="space-y-4 rounded-sm border-2 border-stone-300 p-4">
      <div className="grid items-start gap-4 sm:grid-cols-[10rem_minmax(0,1fr)_9rem]">
        <Select label="Kind" name="kind" defaultValue={cost?.kind ?? 'part'} error={form.fields.kind}>
          {COST_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {costKindNames[kind]}
            </option>
          ))}
        </Select>
        <Field
          label="What for (optional)"
          name="description"
          maxLength={200}
          autoComplete="off"
          defaultValue={cost?.description ?? ''}
          error={form.fields.description}
        />
        <Field
          label="Cost in dollars"
          name="amountCents"
          inputMode="decimal"
          autoComplete="off"
          required
          defaultValue={priceText(cost?.amountCents ?? null)}
          error={form.fields.amountCents}
        />
      </div>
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
