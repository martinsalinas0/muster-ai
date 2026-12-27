import type { Metadata } from 'next';
import { RequestPage } from './request-page';

export const metadata: Metadata = { title: 'Request work' };

export default async function Page({ params }: PageProps<'/request/[code]'>) {
  const { code } = await params;
  return <RequestPage code={code} />;
}
