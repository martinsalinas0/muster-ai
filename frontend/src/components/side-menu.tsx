'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from '@/lib/api';
import { currentCategory, currentLink, readMenuState, staffMenu, type Category, type MenuState } from '@/lib/menu';
import { isManager } from '@/lib/roles';
import {
  AccountIcon,
  CalendarIcon,
  ChecklistsIcon,
  ChevronIcon,
  CloseIcon,
  CollapseIcon,
  CompaniesIcon,
  HomeIcon,
  InvoicesIcon,
  JobsIcon,
  LogOutIcon,
  MenuIcon,
  ExportIcon,
  HelpIcon,
  ReportsIcon,
  PayIcon,
  PeopleIcon,
  PermissionsIcon,
  PricesIcon,
  QuotesIcon,
  RequestsIcon,
  RouteIcon,
  ShoppingIcon,
} from './icons';
import { SearchBox } from './search-box';

const icons = {
  home: HomeIcon,
  calendar: CalendarIcon,
  route: RouteIcon,
  requests: RequestsIcon,
  jobs: JobsIcon,
  shopping: ShoppingIcon,
  checklists: ChecklistsIcon,
  quotes: QuotesIcon,
  invoices: InvoicesIcon,
  pay: PayIcon,
  prices: PricesIcon,
  reports: ReportsIcon,
  export: ExportIcon,
  people: PeopleIcon,
  companies: CompaniesIcon,
};

// The outline sits inside, where the scrolling menu cannot cut it off.
const outline = 'focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-brand';
const row = `flex min-h-11 w-full cursor-pointer items-center gap-3 border-l-4 px-4 text-left font-semibold hover:bg-white/10 ${outline}`;
const marker = (here: boolean) => (here ? 'border-brand bg-white/10' : 'border-transparent');

const ACCOUNT = { href: '/account', label: 'Account', Icon: AccountIcon };
const HELP = { href: '/help', label: 'Help', Icon: HelpIcon };
const PERMISSIONS = { href: '/permissions', label: 'Permissions', Icon: PermissionsIcon };

const STORAGE_KEY = 'muster-menu';

/** The saved state of the menu. Browsers can block storage; then it lasts until the page reloads. */
function useMenuState(): [MenuState, (change: (now: MenuState) => MenuState) => void] {
  // Only shown once someone is logged in, so this never runs on the server.
  const [state, setState] = useState(() => {
    try {
      return readMenuState(localStorage.getItem(STORAGE_KEY));
    } catch {
      return readMenuState(null);
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Nothing to do: remembering is a convenience.
    }
  }, [state]);
  return [state, setState];
}

interface Leaving {
  onLeave: () => void;
  leaving: boolean;
}

interface MenuProps extends Leaving {
  menu: Category[];
  /** The links at the bottom. */
  settings: (typeof ACCOUNT)[];
  open: string[];
  onToggle: (id: string) => void;
  /** Icons only. */
  collapsed?: boolean;
  /** After choosing a page. */
  onChoose?: () => void;
}

function MenuBody({ menu, settings, open, onToggle, collapsed = false, onChoose, onLeave, leaving }: MenuProps) {
  const pathname = usePathname();
  const status = useSearchParams().get('status');
  const listId = useId();
  const here = currentCategory(menu, pathname);

  return (
    <>
      <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2">
        <ul>
          {menu.map((category) => {
            const { id, href, label, links } = category;
            const Icon = icons[id];
            const isHere = category === here;
            if (collapsed || links.length === 0) {
              return (
                <li key={id}>
                  <Link
                    href={href}
                    onClick={onChoose}
                    title={collapsed ? label : undefined}
                    aria-current={isHere ? (pathname === href ? 'page' : 'true') : undefined}
                    className={`${row} ${marker(isHere)}`}
                  >
                    <Icon />
                    <span className={collapsed ? 'sr-only' : ''}>{label}</span>
                  </Link>
                </li>
              );
            }
            const isOpen = open.includes(id);
            const chosen = isHere ? currentLink(category, pathname, status) : undefined;
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`${listId}-${id}`}
                  aria-current={isHere && !(isOpen && chosen) ? 'true' : undefined}
                  onClick={() => onToggle(id)}
                  className={`${row} ${marker(isHere && !(isOpen && chosen))}`}
                >
                  <Icon />
                  <span className="flex-1">{label}</span>
                  <ChevronIcon className={`size-4 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-90' : ''}`} />
                </button>
                <ul id={`${listId}-${id}`} hidden={!isOpen} className="pb-2">
                  {links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        onClick={onChoose}
                        aria-current={link === chosen ? 'page' : undefined}
                        className={`flex min-h-10 items-center border-l-4 pr-4 pl-13 hover:bg-white/10 ${outline} ${marker(link === chosen)} ${
                          link === chosen ? 'font-semibold' : 'text-stone-300'
                        }`}
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t border-stone-600 py-2">
        {settings.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onChoose}
            title={collapsed ? label : undefined}
            aria-current={pathname === href ? 'page' : undefined}
            className={`${row} ${marker(pathname === href)}`}
          >
            <Icon />
            <span className={collapsed ? 'sr-only' : ''}>{label}</span>
          </Link>
        ))}
        <button
          type="button"
          onClick={() => {
            onChoose?.();
            onLeave();
          }}
          disabled={leaving}
          title={collapsed ? 'Log out' : undefined}
          className={`${row} border-transparent disabled:opacity-60`}
        >
          <LogOutIcon />
          <span className={collapsed ? 'sr-only' : ''}>Log out</span>
        </button>
      </div>
    </>
  );
}

