import { linkClass } from '@/components/ui';
import type { Page } from '@/lib/jobs';

const textButton = `cursor-pointer ${linkClass}`;

export function NotePager({
  pagination: { page, totalPages },
  onTurn,
}: {
  pagination: Page<unknown>['pagination'];
  onTurn: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Note pages" className="mt-4 flex justify-between text-lg">
      <span>
        {page > 1 && (
          <button type="button" className={textButton} onClick={() => onTurn(page - 1)}>
            Newer notes
          </button>
        )}
      </span>
      <span>
        {page < totalPages && (
          <button type="button" className={textButton} onClick={() => onTurn(page + 1)}>
            Older notes
          </button>
        )}
      </span>
    </nav>
  );
}
