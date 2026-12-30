'use client';

import { useEffect, useState } from 'react';

/**
 * The token of a private link, from after the "#" in the address. It stays in
 * the address so that reloading works. Null until it has been read, and empty
 * if there is none.
 */
export function useLinkToken(): string | null {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setToken(new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '');
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return token;
}

/** The same for a link that changes a login: the token is taken out of the address bar and the browser's history. */
export function useHiddenToken(): string | null {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const read = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get('token');
      if (found) {
        window.history.replaceState(null, '', window.location.pathname);
        setToken(found);
      } else {
        setToken((current) => current ?? '');
      }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return token;
}
