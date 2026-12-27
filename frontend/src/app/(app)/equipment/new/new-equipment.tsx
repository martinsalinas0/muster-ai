'use client';

import { useSearchParams } from 'next/navigation';
import { Redirect } from '@/components/gate';
import { EquipmentForm } from '../equipment-form';

/** For a customer (`?customer=`), perhaps at one of their places (`&place=`), or for a job and its customer (`?job=`). */
export function NewEquipment() {
  const params = useSearchParams();
  const jobId = params.get('job');
  const customerId = params.get('customer');
  if (jobId) return <EquipmentForm owner={{ jobId }} back={`/jobs/${encodeURIComponent(jobId)}`} />;
  const placeId = params.get('place') ?? undefined;
  if (customerId) {
    const customer = `/customers/${encodeURIComponent(customerId)}`;
    const back = placeId ? `${customer}/places/${encodeURIComponent(placeId)}` : customer;
    return <EquipmentForm owner={{ customerId }} startPlaceId={placeId} back={back} />;
  }
  return <Redirect to="/" />;
}
