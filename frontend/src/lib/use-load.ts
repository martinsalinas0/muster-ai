'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from './api';

interface Result<T> {
  key: string;
  data?: T;
  error?: ApiError;
}

const get = <T>(path: string) => api.request<T>('GET', path);

/**
 * Loads data for a page. While a new path loads, `data` is still the previous
 * answer, so a list does not flash empty. Answers that arrive late are dropped.
 * `load` must be the same function every time.
 */
export function useLoad<T>(path: string, load: (path: string) => Promise<T> = get) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const key = `${attempt} ${path}`;

  useEffect(() => {
    let current = true;
    load(path).then(
      (data) => {
        if (current) setResult({ key, data });
      },
      (err: unknown) => {
        const error = err instanceof ApiError ? err : new ApiError(0, 'UNKNOWN', 'Something went wrong');
        if (current) setResult({ key, error });
      },
    );
    return () => {
      current = false;
    };
  }, [key, path, load]);

  const loading = result?.key !== key;
  return {
    data: result?.data,
    error: loading ? undefined : result?.error,
    loading,
    reload: useCallback(() => setAttempt((n) => n + 1), []),
  };
}
