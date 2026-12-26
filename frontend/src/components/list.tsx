import Link from 'next/link';
import type { Page } from '@/lib/jobs';
import { linkClass } from './ui';

/** The look of a search box or menu above a list. */
export const filterClass =
  'h-12 min-w-0 rounded-sm border-2 border-stone-400 bg-white px-3 text-base outline-none placeholder:text-stone-500 focus:border-charcoal';

export function SearchButton() {
  return (
    <button className="h-12 cursor-pointer rounded-sm bg-charcoal px-6 font-semibold text-white hover:bg-stone-700 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700">
      Search
    </button>
  );
}

/** Links between the pages of a list, or a way back from a page that is empty. */
export function Pager({ data, href }: { data: Page<unknown>; href: (page: number) => string }) {
  const { page, totalPages } = data.pagination;
  if (data.items.length === 0) {
    return (
      <p className="py-5 text-lg">
        There is nothing on this page.{' '}
        <Link href={href(1)} className={linkClass}>
          Go to the first page
        </Link>
      </p>
    );
  }
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-6 flex justify-between text-lg">
      <span>
        {page > 1 && (
          <Link href={href(page - 1)} className={linkClass}>
            Previous page
          </Link>
        )}
      </span>
      <span>
        {page < totalPages && (
          <Link href={href(page + 1)} className={linkClass}>
            Next page
          </Link>
        )}
      </span>
    </nav>
  );
}
