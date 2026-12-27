import { linkClass } from '@/components/ui';
import type { Page } from '@/lib/jobs';

const textButton = `cursor-pointer ${linkClass}`;

export function NotePager({
  pagination: { page, totalPages },
  onTurn,
  what = 'notes',
}: {
  pagination: Page<unknown>['pagination'];
  onTurn: (page: number) => void;
  what?: 'notes' | 'changes';
}) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={what === 'notes' ? 'Note pages' : 'History pages'} className="mt-4 flex justify-between text-lg">
      <span>
        {page > 1 && (
          <button type="button" className={textButton} onClick={() => onTurn(page - 1)}>
            Newer {what}
          </button>
        )}
      </span>
      <span>
        {page < totalPages && (
          <button type="button" className={textButton} onClick={() => onTurn(page + 1)}>
            Older {what}
          </button>
        )}
      </span>
    </nav>
  );
}
