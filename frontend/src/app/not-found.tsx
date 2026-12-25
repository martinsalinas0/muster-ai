import Link from 'next/link';
import { linkClass } from '@/components/ui';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-12">
      <h1 className="text-4xl">Page not found</h1>
      <p className="mt-4 text-lg">
        <Link href="/" className={linkClass}>
          Go to Muster
        </Link>
      </p>
    </main>
  );
}
