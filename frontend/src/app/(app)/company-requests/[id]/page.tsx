import type { Metadata } from 'next';
import { OperatorOnly } from '@/components/gate';
import { CompanyRequestDetails } from './company-request-details';

export const metadata: Metadata = { title: 'Company request' };

export default async function Page({ params }: PageProps<'/company-requests/[id]'>) {
  const { id } = await params;
  return (
    <OperatorOnly>
      <CompanyRequestDetails key={id} id={id} />
    </OperatorOnly>
  );
}
