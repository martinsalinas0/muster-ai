'use client';

import { directionsHref } from '@/lib/directions';
import { None } from './detail';
import { linkClass } from './ui';

/** An address with a link to directions, inside a `Detail`. Only for pages that load their data in the browser. */
export function Address({ address }: { address: string | null }) {
  if (!address) return <None>None</None>;
  return (
    <>
      <span className="block whitespace-pre-line">{address}</span>
      <a href={directionsHref(address)} target="_blank" rel="noreferrer" className={`inline-block py-1 ${linkClass}`}>
        Directions
      </a>
    </>
  );
}