/** The frame of every page for owners, admins, and employees: a top bar and the side menu. */
export function StaffFrame({
  user,
  companyName,
  children,
  ...leave
}: Leaving & { user: User; companyName: string; children: ReactNode }) {
  const pathname = usePathname();
  const menu = useMemo(() => staffMenu(user), [user]);
  const [{ collapsed, open }, change] = useMenuState();
  const dialog = useRef<HTMLDialogElement>(null);
  const hereId = currentCategory(menu, pathname)?.id;

  // Arriving in a category opens it. It can still be closed by hand.
  useEffect(() => {
    if (hereId) change((now) => (now.open.includes(hereId) ? now : { ...now, open: [...now.open, hereId] }));
  }, [hereId, change]);

  // The small-screen menu would block the page if it stayed open on a widened window.
  useEffect(() => {
    const wide = matchMedia('(min-width: 64rem)');
    const close = () => dialog.current?.close();
    wide.addEventListener('change', close);
    return () => wide.removeEventListener('change', close);
  }, []);

  const shared = {
    menu,
    settings: isManager(user) ? [PERMISSIONS, ACCOUNT, HELP] : [ACCOUNT, HELP],
    open,
    onToggle: (id: string) =>
      change((now) => ({
        ...now,
        open: now.open.includes(id) ? now.open.filter((each) => each !== id) : [...now.open, id],
      })),
    ...leave,
  };

  return (
    <>
      <header className="z-10 border-b-4 border-brand bg-charcoal text-white lg:sticky lg:top-0 print:hidden">
        <div className="flex h-15 items-center gap-4 px-5">
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
            className={`-ml-2 flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-sm px-2 font-semibold hover:bg-white/10 lg:hidden ${outline}`}
          >
            <MenuIcon />
            Menu
          </button>
          <Link href="/" className={`font-display text-3xl font-bold ${outline}`}>
            Muster
          </Link>
          <span className="min-w-0 flex-1 truncate text-right text-stone-300">{companyName}</span>
          <SearchBox />
        </div>
      </header>

      <dialog
        ref={dialog}
        aria-label="Menu"
        onClick={(event) => {
          // Only the darkened page around the menu counts as the dialog itself.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-charcoal text-white transition-transform duration-200 backdrop:bg-black/50 motion-reduce:transition-none lg:hidden print:hidden starting:open:-translate-x-full"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-15 shrink-0 items-center justify-between border-b border-stone-600 pr-2 pl-5">
            <span className="font-display text-3xl font-bold">Muster</span>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => dialog.current?.close()}
              className={`flex size-11 cursor-pointer items-center justify-center rounded-sm hover:bg-white/10 ${outline}`}
            >
              <CloseIcon />
            </button>
          </div>
          <Suspense>
            <MenuBody {...shared} onChoose={() => dialog.current?.close()} />
          </Suspense>
        </div>
      </dialog>

      <div className="lg:flex print:block">
        <aside
          className={`sticky top-16 hidden h-[calc(100dvh-4rem)] shrink-0 flex-col bg-charcoal text-white lg:flex print:hidden ${
            collapsed ? 'w-16' : 'w-60'
          }`}
        >
          <button
            type="button"
            onClick={() => change((now) => ({ ...now, collapsed: !now.collapsed }))}
            title={collapsed ? 'Expand menu' : undefined}
            className={`${row} shrink-0 border-transparent text-stone-300`}
          >
            <CollapseIcon className={`size-6 ${collapsed ? 'rotate-180' : ''}`} />
            <span className={collapsed ? 'sr-only' : ''}>{collapsed ? 'Expand menu' : 'Collapse menu'}</span>
          </button>
          <Suspense>
            <MenuBody {...shared} collapsed={collapsed} />
          </Suspense>
        </aside>
        <main className="mx-auto w-full max-w-5xl min-w-0 px-5 py-8">{children}</main>
      </div>
    </>
  );
}
