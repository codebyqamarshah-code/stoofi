import { OnlineExam } from '@/lib/models';
import { createCollectionHandlers } from '@/lib/crudHandler';

export const dynamic = 'force-dynamic';

export const { GET, POST } = createCollectionHandlers(OnlineExam, {
  buildFilter: (sp) => {
    const f = {};
    if (sp.get('classId')) f.classId = sp.get('classId');
    if (sp.get('subjectId')) f.subjectId = sp.get('subjectId');
    if (sp.get('status')) f.status = sp.get('status');
    return f;
  },
  beforeCreate: (body) => {
    const payload = { ...body };
    if (!payload.examCode) {
      payload.examCode = 'EXAM-' + Math.random().toString(36).substring(2, 8).toUpperCase();
    }
    if (Array.isArray(payload.questions) && payload.questions.length > 0) {
      payload.totalMarks = payload.questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0);
    }
    return payload;
  }
});
