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
