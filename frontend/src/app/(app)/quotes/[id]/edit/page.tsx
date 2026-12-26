import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { EditQuote } from './edit-quote';

export const metadata: Metadata = { title: 'Edit quote' };

export default async function Page({ params }: PageProps<'/quotes/[id]/edit'>) {
  const { id } = await params;
  return (
    <ManagerOnly>
      <EditQuote key={id} id={id} />
    </ManagerOnly>
  );
}
