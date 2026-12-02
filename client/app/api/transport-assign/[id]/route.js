import { TransportAssignVehicle } from '@/lib/models';
import { createItemHandlers } from '@/lib/crudHandler';

export const dynamic = 'force-dynamic';
export const { GET, PUT, PATCH, DELETE } = createItemHandlers(TransportAssignVehicle);
