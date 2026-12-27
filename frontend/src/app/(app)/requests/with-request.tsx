'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import type { FullRequest } from '@/lib/work-requests';

export function WithRequest({ id, children }: { id: string; children: (request: FullRequest) => ReactNode }) {
  return (
    <WithRecord<FullRequest>
      path={`/work-requests/${encodeURIComponent(id)}`}
      missing="Request not found"
      back={{ href: '/requests', label: 'All requests' }}
    >
      {children}
    </WithRecord>
  );
}
