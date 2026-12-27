import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ManagerOnly, Waiting } from '@/components/gate';
import { PRICE_LISTS, isPriceList } from '@/lib/price-list';
import { PriceListPage } from './price-list-page';

export async function generateMetadata({ params }: PageProps<'/price-list/[list]'>): Promise<Metadata> {
  const { list } = await params;
  return isPriceList(list) ? { title: PRICE_LISTS[list].title } : {};
}

export default async function Page({ params }: PageProps<'/price-list/[list]'>) {
  const { list } = await params;
  if (!isPriceList(list)) notFound();
  return (
    <ManagerOnly>
      <Suspense fallback={<Waiting />}>
        <PriceListPage key={list} list={list} />
      </Suspense>
    </ManagerOnly>
  );
}
