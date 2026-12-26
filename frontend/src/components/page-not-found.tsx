import Link from 'next/link';
import { linkClass } from './ui';

export function PageNotFound() {
  return (
    <>
      <h1 className="text-4xl">Page not found</h1>
      <p className="mt-4 text-lg">
        <Link href="/" className={linkClass}>
          Go to Muster
        </Link>
      </p>
    </>
  );
}
