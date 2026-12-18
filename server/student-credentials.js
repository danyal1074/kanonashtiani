import { run } from './db.js';
import { encryptSecret } from './util.js';

export function recordStudentCredentials(studentId, username, password, changedBy = null) {
  const enc = password == null ? null : encryptSecret(String(password));
  run(`INSERT INTO student_credentials (student_id, username, password_enc, changed_by, updated_at)
    VALUES (?,?,?,?,datetime('now'))
    ON CONFLICT(student_id) DO UPDATE SET
      username = COALESCE(excluded.username, student_credentials.username),
      password_enc = COALESCE(excluded.password_enc, student_credentials.password_enc),
      changed_by = excluded.changed_by,
      updated_at = datetime('now')`, Number(studentId), username ?? null, enc, changedBy ?? null);
}
