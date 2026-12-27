import { PERIODS, rangeOf, rangeProblem, type Range } from '@/lib/exports';
import { Field } from './ui';

/** Picks a period, or any two days. */
export function DateRange({ range, onChange }: { range: Range; onChange: (range: Range) => void }) {
  const problem = rangeProblem(range);
  return (
    <fieldset className="mt-5 rounded-sm border-2 border-stone-300 p-4">
      <legend className="px-1 font-display text-2xl font-bold">Dates</legend>
      <div className="flex flex-wrap gap-3">
        {PERIODS.map(({ id, label }) => {
          const its = rangeOf(id);
          const chosen = its.from === range.from && its.to === range.to;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={chosen}
              onClick={() => onChange(its)}
              className={`cursor-pointer rounded-sm border-2 px-4 py-2 font-semibold hover:border-charcoal focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700 ${
                chosen ? 'border-brand bg-orange-50' : 'border-stone-400'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="First day" name="from" type="date" max="9999-12-31" value={range.from} onChange={(e) => onChange({ ...range, from: e.target.value })} />
        <Field label="Last day" name="to" type="date" max="9999-12-31" value={range.to} onChange={(e) => onChange({ ...range, to: e.target.value })} />
      </div>
      {problem && <p className="mt-3 font-medium text-red-700">{problem}</p>}
    </fieldset>
  );
}
