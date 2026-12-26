'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { api } from '@/lib/api';
import type { Page } from '@/lib/jobs';
import { messageFor } from '@/lib/messages';
import { personDetail, type Person } from '@/lib/people';
import { FieldFrame, controlClass, innerButtonClass } from './ui';

interface Props {
  label: string;
  /** The form field that receives the chosen person's id. */
  name: string;
  /** The API list to search, for example `/customers`. */
  path: '/customers' | '/employees' | '/contractors';
  value: Person | null;
  onChange: (person: Person | null) => void;
  required?: boolean;
  error?: string;
}

interface Answer {
  search: string;
  people: Person[];
  more: boolean;
  error?: string;
}

/** A search box that picks one person. Deactivated people are not offered. */
export function PersonPicker({ label, name, path, value, onChange, required, error }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  // Null unless the person is typing; then the box shows the chosen name.
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [answer, setAnswer] = useState<Answer | null>(null);

  const search = (text ?? '').trim();
  const current = answer?.search === search ? answer : null;
  const people = current?.people ?? [];

  useEffect(() => {
    if (!open) return;
    let wanted = true;
    const query = new URLSearchParams({ pageSize: '8' });
    if (path !== '/customers') query.set('isActive', 'true');
    if (search) query.set('search', search);
    const timer = setTimeout(
      () => {
        api.request<Page<Person>>('GET', `${path}?${query}`).then(
          ({ items, pagination }) => {
            if (wanted) setAnswer({ search, people: items, more: pagination.total > items.length });
          },
          (err: unknown) => {
            if (wanted) setAnswer({ search, people: [], more: false, error: messageFor(err) });
          },
        );
      },
      search ? 250 : 0,
    );
    return () => {
      wanted = false;
      clearTimeout(timer);
    };
  }, [open, path, search]);

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, id]);

  function show() {
    if (open) return;
    setAnswer(null);
    setActive(-1);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setText(null);
  }

  function choose(person: Person | null) {
    onChange(person);
    close();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return show();
      if (people.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(active < 0 && step < 0 ? people.length - 1 : (active + step + people.length) % people.length);
    } else if (event.key === 'Enter' && open) {
      // Never submits the form while the list is open.
      event.preventDefault();
      const person = people[active];
      if (person) choose(person);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
    }
  }

  return (
    <FieldFrame id={id} label={label} error={error}>
      <div className="relative">
        <input type="hidden" name={name} value={value?.id ?? ''} />
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && people[active] ? `${id}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-note` : undefined}
          autoComplete="off"
          placeholder="Type to search"
          maxLength={200}
          required={required}
          value={text ?? value?.name ?? ''}
          onClick={show}
          onChange={(e) => {
            const typed = e.target.value;
            show();
            setText(typed);
            // While typing, Enter takes the first match.
            setActive(typed.trim() ? 0 : -1);
            if (typed === '') onChange(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={close}
          className={`${controlClass(error)} placeholder:text-stone-500 ${value ? 'pr-18' : ''}`}
        />
        {value && (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={() => {
              choose(null);
              input.current?.focus();
            }}
            className={innerButtonClass}
          >
            Clear
          </button>
        )}
        {open && (
          <div
            // Keeps the focus in the box, so a click is not lost to the blur.
            onMouseDown={(e) => e.preventDefault()}
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-sm border-2 border-charcoal bg-white shadow-lg"
          >
            <ul id={`${id}-list`} role="listbox" aria-label={label}>
              {people.map((person, i) => {
                const detail = personDetail(person);
                return (
                  <li
                    key={person.id}
                    id={`${id}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onClick={() => choose(person)}
                    className={`cursor-pointer px-3 py-2.5 break-words hover:bg-orange-50 ${i === active ? 'bg-orange-100' : ''}`}
                  >
                    <span className="block font-semibold">{person.name}</span>
                    {detail && <span className="block text-sm text-stone-600">{detail}</span>}
                  </li>
                );
              })}
            </ul>
            <p role="status" className="px-3 text-stone-600 [&:not(:empty)]:py-2.5">
              {!current
                ? 'Searching...'
                : (current.error ??
                  (people.length === 0
                    ? search
                      ? 'No one matches.'
                      : 'There is no one to choose yet.'
                    : current.more
                      ? 'Type to see others.'
                      : null))}
            </p>
          </div>
        )}
      </div>
    </FieldFrame>
  );
}
