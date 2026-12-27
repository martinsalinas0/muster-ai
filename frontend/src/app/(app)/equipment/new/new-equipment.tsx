'use client';

import { useSearchParams } from 'next/navigation';
import { Redirect } from '@/components/gate';
import { EquipmentForm } from '../equipment-form';

/** For a customer (`?customer=`), or for a job and its customer (`?job=`). */
export function NewEquipment() {
  const params = useSearchParams();
  const jobId = params.get('job');
  const customerId = params.get('customer');
  if (jobId) return <EquipmentForm owner={{ jobId }} back={`/jobs/${encodeURIComponent(jobId)}`} />;
  if (customerId) return <EquipmentForm owner={{ customerId }} back={`/customers/${encodeURIComponent(customerId)}`} />;
  return <Redirect to="/" />;
}
