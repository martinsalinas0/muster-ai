'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

interface Props {
  path: string;
  alt: string;
  className?: string;
  /** How to get the picture. It must be the same function every time. */
  load?: (path: string) => Promise<Blob>;
}

const photoFile = (path: string) => api.file(`${path}/file`);

/** A picture from the API, loaded once it is about to be seen. */
export function PhotoImage({ path, alt, className = '', load = photoFile }: Props) {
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
    load(path).then(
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
  }, [near, path, load]);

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
