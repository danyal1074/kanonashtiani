import { get } from './db.js';
import { counselorCanSee } from './counselor-access.js';

export function canReadStudentReport(user, studentId) {
  if (user.role === 'admin') return true;
  const student = get("SELECT s.grade,s.class_id,u.center_id FROM students s JOIN users u ON u.id=s.user_id WHERE s.user_id=? AND u.role='student'",studentId);
  if (!student || student.center_id !== user.center_id) return false;
  if (user.role === 'manager') return true;
  if (user.role === 'student') return user.id === studentId;
  if (user.role === 'parent') return Boolean(get('SELECT 1 FROM parent_children WHERE parent_id=? AND student_id=?',user.id,studentId));
  if (user.role === 'teacher' && get(`SELECT 1 WHERE EXISTS(SELECT 1 FROM teacher_classes WHERE teacher_id=? AND class_id=?) OR EXISTS(SELECT 1 FROM schedule WHERE teacher_id=? AND class_id=?)`,user.id,student.class_id,user.id,student.class_id)) return true;
  return counselorCanSee(user,student);
}
