import { MarksRegister } from '@/lib/models';
import { createCollectionHandlers } from '@/lib/crudHandler';

export const dynamic = 'force-dynamic';
export const { GET, POST } = createCollectionHandlers(MarksRegister, {
  buildFilter: (sp) => {
    const f = {};
    if (sp.get('examId')) f.examId = sp.get('examId');
    if (sp.get('classId')) f.classId = sp.get('classId');
    if (sp.get('sectionId')) f.sectionId = sp.get('sectionId');
    if (sp.get('subjectId')) f.subjectId = sp.get('subjectId');
    return f;
  }
});
