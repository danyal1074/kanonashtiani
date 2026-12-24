// One definition of the current student bank. Archived accounts remain accessible
// through archive routes; class/center permissions are applied by each caller.
export const ACTIVE_STUDENT_SQL = "u.role='student' AND u.active=1 AND u.archived_at IS NULL";
