'use client';

import type { ReactNode } from 'react';
import { WithRecord } from '@/components/with-record';
import type { Equipment } from '@/lib/equipment';

export function WithEquipment({ id, children }: { id: string; children: (equipment: Equipment) => ReactNode }) {
  return (
    <WithRecord<Equipment>
      path={`/equipment/${encodeURIComponent(id)}`}
      missing="Equipment not found"
      back={{ href: '/', label: 'Back to the start' }}
    >
      {children}
    </WithRecord>
  );
}
