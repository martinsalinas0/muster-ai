import type { Metadata } from 'next';
import { ManagerOnly } from '@/components/gate';
import { StatementPage } from './statement-page';

export const metadata: Metadata = { title: 'Statement' };

export default async function Page({ params }: PageProps<'/customers/[id]/statement'>) {
  const { id } = await params;
  return (
    <ManagerOnly>
      <StatementPage key={id} customerId={id} />
    </ManagerOnly>
  );
}
