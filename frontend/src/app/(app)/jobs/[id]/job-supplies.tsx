'use client';

import { useState } from 'react';
import { Problem, Waiting, isManager } from '@/components/gate';
import { PriceListPicker } from '@/components/price-list-picker';
import { Button, Field, FormError, linkClass } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { loadAll } from '@/lib/calendar';
import { formatTime } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { useSession } from '@/lib/session';
import { quantityText, readSupplyForm, setGot, type Supply } from '@/lib/supplies';
import { useForm } from '@/lib/use-form';
import { useLoad } from '@/lib/use-load';

/** What has to be bought or brought for this job. For staff. It is on the shopping list too. */
export function JobSupplies({ jobId }: { jobId: string }) {
  const path = `/jobs/${jobId}/supplies`;
  const { data, error, reload } = useLoad<Supply[]>(path, loadAll);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState(0);

  async function run(id: string, work: () => Promise<unknown>) {
    setBusy(id);
    setProblem(null);
    try {
      await work();
    } catch (err) {
      setProblem(messageFor(err));
    } finally {
      setBusy(null);
      reload();
    }
  }

  return (
    <section aria-labelledby="supplies" className="mt-10 max-w-3xl border-t-2 border-stone-200 pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="supplies" className="text-2xl">
          Parts to get
        </h2>
        {data && data.length > 0 && (
          <p role="status" className="text-stone-600">
            {data.filter((supply) => supply.gotAt).length} of {data.length} ready
          </p>
        )}
      </div>
      {error ? (
        <Problem message={messageFor(error)} retry={reload} />
      ) : !data ? (
        <Waiting />
      ) : data.length === 0 ? (
        <p className="mt-2 text-lg text-stone-600">Nothing yet. What you add here also goes on the shopping list.</p>
      ) : (
        <ul className="mt-3 border-t border-stone-300">
          {data.map((supply) => (
            <li key={supply.id} className="flex items-start gap-3 border-b border-stone-300">
              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 py-3">
                <input
                  type="checkbox"
                  checked={(busy === supply.id) !== (supply.gotAt !== null)}
                  disabled={busy !== null}
                  onChange={() => run(supply.id, () => setGot([supply], supply.gotAt === null))}
                  className="mt-0.5 size-6 shrink-0 cursor-pointer accent-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700"
                />
                <span className="min-w-0 break-words">
                  <span className="block text-lg">{quantityText(supply.quantity, supply.name)}</span>
                  {supply.gotAt && (
                    <span className="block text-sm text-stone-600">
                      {supply.gotByName}, {formatTime(supply.gotAt)}
                    </span>
                  )}
                </span>
              </label>
              <button
                type="button"
                aria-label={`Remove ${supply.name}`}
                disabled={busy !== null}
                onClick={() => run(`remove ${supply.id}`, () => api.request('DELETE', `${path}/${supply.id}`))}
                className={`shrink-0 cursor-pointer py-3 ${linkClass}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <FormError>{problem}</FormError>
      {data && (
        <AddSupply
          // A new form each time, so it starts empty.
          key={added}
          path={path}
          onAdded={() => {
            setAdded((n) => n + 1);
            reload();
          }}
        />
      )}
    </section>
  );
}

function AddSupply({ path, onAdded }: { path: string; onAdded: () => void }) {
  const { state } = useSession();
  const [name, setName] = useState('');
  const [picking, setPicking] = useState(false);
  const form = useForm(async (values) => {
    const read = readSupplyForm(values);
    if ('errors' in read) throw new ApiError(0, 'VALIDATION_ERROR', 'Invalid form', read.errors);
    await api.request('POST', path, read.body);
    onAdded();
  });
  return (
    <form method="post" onSubmit={form.onSubmit} className="mt-5 space-y-3">
      <div className="grid grid-cols-[1fr_5rem] items-start gap-3 sm:grid-cols-[1fr_6rem_auto]">
        <Field
          label="Add a part"
          name="name"
          maxLength={200}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          error={form.fields.name}
        />
        <Field label="How many" name="quantity" inputMode="numeric" maxLength={4} autoComplete="off" defaultValue="1" error={form.fields.quantity} />
        <div className="col-span-2 sm:col-span-1 sm:pt-7.5">
          <Button kind="secondary" pending={form.pending}>
            Add part
          </Button>
        </div>
      </div>
      {/* Only owners and admins may see the price list. */}
      {state.status === 'user' && isManager(state.user) && (
        <button type="button" className={`cursor-pointer ${linkClass}`} onClick={() => setPicking(true)}>
          Pick from the price list
        </button>
      )}
      <FormError>{form.message}</FormError>
      {picking && (
        <PriceListPicker
          kind="part"
          onClose={() => setPicking(false)}
          onPick={(item) => {
            setName(item.name);
            setPicking(false);
          }}
        />
      )}
    </form>
  );
}
