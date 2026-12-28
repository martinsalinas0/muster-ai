import { monthText, niceTop, shortMonth } from '@/lib/reports';

// Told apart with any kind of color blindness, and dark enough against white.
const COLORS = ['bg-brand-dark', 'bg-[#0369a1]'];

interface Props {
  title: string;
  /** One or two things to compare in every month. */
  series: { label: string; values: number[] }[];
  months: string[];
  format: (value: number) => string;
  /** The smallest number the top of the chart can be. */
  least: number;
}

/**
 * Bars by month. Pointing at a month shows its numbers. Screen readers skip it, so the page
 * must list the same numbers below it.
 */
export function MonthChart({ title, series, months, format, least }: Props) {
  const top = niceTop(Math.max(least, ...series.flatMap(({ values }) => values)));
  // At most about twelve labels fit on a phone.
  const every = Math.ceil(months.length / 12);
  return (
    <figure aria-hidden className="mt-8">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <span className="font-display text-2xl font-bold">{title}</span>
        <span className="flex gap-5">
          {series.length > 1 && series.map(({ label }, i) => (
            <span key={label} className="flex items-center gap-2">
              <span className={`size-3 rounded-xs ${COLORS[i]}`} />
              {label}
            </span>
          ))}
        </span>
      </figcaption>
      <div className="mt-4 flex gap-2">
        <div className="flex h-52 flex-col justify-between text-right text-sm text-stone-600 tabular-nums">
          {[top, top / 2, 0].map((value) => (
            <span key={value} className="h-0 leading-0">
              {format(value)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-52 border-b border-stone-500">
            <div className="absolute inset-x-0 top-0 border-t border-stone-200" />
            <div className="absolute inset-x-0 top-1/2 border-t border-stone-200" />
            <div className="absolute inset-0 flex">
              {months.map((month, m) => (
                <div key={month} className="group relative flex min-w-0 flex-1 items-end justify-center gap-0.5 hover:bg-stone-100">
                  {series.map(({ label, values }, i) => (
                    <div
                      key={label}
                      className={`w-[36%] max-w-6 rounded-t-sm ${COLORS[i]}`}
                      style={{ height: `${((values[m] ?? 0) / top) * 100}%` }}
                    />
                  ))}
                  <div
                    className={`pointer-events-none absolute top-0 z-10 hidden rounded-sm bg-charcoal px-3 py-2 text-sm whitespace-nowrap text-white group-hover:block ${
                      m < months.length / 2 ? 'left-full ml-1' : 'right-full mr-1'
                    }`}
                  >
                    <span className="block font-semibold">{monthText(month)}</span>
                    {series.map(({ label, values }) => (
                      <span key={label} className="flex justify-between gap-4 tabular-nums">
                        <span>{label}</span>
                        <span>{format(values[m] ?? 0)}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex text-sm text-stone-600">
            {months.map((month, m) => (
              <span key={month} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
                {m % every === 0 && (
                  <>
                    <span className="sm:hidden">{months.length > 6 ? shortMonth(month).slice(0, 1) : shortMonth(month)}</span>
                    <span className="hidden sm:inline">{shortMonth(month)}</span>
                  </>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
