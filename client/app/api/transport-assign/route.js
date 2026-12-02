import { TransportAssignVehicle } from '@/lib/models';
import { createCollectionHandlers } from '@/lib/crudHandler';

export const dynamic = 'force-dynamic';
export const { GET, POST } = createCollectionHandlers(TransportAssignVehicle);
