// Shared authorization for every counselor entry point, including student requests.
import { all, get, run } from './db.js';
import { fail } from './util.js';

export function counselorScope(user) {
  const stored = get('SELECT counselor_class_scope,counselor_grades_json,counselor_section FROM users WHERE id=?', user.id);
  const sec = stored?.counselor_section || user.counselor_section || '';
  if (sec === 'elementary') return { grades: [4, 5, 6], classes: null, section: 'elementary' };
  if (sec === 'middle') return { grades: [7, 8, 9], classes: null, section: 'middle' };
  let grades = [];
  try { grades = JSON.parse(stored?.counselor_grades_json ?? user.counselor_grades_json ?? '[]'); } catch {}
  if (!Array.isArray(grades)) grades = [];
  return {
    grades: grades.map(Number).filter(g => Number.isInteger(g) && g >= 4 && g <= 9),
    classes: stored?.counselor_class_scope ? all('SELECT class_id FROM counselor_classes WHERE counselor_id=? ORDER BY class_id', user.id).map(r=>r.class_id) : null,
    section: '',
  };
}
export function withinCounselorScope(scope, student) {
  return (!scope.grades.length || scope.grades.includes(student.grade)) && (scope.classes === null || scope.classes.includes(student.class_id));
}
export function counselorCanSee(user, student) {
  return Boolean(student && student.center_id === user.center_id && (user.role === 'counselor' || (user.role === 'teacher' && user.is_counselor)) && withinCounselorScope(counselorScope(user), student));
}
// null = all classes in allowed grades; [] = explicitly no assigned classes.
// Retaining a separate flag prevents deleted classes from silently granting all access.
export function validateCounselorClasses(centerId, value) {
  if (value === null || value === undefined) return value;
  if (!Array.isArray(value) || value.length > 1000) fail(400, 'فهرست کلاس‌های مشاور معتبر نیست');
  const ids = [...new Set(value.map(Number))];
  for (const id of ids) if (!Number.isSafeInteger(id) || !get('SELECT id FROM classes WHERE id=? AND center_id=?', id, centerId)) fail(400, 'کلاس مشاور باید از همین کانون انتخاب شود');
  return ids;
}
export function validateCounselorGrades(value) {
  if (!Array.isArray(value) || value.some(g => !Number.isInteger(Number(g)) || Number(g) < 4 || Number(g) > 9)) fail(400, 'پایه‌های مجاز مشاور معتبر نیست');
  return [...new Set(value.map(Number))];
}
// Caller must wrap this and the user update in one transaction.
export function saveCounselorClasses(userId, ids) {
  if (ids === undefined) return;
  run('UPDATE users SET counselor_class_scope=? WHERE id=?', ids === null ? 0 : 1, userId);
  run('DELETE FROM counselor_classes WHERE counselor_id=?', userId);
  for (const id of ids || []) run('INSERT INTO counselor_classes(counselor_id,class_id) VALUES(?,?)',userId,id);
}
