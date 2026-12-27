'use client';

import { UserOnly } from '@/components/gate';
import { EquipmentForm } from '../../equipment-form';
import { WithEquipment } from '../../with-equipment';

export function EditEquipment({ id }: { id: string }) {
  return (
    <UserOnly>
      {() => (
        <WithEquipment id={id}>
          {(equipment) => <EquipmentForm equipment={equipment} back={`/equipment/${equipment.id}`} />}
        </WithEquipment>
      )}
    </UserOnly>
  );
}
