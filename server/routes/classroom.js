import { db, all, get, run } from '../db.js';
import { fail, clampStr, saveUpload } from '../util.js';
import { createJoinToken, getLivekitConfig, livekitTwirp } from '../livekit.js';
import { ensureOnlineTable } from '../online-classes.js';

function ensureClassroomTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS classroom_room_state (
      room_key TEXT PRIMARY KEY,
      stage TEXT NOT NULL DEFAULT 'board',
      students_can_draw INTEGER NOT NULL DEFAULT 0,
      board_allowed_json TEXT NOT NULL DEFAULT '[]',
      mic_blocked_json TEXT NOT NULL DEFAULT '[]',
      mic_allowed_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS classroom_whiteboard_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_key TEXT NOT NULL,
      user_id INTEGER,
      event_json TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_cr_wb_room ON classroom_whiteboard_events(room_key, id ASC);
    CREATE TABLE IF NOT EXISTS classroom_chat (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_key TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_cr_chat_room ON classroom_chat(room_key, id ASC);
    CREATE TABLE IF NOT EXISTS classroom_activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_key TEXT NOT NULL,
      title TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'choice',
      options_json TEXT NOT NULL DEFAULT '[]',
      correct_index INTEGER,
      status TEXT NOT NULL DEFAULT 'open',
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_cr_act_room ON classroom_activities(room_key, id DESC);
    CREATE TABLE IF NOT EXISTS classroom_activity_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      activity_id INTEGER NOT NULL REFERENCES classroom_activities(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      answer TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(activity_id, user_id)
    );
  `);
  try { db.exec("ALTER TABLE classroom_room_state ADD COLUMN mic_allowed_json TEXT NOT NULL DEFAULT '[]'"); } catch {}
}

function resolveRoom(roomKey, user) {
  ensureOnlineTable();
  const key = String(roomKey || '').trim();
  const isStaff = ['teacher', 'counselor', 'manager', 'admin'].includes(user.role);

  if (key.startsWith('oc-')) {
    const id = Number(key.slice(3));
    const row = get(`
      SELECT o.*, c.name class_name, c.grade, t.full_name teacher_name
      FROM online_classes o
      JOIN classes c ON c.id = o.class_id
      JOIN users t ON t.id = o.teacher_id
      WHERE o.id=? AND o.archived=0
    `, id);
    if (!row) fail(404, 'این کلاس آنلاین پیدا نشد');
    if (user.role !== 'admin' && row.center_id !== user.center_id) fail(403, 'دسترسی به این کلاس مجاز نیست');
    if (user.role === 'student') {
      const st = get('SELECT class_id FROM students WHERE user_id=?', user.id);
      if (!st || st.class_id !== row.class_id) fail(403, 'شما عضو این کلاس نیستید');
    }
    const cnt = get('SELECT COUNT(*) n FROM students s JOIN users u ON u.id=s.user_id WHERE s.class_id=? AND u.active=1', row.class_id)?.n || 0;
    return {
      roomKey: `oc-${row.id}`,
      livekitRoom: `roshd-oc-${row.id}`,
      centerId: row.center_id,
      classId: row.class_id,
      grade: row.grade,
      title: row.title || `${row.class_name} — ${row.subject}`,
      subject: row.subject || 'MATH',
      topic: row.class_name || '',
      mode: cnt <= 1 ? 'PRIVATE' : 'GROUP',
      isTeacher: isStaff,
      sessionId: null,
      ended: false,
    };
  }

  if (key.startsWith('os-')) {
    const id = Number(key.slice(3));
    const row = get(`
      SELECT s.*, c.name class_name, c.grade
      FROM online_sessions s
      JOIN classes c ON c.id = s.class_id
      WHERE s.id=?
    `, id);
    if (!row) fail(404, 'این جلسه آنلاین پیدا نشد');
    if (user.role !== 'admin' && row.center_id !== user.center_id) fail(403, 'دسترسی به این جلسه مجاز نیست');
    if (user.role === 'student') {
      const st = get('SELECT class_id FROM students WHERE user_id=?', user.id);
      if (!st || st.class_id !== row.class_id) fail(403, 'شما عضو این کلاس نیستید');
      if (row.target_students) {
        try {
          const list = JSON.parse(row.target_students);
          if (Array.isArray(list) && list.length && !list.includes(user.id)) fail(403, 'این جلسه برای شما تعریف نشده است');
        } catch {}
      }
    }
    return {
      roomKey: `os-${row.id}`,
      livekitRoom: `roshd-os-${row.id}`,
      centerId: row.center_id,
      classId: row.class_id,
      grade: row.grade,
      title: row.title || `کلاس آنلاین ${row.class_name}`,
      subject: 'MATH',
      topic: row.class_name || '',
      mode: 'GROUP',
      isTeacher: isStaff,
      sessionId: row.id,
      ended: !!row.ended_at,
    };
  }

  if (key.startsWith('cs-')) {
    const id = Number(key.slice(3));
    const row = get(`
      SELECT cs.*, u.center_id
      FROM counselor_sessions cs
      JOIN users u ON u.id = cs.counselor_id
      WHERE cs.id=?
    `, id);
    if (!row) fail(404, 'این جلسه مشاوره پیدا نشد');
    if (user.role === 'student' && row.student_id !== user.id) fail(403, 'دسترسی به این جلسه مجاز نیست');
    if (user.role !== 'admin' && user.role !== 'student' && row.center_id !== user.center_id) fail(403, 'دسترسی مجاز نیست');
    return {
      roomKey: `cs-${row.id}`,
      livekitRoom: `roshd-cs-${row.id}`,
      title: row.title || 'جلسه مشاوره آنلاین',
      subject: 'COUNSELING',
      topic: 'مشاوره فردی',
      mode: 'PRIVATE',
      isTeacher: isStaff,
      sessionId: null,
      ended: row.status === 'ended' || row.status === 'cancelled',
    };
  }

  fail(404, 'شناسه کلاس معتبر نیست');
}

function getOrCreateRoomState(roomKey) {
  let st = get('SELECT * FROM classroom_room_state WHERE room_key=?', roomKey);
  if (!st) {
    run('INSERT OR IGNORE INTO classroom_room_state (room_key) VALUES (?)', roomKey);
    st = get('SELECT * FROM classroom_room_state WHERE room_key=?', roomKey);
  }
  const parseArr = (s) => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  return {
    stage: st?.stage || 'board',
    studentsCanDraw: !!st?.students_can_draw,
    boardAllowed: parseArr(st?.board_allowed_json),
    micBlocked: parseArr(st?.mic_blocked_json),
    micAllowed: parseArr(st?.mic_allowed_json),
  };
}

function buildActivities(roomKey, user) {
  const acts = all('SELECT * FROM classroom_activities WHERE room_key=? ORDER BY id DESC LIMIT 20', roomKey);
  return acts.map((a) => {
    let options = [];
    try { options = JSON.parse(a.options_json || '[]'); } catch {}
    const resps = all('SELECT user_id, user_name, answer, created_at FROM classroom_activity_responses WHERE activity_id=? ORDER BY id ASC', a.id);
    const mine = resps.find((r) => r.user_id === user.id) || null;
    const counts = {};
    for (const r of resps) counts[r.answer] = (counts[r.answer] || 0) + 1;
    return {
      id: a.id,
      title: a.title,
      kind: a.kind,
      options,
      correctIndex: a.correct_index,
      status: a.status,
      myAnswer: mine?.answer ?? null,
      totalResponses: resps.length,
      counts,
      responses: ['teacher', 'counselor', 'manager', 'admin'].includes(user.role) ? resps : undefined,
    };
  });
}

export default function register(r) {
  ensureClassroomTables();

  r.get('/api/classroom/rooms/:roomKey', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    const cfg = getLivekitConfig();
    if (!cfg) fail(503, 'سرور صوت و تصویر (LiveKit) پیکربندی نشده است');

    const state = getOrCreateRoomState(info.roomKey);
    const identity = `u-${ctx.user.id}`;
    const roleLabel = info.isTeacher ? 'TEACHER' : 'STUDENT';
    const micAllowed = info.isTeacher || state.micAllowed.includes(identity);
    const token = createJoinToken({
      identity,
      name: ctx.user.full_name || 'کاربر',
      roomName: info.livekitRoom,
      metadata: { role: roleLabel, userId: ctx.user.id, boardAllowed: state.boardAllowed.includes(identity), micAllowed },
      canPublish: true,
      canPublishData: true,
      roomAdmin: info.isTeacher,
    });

    if (info.sessionId && ctx.user.role === 'student') {
      const openRow = get('SELECT id FROM online_attendance WHERE session_id=? AND user_id=? AND left_at IS NULL', info.sessionId, ctx.user.id);
      if (!openRow) {
        run('INSERT INTO online_attendance (session_id, user_id) VALUES (?, ?)', info.sessionId, ctx.user.id);
      }
    }

    const wbRows = all('SELECT event_json FROM classroom_whiteboard_events WHERE room_key=? ORDER BY id ASC LIMIT 2000', info.roomKey);
    const whiteboard = [];
    for (const row of wbRows) {
      try { whiteboard.push(JSON.parse(row.event_json)); } catch {}
    }

    const chat = all('SELECT id, user_id, user_name, user_role, body, created_at FROM classroom_chat WHERE room_key=? ORDER BY id ASC LIMIT 200', info.roomKey);
    const activities = buildActivities(info.roomKey, ctx.user);

    return {
      ...info,
      user: {
        id: identity,
        userId: ctx.user.id,
        name: ctx.user.full_name,
        role: roleLabel,
        micAllowed,
      },
      livekitUrl: cfg.url,
      token,
      state,
      whiteboard,
      chat,
      activities,
    };
  });

  r.post('/api/classroom/rooms/:roomKey/leave', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    if (info.sessionId) {
      run("UPDATE online_attendance SET left_at=datetime('now') WHERE session_id=? AND user_id=? AND left_at IS NULL", info.sessionId, ctx.user.id);
    }
    return { ok: true };
  });

  r.post('/api/classroom/rooms/:roomKey/end', {}, async (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    if (!info.isTeacher) fail(403, 'فقط معلم یا مدیر می‌تواند کلاس را پایان دهد');
    if (info.sessionId) {
      run("UPDATE online_sessions SET ended_at=datetime('now') WHERE id=?", info.sessionId);
      run("UPDATE online_attendance SET left_at=datetime('now') WHERE session_id=? AND left_at IS NULL", info.sessionId);
    }
    try { await livekitTwirp('DeleteRoom', { room: info.livekitRoom }); } catch {}
    return { ok: true };
  });

  r.post('/api/classroom/rooms/:roomKey/controls', {}, async (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    if (!info.isTeacher) fail(403, 'فقط معلم مجاز به تغییر تنظیمات کلاس است');
    const st = getOrCreateRoomState(info.roomKey);
    const b = ctx.body || {};

    if (b.action === 'stage') {
      const stage = ['board', 'video', 'screen'].includes(b.stage) ? b.stage : 'board';
      run("UPDATE classroom_room_state SET stage=?, updated_at=datetime('now') WHERE room_key=?", stage, info.roomKey);
      return { ok: true, stage };
    }

    if (b.action === 'studentsCanDraw') {
      const v = b.allowed ? 1 : 0;
      run("UPDATE classroom_room_state SET students_can_draw=?, updated_at=datetime('now') WHERE room_key=?", v, info.roomKey);
      return { ok: true, studentsCanDraw: !!v };
    }

    if (b.action === 'studentBoard') {
      const id = String(b.identity || '');
      const set = new Set(st.boardAllowed);
      if (b.allowed) set.add(id); else set.delete(id);
      const arr = [...set];
      run("UPDATE classroom_room_state SET board_allowed_json=?, updated_at=datetime('now') WHERE room_key=?", JSON.stringify(arr), info.roomKey);
      try {
        await livekitTwirp('UpdateParticipant', {
          room: info.livekitRoom,
          identity: id,
          metadata: JSON.stringify({ role: 'STUDENT', boardAllowed: !!b.allowed }),
        });
      } catch {}
      return { ok: true, boardAllowed: arr };
    }

    if (b.action === 'studentMic') {
      const id = String(b.identity || '');
      const allowed = !!b.allowed;
      const set = new Set(st.micAllowed);
      if (allowed) set.add(id); else set.delete(id);
      const arr = [...set];
      run("UPDATE classroom_room_state SET mic_allowed_json=?, updated_at=datetime('now') WHERE room_key=?", JSON.stringify(arr), info.roomKey);
      try {
        await livekitTwirp('UpdateParticipant', {
          room: info.livekitRoom,
          identity: id,
          metadata: JSON.stringify({ role: 'STUDENT', boardAllowed: st.boardAllowed.includes(id), micAllowed: allowed }),
        });
      } catch {}
      return { ok: true, micAllowed: arr };
    }

    if (b.action === 'allStudentsMic') {
      const allowed = !!b.allowed;
      const nextArr = [];
      try {
        const res = await livekitTwirp('ListParticipants', { room: info.livekitRoom });
        for (const p of res?.participants || []) {
          let meta = {};
          try { meta = JSON.parse(p.metadata || '{}'); } catch {}
          if (meta.role === 'TEACHER') continue;
          if (allowed) nextArr.push(p.identity);
          await livekitTwirp('UpdateParticipant', {
            room: info.livekitRoom,
            identity: p.identity,
            metadata: JSON.stringify({ role: 'STUDENT', boardAllowed: st.boardAllowed.includes(p.identity), micAllowed: allowed }),
          }).catch(() => {});
        }
      } catch {}
      run("UPDATE classroom_room_state SET mic_allowed_json=?, updated_at=datetime('now') WHERE room_key=?", JSON.stringify(nextArr), info.roomKey);
      return { ok: true, micAllowed: nextArr };
    }

    fail(400, 'عملیات نامعتبر است');
  });

  r.post('/api/classroom/rooms/:roomKey/whiteboard', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    const st = getOrCreateRoomState(info.roomKey);
    const identity = `u-${ctx.user.id}`;
    const canDraw = info.isTeacher || st.studentsCanDraw || st.boardAllowed.includes(identity);
    if (!canDraw) fail(403, 'اجازه نوشتن روی تخته بسته است');

    const ev = ctx.body?.event;
    if (!ev || typeof ev !== 'object' || !ev.type) fail(400, 'رویداد تخته نامعتبر است');
    if (ev.type === 'CLEAR') {
      if (!info.isTeacher) fail(403, 'فقط معلم می‌تواند تخته را پاک کند');
      run('DELETE FROM classroom_whiteboard_events WHERE room_key=?', info.roomKey);
    }
    run('INSERT INTO classroom_whiteboard_events (room_key, user_id, event_json) VALUES (?,?,?)',
      info.roomKey, ctx.user.id, JSON.stringify(ev));
    return { ok: true };
  });

  r.post('/api/classroom/rooms/:roomKey/whiteboard/image', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    if (!info.isTeacher) fail(403, 'فقط معلم می‌تواند تصویر روی تخته قرار دهد');
    if (!ctx.body?.file) fail(400, 'تصویر انتخاب نشده است');
    const saved = saveUpload(ctx.body.file, 5);
    return { ok: true, url: `/uploads/${saved.path}` };
  });

  r.post('/api/classroom/rooms/:roomKey/whiteboard/publish-pdf', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    if (!info.isTeacher) fail(403, 'فقط معلم یا مدیر می‌تواند خروجی تخته را برای دانش‌آموزان ارسال کند');
    if (!ctx.body?.file) fail(400, 'فایل PDF ارسال نشده است');
    const saved = saveUpload(ctx.body.file, 25);
    const title = clampStr(ctx.body?.title, 160) || `جزوه تخته — ${info.title}`;
    const url = `/uploads/${saved.path}`;
    const sizeKb = Math.max(1, Math.round((saved.size || 0) / 1024));
    const centerId = info.centerId || ctx.user.center_id || 1;
    const subjLabels = { MATH: 'ریاضی', SCIENCE: 'علوم', IQ: 'هوش و استعداد', ENGLISH: 'زبان انگلیسی', PERSIAN: 'فارسی و نگارش' };
    const subjectName = subjLabels[info.subject] || info.subject || 'عمومی';
    if (info.classId) {
      run(
        `INSERT INTO materials (center_id, grade, class_id, title, kind, subject, url, size_kb, created_by)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        centerId, info.grade || null, info.classId, title, 'pdf', subjectName, url, sizeKb, ctx.user.id
      );
    }
    return { ok: true, url, title, size_kb: sizeKb };
  });

  r.post('/api/classroom/rooms/:roomKey/chat', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    const body = clampStr(ctx.body?.body, 1000);
    if (!body) fail(400, 'متن پیام خالی است');
    const roleLabel = info.isTeacher ? 'TEACHER' : 'STUDENT';
    const res = run(
      'INSERT INTO classroom_chat (room_key, user_id, user_name, user_role, body) VALUES (?,?,?,?,?)',
      info.roomKey, ctx.user.id, ctx.user.full_name || 'کاربر', roleLabel, body
    );
    return {
      ok: true,
      message: get('SELECT id, user_id, user_name, user_role, body, created_at FROM classroom_chat WHERE id=?', res.lastInsertRowid),
    };
  });

  r.post('/api/classroom/rooms/:roomKey/activities', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    if (!info.isTeacher) fail(403, 'فقط معلم می‌تواند فعالیت کلاسی بسازد');
    const title = clampStr(ctx.body?.title, 240);
    if (!title) fail(400, 'عنوان یا سؤال فعالیت را بنویسید');
    const kind = ctx.body?.kind === 'text' ? 'text' : 'choice';
    const options = Array.isArray(ctx.body?.options)
      ? ctx.body.options.map((x) => clampStr(x, 120)).filter(Boolean).slice(0, 6)
      : [];
    if (kind === 'choice' && options.length < 2) fail(400, 'حداقل ۲ گزینه وارد کنید');
    const correctIndex = Number.isInteger(ctx.body?.correctIndex) ? ctx.body.correctIndex : null;
    run("UPDATE classroom_activities SET status='closed' WHERE room_key=? AND status='open'", info.roomKey);
    const res = run(
      'INSERT INTO classroom_activities (room_key, title, kind, options_json, correct_index, created_by) VALUES (?,?,?,?,?,?)',
      info.roomKey, title, kind, JSON.stringify(options), correctIndex, ctx.user.id
    );
    return { ok: true, id: Number(res.lastInsertRowid), activities: buildActivities(info.roomKey, ctx.user) };
  });

  r.post('/api/classroom/rooms/:roomKey/activities/:actId/answer', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    const actId = Number(ctx.params.actId);
    const act = get('SELECT * FROM classroom_activities WHERE id=? AND room_key=?', actId, info.roomKey);
    if (!act) fail(404, 'فعالیت پیدا نشد');
    if (act.status !== 'open') fail(400, 'این فعالیت بسته شده است');
    const answer = clampStr(ctx.body?.answer, 300);
    if (!answer) fail(400, 'پاسخ را وارد کنید');
    run(
      `INSERT INTO classroom_activity_responses (activity_id, user_id, user_name, answer)
       VALUES (?,?,?,?)
       ON CONFLICT(activity_id, user_id) DO UPDATE SET answer=excluded.answer, created_at=datetime('now')`,
      actId, ctx.user.id, ctx.user.full_name || 'دانش‌آموز', answer
    );
    return { ok: true, activities: buildActivities(info.roomKey, ctx.user) };
  });

  r.post('/api/classroom/rooms/:roomKey/activities/:actId/close', {}, (ctx) => {
    const info = resolveRoom(ctx.params.roomKey, ctx.user);
    if (!info.isTeacher) fail(403, 'فقط معلم مجاز است');
    run("UPDATE classroom_activities SET status='closed' WHERE id=? AND room_key=?", Number(ctx.params.actId), info.roomKey);
    return { ok: true, activities: buildActivities(info.roomKey, ctx.user) };
  });
}
