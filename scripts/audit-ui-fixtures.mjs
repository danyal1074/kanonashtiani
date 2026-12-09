import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';

const dataDir = resolve(process.env.ROSHD_DATA_DIR || '.');
const workDir = dirname(dataDir);
assert.equal(process.env.ROSHD_DEMO, '1');
assert.equal(resolve(dirname(workDir)), resolve(tmpdir()));
assert(basename(workDir).startsWith('roshd-ui-') && basename(dataDir) === 'data',
  'Audit fixtures require a fresh UI audit database under the system temporary directory');

const { db, closeDb } = await import('../server/db.js');
const { ensureTextbookStore } = await import('../server/textbook-store.js');
ensureTextbookStore();

const routes = { manager: [], teacher: [], 'student-elementary': [], 'student-secondary': [] };
const users = db.prepare('SELECT id FROM users WHERE username = ?');
const student = db.prepare(`
  SELECT u.id, u.center_id, u.full_name, s.grade, s.class_id
  FROM users u JOIN students s ON s.user_id = u.id WHERE u.username = ?
`);
const insertQuiz = db.prepare(`
  INSERT INTO textbook_quizzes(owner_id, book_id, from_page, to_page, kind, source, questions_json)
  VALUES (?, ?, 1, 3, ?, ?, ?)
`);
const insertAttempt = db.prepare('INSERT INTO textbook_attempts(user_id, quiz_id) VALUES (?, ?)');
const insertPaper = db.prepare(`
  INSERT INTO textbook_papers(teacher_id, class_id, quiz_id, title, deadline) VALUES (?, ?, ?, ?, ?)
`);
const insertReport = db.prepare(`
  INSERT INTO comprehensive_exam_reports(center_id, exam_id, exam_title, grade, student_id,
    student_name, total_attendees, overall_traz, overall_rank_all, overall_rank_center,
    overall_percentage, overall_correct, overall_wrong, overall_unanswered, total_questions)
  VALUES (?, 'ui-demo', 'آزمون جامع نمونه', ?, ?, ?, 30, 6200, 5, 5, 80, 8, 1, 1, 10)
`);
const deadline = new Date(Date.now() + 86400000).toISOString();

try {
  for (const [role, username, teacherName] of [
    ['student-elementary', 'student5', 'teacher2'],
    ['student-secondary', 'student9', 'teacher'],
  ]) {
    const learner = student.get(username);
    const teacher = users.get(teacherName);
    const book = `math-${learner.grade}`;
    const source = { source_page: 2, explanation: 'پاسخ نمونه برای آزمون مرورگر' };
    const multipleChoice = insertQuiz.run(teacher.id, book, 'mcq', 'audit', JSON.stringify([
      { ...source, text: 'حاصل دو به‌اضافهٔ سه چیست؟', options: ['سه', 'چهار', 'پنج', 'شش'], correct_index: 2 },
    ])).lastInsertRowid;
    const essay = insertQuiz.run(teacher.id, book, 'essay', 'manual', JSON.stringify([
      { ...source, text: 'با یک مثال تفاوت جمع و ضرب را توضیح بده.' },
    ])).lastInsertRowid;
    const attempt = insertAttempt.run(learner.id, multipleChoice).lastInsertRowid;
    const paper = insertPaper.run(teacher.id, learner.class_id, essay, 'برگهٔ تمرین نمونه', deadline).lastInsertRowid;
    const report = insertReport.run(learner.center_id, String(learner.grade), learner.id, learner.full_name).lastInsertRowid;
    routes[role].push(`/textbook-attempts/${attempt}`, `/textbook-papers/${paper}`, `/barpa/${report}`);
    routes.manager.push(`/barpa/${report}`);
    if (teacherName === 'teacher') {
      const teacherAttempt = insertAttempt.run(teacher.id, multipleChoice).lastInsertRowid;
      routes.teacher.push(`/textbook-attempts/${teacherAttempt}`, `/textbook-quizzes/${essay}`, `/textbook-papers/${paper}`);
    }
  }
  console.log(JSON.stringify(routes));
} finally {
  closeDb();
}
