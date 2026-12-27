// منطق مشترک پشتیبانی آنلاین برای پنل مدیر سامانه و مدیر کانون
import { all, get, run } from './db.js';
import { fail, saveUpload } from './util.js';

const VALID_STATUSES = new Set(['open', 'in_progress', 'resolved']);

export function listSupportTickets({ status = '', centerId = null } = {}) {
  const conds = [];
  const params = [];
  if (centerId != null) { conds.push('st.center_id=?'); params.push(Number(centerId)); }
  const stFilter = VALID_STATUSES.has(status) ? status : '';
  if (stFilter) { conds.push('st.status=?'); params.push(stFilter); }
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const items = all(
    `SELECT st.*, c.name AS center_name, u.username AS user_username,
            COALESCE(st.user_grade, stu.grade) AS resolved_grade,
            CASE WHEN st.user_class != '' THEN st.user_class ELSE COALESCE(cls.name, '') END AS resolved_class,
            (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = st.id) AS messages_count,
            (SELECT m.body FROM support_messages m WHERE m.ticket_id = st.id ORDER BY m.id DESC LIMIT 1) AS last_message,
            (SELECT m.is_staff FROM support_messages m WHERE m.ticket_id = st.id ORDER BY m.id DESC LIMIT 1) AS last_sender_is_staff
     FROM support_tickets st
     LEFT JOIN centers c ON c.id = st.center_id
     LEFT JOIN users u ON u.id = st.user_id
     LEFT JOIN students stu ON stu.user_id = st.user_id
     LEFT JOIN classes cls ON cls.id = stu.class_id
     ${where}
     ORDER BY CASE st.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, st.updated_at DESC, st.id DESC
     LIMIT 200`,
    ...params
  );
  const cWhere = centerId != null ? 'WHERE center_id=?' : '';
  const cParams = centerId != null ? [Number(centerId)] : [];
  const counts = get(
    `SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) AS open_count,
      SUM(CASE WHEN status='in_progress' THEN 1 ELSE 0 END) AS in_progress_count,
      SUM(CASE WHEN status='resolved' THEN 1 ELSE 0 END) AS resolved_count
     FROM support_tickets ${cWhere}`,
    ...cParams
  ) || { total: 0, open_count: 0, in_progress_count: 0, resolved_count: 0 };
  return { items, counts };
}

export function getSupportThread(id, centerId = null) {
  const tid = Number(id);
  const ticket = get(
    `SELECT st.*, c.name AS center_name, u.username AS user_username,
            COALESCE(st.user_grade, stu.grade) AS resolved_grade,
            CASE WHEN st.user_class != '' THEN st.user_class ELSE COALESCE(cls.name, '') END AS resolved_class
     FROM support_tickets st
     LEFT JOIN centers c ON c.id = st.center_id
     LEFT JOIN users u ON u.id = st.user_id
     LEFT JOIN students stu ON stu.user_id = st.user_id
     LEFT JOIN classes cls ON cls.id = stu.class_id
     WHERE st.id=?`,
    tid
  );
  if (!ticket) fail(404, 'تیکت پشتیبانی یافت نشد');
  if (centerId != null && Number(ticket.center_id) !== Number(centerId)) fail(403, 'دسترسی غیرمجاز');
  let messages = all('SELECT * FROM support_messages WHERE ticket_id=? ORDER BY id ASC', tid);
  if (!messages.length) {
    messages = [{
      id: 0, ticket_id: tid, sender_id: ticket.user_id, sender_name: ticket.user_name,
      sender_role: ticket.user_role, is_staff: 0, body: ticket.description,
      attachment_url: ticket.attachment_url || '', attachment_name: ticket.attachment_name || '',
      created_at: ticket.created_at
    }];
    if (ticket.admin_note) {
      messages.push({
        id: 1, ticket_id: tid, sender_id: 0, sender_name: 'پشتیبانی سامانه',
        sender_role: 'admin', is_staff: 1, body: ticket.admin_note,
        attachment_url: '', attachment_name: '', created_at: ticket.updated_at
      });
    }
  }
  return { ticket, messages };
}

export function replySupportTicket(id, user, bodyObj, centerId = null) {
  const tid = Number(id);
  const ticket = get('SELECT * FROM support_tickets WHERE id=?', tid);
  if (!ticket) fail(404, 'تیکت پشتیبانی یافت نشد');
  if (centerId != null && Number(ticket.center_id) !== Number(centerId)) fail(403, 'دسترسی غیرمجاز');
  const body = String(bodyObj?.body || '').trim();
  let attachmentUrl = '';
  let attachmentName = '';
  if (bodyObj?.file?.data) {
    const saved = saveUpload(bodyObj.file, 8);
    if (saved) {
      attachmentUrl = `/uploads/${saved}`;
      attachmentName = String(bodyObj.file.name || 'image.png').slice(0, 120);
    }
  }
  if (!body && !attachmentUrl) fail(400, 'متن پاسخ یا تصویر را وارد کنید');
  const senderName = user.full_name || (user.role === 'manager' ? 'مدیر کانون' : 'پشتیبانی سامانه');
  const res = run(
    `INSERT INTO support_messages (ticket_id, sender_id, sender_name, sender_role, is_staff, body, attachment_url, attachment_name)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
    tid, user.id, senderName, user.role || 'admin', body.slice(0, 2000), attachmentUrl, attachmentName
  );
  const nextStatus = ticket.status === 'open' ? 'in_progress' : ticket.status;
  run(
    `UPDATE support_tickets SET status=?, admin_note=?, resolved_by=?, updated_at=datetime('now') WHERE id=?`,
    nextStatus, body ? body.slice(0, 2000) : ticket.admin_note, user.id, tid
  );
  return { ok: true, nextStatus, message: get('SELECT * FROM support_messages WHERE id=?', res.lastInsertRowid) };
}

export function updateSupportTicketStatus(id, user, bodyObj, centerId = null) {
  const tid = Number(id);
  const existing = get('SELECT * FROM support_tickets WHERE id=?', tid);
  if (!existing) fail(404, 'تیکت پشتیبانی یافت نشد');
  if (centerId != null && Number(existing.center_id) !== Number(centerId)) fail(403, 'دسترسی غیرمجاز');
  const status = VALID_STATUSES.has(bodyObj?.status) ? bodyObj.status : existing.status;
  const adminNote = bodyObj?.admin_note !== undefined ? String(bodyObj.admin_note || '').slice(0, 2000) : existing.admin_note;
  const resolvedBy = status === 'resolved' ? user.id : (status === 'open' ? null : existing.resolved_by);
  run(
    `UPDATE support_tickets SET status=?, admin_note=?, resolved_by=?, updated_at=datetime('now') WHERE id=?`,
    status, adminNote, resolvedBy, tid
  );
  return { ok: true, status, ticket: get('SELECT * FROM support_tickets WHERE id=?', tid) };
}
