'use client';

import { useSearchParams } from 'next/navigation';
import { readSlot } from '@/lib/calendar';
import { JobForm } from '../job-form';

export function NewJob() {
  return <JobForm slot={readSlot(useSearchParams())} />;
}
