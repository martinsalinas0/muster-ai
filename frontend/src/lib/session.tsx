'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, api, type Company, type User } from './api';
import { messageFor } from './messages';

type State =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'error'; message: string }
  | { status: 'user'; user: User; company: Company };

interface SessionValue {
  state: State;
  reload: () => void;
  login: (input: Parameters<typeof api.login>[0]) => Promise<void>;
  register: (input: Parameters<typeof api.register>[0]) => Promise<void>;
  logout: () => Promise<void>;
  /** Shows a saved change to the person or their company. */
  update: (changed: { user?: User; company?: Company }) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const channel = useRef<BroadcastChannel | null>(null);
  // Only the newest change may set the state; slower, older ones are dropped.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    const set = (next: State) => {
      if (mine === latest.current) setState(next);
    };
    set({ status: 'loading' });
    try {
      const { user, company } = await api.me();
      set({ status: 'user', user, company });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) set({ status: 'guest' });
      else set({ status: 'error', message: messageFor(err) });
    }
  }, []);

  useEffect(() => {
    // Another tab logged in or out: start again from the shared cookie.
    const restart = () => {
      api.forget();
      void load();
    };
    api.onSessionLost(restart);
    const bc = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('muster-session');
    if (bc) bc.onmessage = restart;
    channel.current = bc;
    void load();
    return () => {
      bc?.close();
      channel.current = null;
      api.onSessionLost(() => {});
    };
  }, [load]);

  const value = useMemo<SessionValue>(() => {
    const change = (next: State) => {
      latest.current++;
      setState(next);
      channel.current?.postMessage('changed');
    };
    return {
      state,
      reload: () => void load(),
      login: async (input) => {
        const { user, company } = await api.login(input);
        change({ status: 'user', user, company });
      },
      register: async (input) => {
        const { user, company } = await api.register(input);
        change({ status: 'user', user, company });
      },
      update: (changed) => {
        latest.current++;
        setState((now) => (now.status === 'user' ? { ...now, ...changed } : now));
      },
      logout: async () => {
        await api.logout();
        change({ status: 'guest' });
      },
    };
  }, [state, load]);

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
