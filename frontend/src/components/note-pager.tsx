import { linkClass } from '@/components/ui';
import type { Page } from '@/lib/jobs';

const textButton = `cursor-pointer ${linkClass}`;

/** Turns the pages of a list inside a page, without changing the address. */
export function NotePager({
  pagination: { page, totalPages },
  onTurn,
  what = 'notes',
}: {
  pagination: Page<unknown>['pagination'];
  onTurn: (page: number) => void;
  what?: 'notes' | 'changes' | 'jobs' | 'quotes' | 'invoices' | 'places';
}) {
  // Places are not in order of time.
  const [before, after] = what === 'places' ? ['Previous', 'More'] : ['Newer', 'Older'];
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={`Pages of ${what}`} className="mt-4 flex justify-between text-lg">
      <span>
        {page > 1 && (
          <button type="button" className={textButton} onClick={() => onTurn(page - 1)}>
            {before} {what}
          </button>
        )}
      </span>
      <span>
        {page < totalPages && (
          <button type="button" className={textButton} onClick={() => onTurn(page + 1)}>
            {after} {what}
          </button>
        )}
      </span>
    </nav>
  );
}
