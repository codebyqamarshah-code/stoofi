import { LMSCourse } from '@/lib/models';
import { createCollectionHandlers } from '@/lib/crudHandler';

export const dynamic = 'force-dynamic';
export const { GET, POST } = createCollectionHandlers(LMSCourse, {
  buildFilter: (sp) => (sp.get('status') ? { status: sp.get('status') } : {})
});
