import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { RequestDetails } from './request-details';

export const metadata: Metadata = { title: 'Request' };

export default async function Page({ params }: PageProps<'/requests/[id]'>) {
  const { id } = await params;
  return (
    <ManagerOnly>
      <RequestDetails key={id} id={id} />
    </ManagerOnly>
  );
}
