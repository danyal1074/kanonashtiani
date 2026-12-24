// Files inherit access from the record that references them. Unknown/orphan files
// fail closed; an authenticated session alone never grants private-file access.
import { all, get } from './db.js';
import { canReadStudentReport } from './record-access.js';
import { canAccessGroup } from './group-access.js';

export function canReadUpload(user, name) {
  if (!user || !name || /[\\/\0]/.test(name)) return false;
  const url = `/uploads/${name}`;
  const payment = get('SELECT p.student_id,u.center_id FROM payments p JOIN users u ON u.id=p.student_id WHERE p.receipt_path=? OR p.receipt_path=?',name,url);
  if (payment) return user.role === 'admin' || (user.center_id === payment.center_id && (user.role === 'manager' || (user.role === 'student' && user.id === payment.student_id)));
  // پیوست تکالیف: ممکن است یک فایل برای چند کلاس/تکلیف استفاده شود، پس همهٔ رکوردها بررسی می‌شوند
  const assignmentRows = all('SELECT center_id, class_id, teacher_id, target_students FROM assignments WHERE attachment_path=? OR attachment_path=?', name, url);
  if (assignmentRows.length) return assignmentRows.some((assignment) => {
    if (user.role === 'admin') return true;
    if (user.center_id !== assignment.center_id) return false;
    if (user.role === 'manager') return true;
    if (user.role === 'teacher') return assignment.teacher_id === user.id || !!get('SELECT 1 FROM teacher_classes WHERE teacher_id=? AND class_id=?', user.id, assignment.class_id) || !!get('SELECT 1 FROM schedule WHERE teacher_id=? AND class_id=?', user.id, assignment.class_id);
    if (user.role === 'student') {
      const st = get('SELECT class_id FROM students WHERE user_id=?', user.id);
      if (!st || st.class_id !== assignment.class_id) return false;
      if (assignment.target_students) { try { return JSON.parse(assignment.target_students).includes(user.id); } catch { return false; } }
      return true;
    }
    return false;
  });
  const submissions = all(`SELECT s.student_id,a.center_id,a.class_id,a.teacher_id
    FROM submissions s JOIN assignments a ON a.id=s.assignment_id
    WHERE s.file_path IN (?,?) OR EXISTS (
      SELECT 1 FROM json_each(CASE WHEN json_valid(s.files_json) THEN s.files_json ELSE '[]' END) j
      WHERE j.type='object' AND json_extract(j.value,'$.file_path') IN (?,?)
    )`, name, url, name, url);
  if (submissions.length) return submissions.some(s => user.role === 'admin' || (user.center_id === s.center_id && (user.role === 'manager' || user.id === s.student_id || (user.role === 'teacher' && (s.teacher_id === user.id || get('SELECT 1 FROM teacher_classes WHERE teacher_id=? AND class_id=?',user.id,s.class_id) || get('SELECT 1 FROM schedule WHERE teacher_id=? AND class_id=?',user.id,s.class_id))))));
  const hwUploads = all('SELECT student_id,teacher_id,center_id FROM homework_uploads WHERE file_path=? OR file_path=?',name,url);
  if (hwUploads.length) return hwUploads.some(h => user.role === 'admin' || (user.center_id === h.center_id && (user.role === 'manager' || user.id === h.student_id || user.id === h.teacher_id)));
  const compReports = all('SELECT student_id,center_id FROM comprehensive_exam_reports WHERE file_path=? OR file_path=?',name,url);
  if (compReports.length) return compReports.some(r => user.role === 'admin' || (user.center_id === r.center_id && (user.role === 'manager' || user.id === r.student_id || canReadStudentReport(user, r.student_id))));
  const groupMsgs = all('SELECT group_id FROM chat_group_messages WHERE (file_path=? OR file_path=?) AND deleted_at IS NULL', name, url);
  if (groupMsgs.length) return groupMsgs.some(m => canAccessGroup(user, m.group_id));
  const pvMsgs = all('SELECT from_id, to_id, center_id FROM chat_pv_messages WHERE (file_path=? OR file_path=?) AND deleted_at IS NULL', name, url);
  if (pvMsgs.length) return pvMsgs.some(m => user.role === 'admin' || user.id === m.from_id || user.id === m.to_id || (user.role === 'manager' && user.center_id === m.center_id));
  if (user.role === 'admin') return true;
  const material = get('SELECT center_id,grade FROM materials WHERE url=?',url);
  if (material) {
    if (material.center_id !== user.center_id) return false;
    return user.role !== 'student' || !material.grade || get('SELECT grade FROM students WHERE user_id=?',user.id)?.grade === material.grade;
  }
  if (get('SELECT 1 FROM students s JOIN users u ON u.id=s.user_id WHERE s.avatar=? AND u.center_id=?',url,user.center_id)) return true;
  if (get('SELECT 1 FROM centers WHERE id=? AND logo=?',user.center_id,url)) return true;
  if (get('SELECT 1 FROM products WHERE center_id=? AND cover=?',user.center_id,url)) return true;
  if (user.role === 'manager' && get('SELECT 1 FROM products WHERE center_id=? AND download_url=?',user.center_id,url)) return true;
  if (get("SELECT 1 FROM orders o WHERE o.user_id=? AND json_valid(o.items) AND EXISTS(SELECT 1 FROM json_tree(o.items) j WHERE j.key='download_url' AND j.value=?)",user.id,url)) return true;
  // Legacy exam question images or exam PDFs can reference an upload directly.
  const exams = all("SELECT e.* FROM exams e WHERE e.center_id=? AND (e.pdf_path=? OR e.pdf_path=? OR EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(e.pdf_paths) THEN e.pdf_paths ELSE '[]' END) j WHERE json_extract(j.value,'$.path') IN (?,?)) OR (json_valid(e.questions) AND EXISTS(SELECT 1 FROM json_tree(e.questions) j WHERE j.type='text' AND j.value=?)))", user.center_id, name, url, name, url, url);
  return exams.some(e=> {
    if (user.role === 'manager' || e.created_by === user.id) return true;
    if (user.role === 'student') {
      if(e.starts_at && Date.now()<Date.parse(e.starts_at.includes('T')?e.starts_at:e.starts_at.replace(' ','T')+'Z'))return false;
      if(e.makeup_students){try{if(!JSON.parse(e.makeup_students).includes(user.id))return false;}catch{return false;}}
      const s=get('SELECT grade,class_id FROM students WHERE user_id=?',user.id);
      return s && (e.class_id ? e.class_id === s.class_id : e.grade === s.grade);
    }
    return e.class_id && all('SELECT user_id FROM students WHERE class_id=?',e.class_id).some(s=>canReadStudentReport(user,s.user_id));
  });
}
