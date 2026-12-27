'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

/** A picture from the API, loaded once it is about to be seen. */
export function PhotoImage({ path, alt, className = '' }: { path: string; alt: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [shown, setShown] = useState<{ path: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setNear(true);
      },
      { rootMargin: '200px' },
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    let current = true;
    let url: string | null = null;
    api.file(`${path}/file`).then(
      (blob) => {
        if (!current) return;
        url = URL.createObjectURL(blob);
        setShown({ path, url });
      },
      () => {
        if (current) setShown({ path, url: null });
      },
    );
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [near, path]);

  const ready = shown?.path === path ? shown : null;
  return (
    <span ref={box} className={`flex items-center justify-center bg-stone-200 text-sm text-stone-700 ${className}`}>
      {ready?.url ? (
        <img src={ready.url} alt={alt} className="size-full [object-fit:inherit]" />
      ) : (
        <span className="p-2 text-center">{ready ? 'This photo could not be loaded' : 'Loading...'}</span>
      )}
    </span>
  );
}
