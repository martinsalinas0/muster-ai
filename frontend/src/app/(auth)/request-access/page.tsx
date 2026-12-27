import type { Metadata } from 'next';
import { readPlan } from '@/lib/plans';
import { AccessForm } from './access-form';

export const metadata: Metadata = { title: 'Request access' };

export default async function Page({ searchParams }: PageProps<'/request-access'>) {
  return <AccessForm plan={readPlan((await searchParams).plan)} />;
}
