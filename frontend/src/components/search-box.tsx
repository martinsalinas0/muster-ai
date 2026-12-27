'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { messageFor } from '@/lib/messages';
import { MIN_SEARCH, searchKinds, searchPath, type SearchAnswer } from '@/lib/search';
import { SearchIcon } from './icons';
import { FormError, controlClass, linkClass } from './ui';

/** A button in the top bar that opens a search through everything at once. */
export function SearchBox() {
  const dialog = useRef<HTMLDialogElement>(null);
  // A new search each time it opens.
  const [opened, setOpened] = useState(0);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpened((n) => n + 1);
          dialog.current?.showModal();
        }}
        className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-sm border-2 border-stone-500 px-3 font-semibold hover:border-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand sm:w-64"
      >
        <SearchIcon className="size-5" />
        <span className="sr-only sm:not-sr-only">Search</span>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search"
        onClick={(event) => {
          // Only the darkened page around it counts as the dialog itself.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="mx-auto mt-4 mb-auto w-[calc(100vw-2rem)] max-w-2xl rounded-sm bg-white text-charcoal backdrop:bg-black/50 sm:mt-16 print:hidden"
      >
        {opened > 0 && <Search key={opened} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

interface Result {
  text: string;
  answer?: SearchAnswer;
  error?: string;
}

function Search({ onClose }: { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const text = typed.trim();
  const enough = text.length >= MIN_SEARCH;
  const current = result?.text === text ? result : null;

  useEffect(() => input.current?.focus(), []);

  useEffect(() => {
    if (!enough) return;
    let wanted = true;
    const timer = setTimeout(() => {
      api.request<SearchAnswer>('GET', searchPath(text)).then(
        (answer) => wanted && setResult({ text, answer }),
        (err: unknown) => wanted && setResult({ text, error: messageFor(err) }),
      );
    }, 250);
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [text, enough]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Enter opens the first match, once it belongs to what was typed.
    if (current?.answer) results.current?.querySelector('a')?.click();
  }

  const groups = enough ? (current?.answer?.groups ?? []) : [];
  return (
    <div className="flex max-h-[85dvh] flex-col">
      <form role="search" onSubmit={onSubmit} className="flex items-center gap-3 border-b-2 border-stone-200 p-4">
        <input
          ref={input}
          type="search"
          aria-label="Search everything"
          placeholder="Name, job, address, or number"
          autoComplete="off"
          maxLength={200}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className={controlClass()}
        />
        <button type="button" onClick={onClose} className={`cursor-pointer ${linkClass}`}>
          Close
        </button>
      </form>
      <div ref={results} className="min-h-0 overflow-y-auto px-4 pb-4">
        <p role="status" className="py-3 text-stone-600">
          {!enough
            ? 'Finds customers, jobs, people, and, if you can see them, quotes and invoices.'
            : !current
              ? 'Searching...'
              : current.answer && groups.length === 0
                ? `Nothing matches "${text}".`
                : ''}
        </p>
        <FormError>{enough ? current?.error : null}</FormError>
        {groups.map(({ kind, total, items }) => {
          const { title, all, statuses } = searchKinds[kind];
          return (
            <section key={kind} aria-label={title} className="mb-4">
              <h2 className="text-xl">{title}</h2>
              <ul className="border-t border-stone-300">
                {items.map((item) => (
                  <li key={item.id} className="border-b border-stone-300">
                    <Link
                      href={`/${kind}/${item.id}`}
                      onClick={onClose}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 px-2 py-2.5 hover:bg-orange-50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-orange-700"
                    >
                      <span className="min-w-0 break-words">
                        <span className="font-semibold">{item.title}</span>
                        {item.detail && <span className="block text-stone-600">{item.detail}</span>}
                      </span>
                      {item.status && <span className="text-sm text-stone-600">{statuses?.[item.status]}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
              {total > items.length && (
                <p className="mt-2">
                  <Link href={all(text)} onClick={onClose} className={linkClass}>
                    See all {total}
                  </Link>
                </p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
