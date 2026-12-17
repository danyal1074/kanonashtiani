// مسیرهای API پیام‌رسان گروهی و پی‌وی کانون (سبک تلگرام: گروه‌های خودکار کلاسی + پی‌وی همکلاسی/کادر)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOAD_DIR, all, get, run, tx } from '../db.js';
import { clampStr, fail, readToken, saveUpload, signToken } from '../util.js';
import {
  GRADE_FA,
  accessibleGroupsFor,
  canAccessGroup,
  canCreateGroup,
  canDeleteCustomGroup,
  canPvRead,
  canPvSend,
  canPvWith,
  ensureClassGroups,
  groupMembers,
  isGroupAdmin,
  loadGroupRow,
  pvPeersFor,
} from '../group-access.js';

export const ALLOWED_REACTIONS = ['👍', '❤️', '👏', '🔥', '🎉', '😂', '🙏', '✅', '👀', '💯', '🤩', '📚'];

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_CHAT_MIMES = new Set([
  'image/jpeg', 'image/png', 'image/webp',
  'application/pdf', 'application/zip', 'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'video/mp4',
]);

function normalizeFa(s) {
  return String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase().trim();
}

function isUnrestrictedUploader(user) {
  return Boolean(user && ['teacher', 'counselor', 'manager', 'admin'].includes(user.role));
}

function sanitizeExt(filename, mime) {
  const rawExt = path.extname(String(filename || '')).toLowerCase().replace(/[^a-z0-9.]/g, '');
  if (/^\.[a-z0-9]{1,8}$/.test(rawExt)) return rawExt;
  const byMime = {
    'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif',
    'application/pdf': '.pdf', 'application/zip': '.zip', 'text/plain': '.txt',
    'application/msword': '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'video/mp4': '.mp4', 'audio/mpeg': '.mp3', 'audio/ogg': '.ogg',
  };
  return byMime[String(mime || '').toLowerCase()] || '.bin';
}

function resolveUploadToken(tokenStr, user) {
  const p = readToken(String(tokenStr || ''));
  if (!p || p.kind !== 'msg_upload' || Number(p.uid) !== Number(user.id)) {
    fail(400, 'توکن فایل بارگذاری‌شده معتبر نیست');
  }
  const safeName = path.basename(String(p.fn || ''));
  if (!safeName || !fs.existsSync(path.join(UPLOAD_DIR, safeName))) {
    fail(400, 'فایل بارگذاری‌شده یافت نشد؛ لطفاً دوباره ارسال کنید');
  }
  return {
    file_path: `/uploads/${safeName}`,
    file_name: clampStr(p.nm || safeName, 160),
    file_mime: clampStr(p.mm || 'application/octet-stream', 120),
    file_size: Number(p.sz || 0),
  };
}

function validateFilePayload(file, user) {
  if (!file) return null;
  if (typeof file !== 'object' || typeof file.data !== 'string') fail(400, 'فایل پیوست نامعتبر است');
  const m = /^data:([\w/.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(file.data);
  if (!m) fail(400, 'فرمت فایل پیوست نامعتبر است');
  const mime = m[1].toLowerCase();
  const unlimited = isUnrestrictedUploader(user);
  if (!unlimited && !ALLOWED_CHAT_MIMES.has(mime)) {
    fail(400, 'نوع فایل مجاز نیست (فقط تصویر، PDF، Word، ZIP، متن یا ویدیو MP4)');
  }
  const bytes = Buffer.from(m[2], 'base64');
  if (!bytes.length) fail(400, 'فایل انتخاب‌شده خالی است');
  if (!unlimited && bytes.length > 8 * 1024 * 1024) fail(400, 'حجم فایل حداکثر ۸ مگابایت است');
  if (mime === 'image/png' && !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    fail(400, 'محتوای تصویر PNG معتبر نیست');
  }
  if (mime === 'image/jpeg' && !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)) {
    fail(400, 'محتوای تصویر JPG معتبر نیست');
  }
  if (mime === 'image/webp' && !(bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')) {
    fail(400, 'محتوای تصویر WebP معتبر نیست');
  }
  if (mime === 'application/pdf' && bytes.toString('ascii', 0, 4) !== '%PDF') {
    fail(400, 'محتوای فایل PDF معتبر نیست');
  }
  let saved;
  if (unlimited) {
    const ext = sanitizeExt(file.name, mime);
    saved = `${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, saved), bytes);
  } else {
    saved = saveUpload(file, 8);
  }
  const rawName = String(file.name || saved).replace(/[\\/\0\r\n]+/g, '_').trim();
  return {
    file_path: `/uploads/${saved}`,
    file_name: clampStr(rawName || saved, 160),
    file_mime: mime,
    file_size: bytes.length,
  };
}

function safeRemoveUpload(oldFile) {
  if (!oldFile || !oldFile.startsWith('/uploads/')) return;
  const gRef = get('SELECT 1 FROM chat_group_messages WHERE file_path = ?', oldFile);
  const pRef = get('SELECT 1 FROM chat_pv_messages WHERE file_path = ?', oldFile);
  if (!gRef && !pRef) {
    const fname = path.basename(oldFile);
    try { fs.unlinkSync(path.join(UPLOAD_DIR, fname)); } catch { /* ignore */ }
  }
}

function getPinnedPreview(group) {
  if (!group?.pinned_message_id) return null;
  const m = get(`
    SELECT m.id, m.sender_id, u.full_name AS sender_name, m.body, m.file_name, m.file_mime, m.created_at
    FROM chat_group_messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.id = ? AND m.group_id = ? AND m.deleted_at IS NULL
  `, group.pinned_message_id, group.id);
  return m || null;
}

function buildReactionsMap(tableName, messageIds, userId) {
  const map = new Map();
  if (!messageIds.length) return map;
  const placeholders = messageIds.map(() => '?').join(',');
  const rows = all(`
    SELECT r.message_id, r.emoji, r.user_id, u.full_name
    FROM ${tableName} r
    JOIN users u ON u.id = r.user_id
    WHERE r.message_id IN (${placeholders})
    ORDER BY r.created_at ASC
  `, ...messageIds);

  for (const r of rows) {
    let byEmoji = map.get(r.message_id);
    if (!byEmoji) { byEmoji = new Map(); map.set(r.message_id, byEmoji); }
    let item = byEmoji.get(r.emoji);
    if (!item) { item = { emoji: r.emoji, count: 0, me: false, names: [] }; byEmoji.set(r.emoji, item); }
    item.count++;
    if (Number(r.user_id) === Number(userId)) item.me = true;
    if (item.names.length < 6) item.names.push(r.full_name);
  }
  const out = new Map();
  for (const [mid, byEmoji] of map.entries()) out.set(mid, [...byEmoji.values()]);
  return out;
}

function hydrateGroupMessages(rows, group, userId) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const reactMap = buildReactionsMap('chat_group_reactions', ids, userId);

  const replyIds = [...new Set(rows.map((r) => r.reply_to_id).filter(Boolean))];
  const replyMap = new Map();
  if (replyIds.length) {
    const ph = replyIds.map(() => '?').join(',');
    const repRows = all(`
      SELECT m.id, m.sender_id, u.full_name AS sender_name, m.body, m.file_name, m.file_mime, m.deleted_at
      FROM chat_group_messages m
      JOIN users u ON u.id = m.sender_id
      WHERE m.id IN (${ph}) AND m.group_id = ?
    `, ...replyIds, group.id);
    for (const rp of repRows) {
      replyMap.set(rp.id, rp.deleted_at
        ? { id: rp.id, sender_id: rp.sender_id, sender_name: rp.sender_name, body: '', file_name: null, deleted: true }
        : { id: rp.id, sender_id: rp.sender_id, sender_name: rp.sender_name, body: rp.body, file_name: rp.file_name, file_mime: rp.file_mime, deleted: false });
    }
  }

  const otherReads = all(
    'SELECT last_read_id FROM chat_group_reads WHERE group_id = ? AND user_id <> ? AND last_read_id > 0',
    group.id, userId,
  ).map((r) => Number(r.last_read_id));

  return rows.map((m) => ({
    id: m.id,
    group_id: m.group_id,
    sender_id: m.sender_id,
    sender_name: m.sender_name,
    sender_role: m.sender_role,
    sender_is_counselor: Boolean(m.sender_is_counselor),
    sender_avatar: m.sender_avatar || null,
    body: m.body || '',
    reply_to_id: m.reply_to_id || null,
    reply_to: m.reply_to_id ? (replyMap.get(m.reply_to_id) || { id: m.reply_to_id, sender_name: 'کاربر', body: '', deleted: true }) : null,
    file_path: m.file_path || null,
    file_name: m.file_name || null,
    file_mime: m.file_mime || null,
    file_size: m.file_size || null,
    is_image: Boolean(m.file_mime && IMAGE_MIMES.has(m.file_mime)),
    reactions: reactMap.get(m.id) || [],
    edited_at: m.edited_at || null,
    created_at: m.created_at,
    seen_count: Number(m.sender_id) === Number(userId) ? otherReads.filter((rid) => rid >= m.id).length : 0,
  }));
}

function hydrateOneGroupMessage(messageId, group, userId) {
  const row = get(`
    SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
    FROM chat_group_messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN students s ON s.user_id = u.id
    WHERE m.id = ? AND m.group_id = ? AND m.deleted_at IS NULL
  `, messageId, group.id);
  if (!row) return null;
  return hydrateGroupMessages([row], group, userId)[0];
}

function hydratePvMessages(rows, userId, peerId) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const reactMap = buildReactionsMap('chat_pv_reactions', ids, userId);

  const replyIds = [...new Set(rows.map((r) => r.reply_to_id).filter(Boolean))];
  const replyMap = new Map();
  if (replyIds.length) {
    const ph = replyIds.map(() => '?').join(',');
    const repRows = all(`
      SELECT m.id, m.from_id AS sender_id, u.full_name AS sender_name, m.body, m.file_name, m.file_mime, m.deleted_at
      FROM chat_pv_messages m
      JOIN users u ON u.id = m.from_id
      WHERE m.id IN (${ph})
        AND ((m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?))
    `, ...replyIds, userId, peerId, peerId, userId);
    for (const rp of repRows) {
      replyMap.set(rp.id, rp.deleted_at
        ? { id: rp.id, sender_id: rp.sender_id, sender_name: rp.sender_name, body: '', file_name: null, deleted: true }
        : { id: rp.id, sender_id: rp.sender_id, sender_name: rp.sender_name, body: rp.body, file_name: rp.file_name, file_mime: rp.file_mime, deleted: false });
    }
  }

  return rows.map((m) => ({
    id: m.id,
    sender_id: m.from_id,
    to_id: m.to_id,
    sender_name: m.sender_name,
    sender_role: m.sender_role,
    sender_is_counselor: Boolean(m.sender_is_counselor),
    sender_avatar: m.sender_avatar || null,
    body: m.body || '',
    reply_to_id: m.reply_to_id || null,
    reply_to: m.reply_to_id ? (replyMap.get(m.reply_to_id) || { id: m.reply_to_id, sender_name: 'کاربر', body: '', deleted: true }) : null,
    file_path: m.file_path || null,
    file_name: m.file_name || null,
    file_mime: m.file_mime || null,
    file_size: m.file_size || null,
    is_image: Boolean(m.file_mime && IMAGE_MIMES.has(m.file_mime)),
    reactions: reactMap.get(m.id) || [],
    edited_at: m.edited_at || null,
    read_at: m.read_at || null,
    created_at: m.created_at,
    seen_count: Number(m.from_id) === Number(userId) && m.read_at ? 1 : 0,
  }));
}

function hydrateOnePvMessage(mid, userId, peerId) {
  const row = get(`
    SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
    FROM chat_pv_messages m
    JOIN users u ON u.id = m.from_id
    LEFT JOIN students s ON s.user_id = u.id
    WHERE m.id = ? AND m.deleted_at IS NULL
  `, mid);
  if (!row) return null;
  return hydratePvMessages([row], userId, peerId)[0];
}

function requireGroupAccess(ctx) {
  const g = loadGroupRow(ctx.params.id);
  if (!g) fail(404, 'گروه یافت نشد');
  if (!canAccessGroup(ctx.user, g)) fail(403, 'به این گروه دسترسی ندارید');
  return g;
}

function summarizeGroup(g, user, readRow) {
  const lastReadId = Number(readRow?.last_read_id || 0);
  const unread = get(
    `SELECT COUNT(*) n FROM chat_group_messages
     WHERE group_id = ? AND id > ? AND sender_id <> ? AND deleted_at IS NULL`,
    g.id, lastReadId, user.id,
  ).n;

  const lastMessage = get(`
    SELECT m.id, m.sender_id, u.full_name AS sender_name, m.body, m.file_name, m.file_mime, m.created_at
    FROM chat_group_messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.group_id = ? AND m.deleted_at IS NULL
    ORDER BY m.id DESC
    LIMIT 1
  `, g.id) || null;

  const adminFlag = isGroupAdmin(user, g);
  const members = groupMembers(g);

  return {
    id: g.id,
    center_id: g.center_id,
    class_id: g.class_id,
    kind: g.kind,
    title: g.title,
    description: g.description || '',
    avatar_tone: Number(g.avatar_tone || 0),
    admins_only: Boolean(g.admins_only),
    grade: g.grade || null,
    class_name: g.class_name || null,
    is_admin: adminFlag,
    can_delete: canDeleteCustomGroup(user, g),
    can_send: !g.admins_only || adminFlag,
    member_count: members.length,
    muted: Boolean(readRow?.muted),
    last_read_id: lastReadId,
    unread,
    last_message: lastMessage,
    pinned_message: getPinnedPreview(g),
    created_at: g.created_at,
  };
}

function loadPeerSummary(user, peerId) {
  const r = get(`
    SELECT u.id, u.full_name, u.role, u.is_counselor, s.avatar, s.grade, s.class_id, c.name AS class_name
    FROM users u
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE u.id = ? AND u.active = 1
  `, Number(peerId));
  if (!r) return null;
  const gFa = r.grade ? `پایه ${GRADE_FA[Number(r.grade)] || r.grade}${r.class_name ? ' ' + r.class_name : ''}` : '';
  const roleLabel = r.role === 'manager' ? 'مدیر کانون'
    : r.role === 'teacher' ? (r.is_counselor ? 'معلم و مشاور' : 'معلم')
    : r.role === 'counselor' ? 'مشاور'
    : user.role === 'student' ? (gFa ? `همکلاسی · ${gFa}` : 'همکلاسی') : (gFa ? `دانش‌آموز · ${gFa}` : 'دانش‌آموز');
  return {
    id: r.id,
    full_name: r.full_name,
    role: r.role,
    is_counselor: Boolean(r.is_counselor),
    avatar: r.avatar || null,
    grade: r.grade || null,
    class_name: r.class_name || null,
    role_label: roleLabel,
    can_send: canPvSend(user, r.id),
  };
}

export default function registerGroups(r) {
  // آپلود جریانی مستقیم بدون محدودیت نوع و حجم برای معلم، مشاور و مدیر
  r.post('/api/messenger/upload', { rawBody: true, roles: ['teacher', 'counselor', 'manager', 'admin'] }, async (ctx) => {
    let origName = 'file';
    try { origName = decodeURIComponent(String(ctx.req.headers['x-file-name'] || 'file')); } catch { origName = 'file'; }
    origName = origName.replace(/[\\/\0\r\n]+/g, '_').trim() || 'file';
    const mime = clampStr(ctx.req.headers['x-file-mime'] || 'application/octet-stream', 120).toLowerCase() || 'application/octet-stream';
    const ext = sanitizeExt(origName, mime);
    const saved = `${crypto.randomUUID()}${ext}`;
    const dest = path.join(UPLOAD_DIR, saved);

    let size = 0;
    try {
      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(dest);
        ctx.req.on('data', (chunk) => {
          size += chunk.length;
          if (!ws.write(chunk)) {
            ctx.req.pause();
            ws.once('drain', () => ctx.req.resume());
          }
        });
        ctx.req.on('end', () => ws.end());
        ctx.req.on('error', (err) => { ws.destroy(); reject(err); });
        ctx.req.on('aborted', () => { ws.destroy(); reject(new Error('آپلود فایل توسط کاربر متوقف شد')); });
        ws.on('finish', resolve);
        ws.on('error', reject);
      });
    } catch (e) {
      try { fs.unlinkSync(dest); } catch { /* ignore */ }
      fail(400, e.message || 'خطا در ذخیره فایل');
    }

    if (!size) {
      try { fs.unlinkSync(dest); } catch { /* ignore */ }
      fail(400, 'فایل انتخاب‌شده خالی است');
    }

    const upload_token = signToken({
      kind: 'msg_upload',
      uid: ctx.user.id,
      fn: saved,
      nm: clampStr(origName, 160),
      mm: mime,
      sz: size,
    });

    return {
      upload_token,
      file_path: `/uploads/${saved}`,
      file_name: clampStr(origName, 160),
      file_mime: mime,
      file_size: size,
    };
  });

  // ---------- ۱. گروه‌های پیام‌رسان کانون ----------
  r.get('/api/groups', {}, (ctx) => {
    const groups = accessibleGroupsFor(ctx.user);
    const reads = new Map(
      all('SELECT group_id, last_read_id, muted FROM chat_group_reads WHERE user_id = ?', ctx.user.id)
        .map((row) => [Number(row.group_id), row]),
    );
    const items = groups.map((g) => summarizeGroup(g, ctx.user, reads.get(Number(g.id))));
    items.sort((a, b) => {
      const ta = a.last_message?.created_at || '';
      const tb = b.last_message?.created_at || '';
      if (ta !== tb) return tb.localeCompare(ta);
      const ga = a.grade ?? 99, gb = b.grade ?? 99;
      if (ga !== gb) return ga - gb;
      return String(a.title).localeCompare(String(b.title), 'fa');
    });
    return {
      groups: items,
      can_create_group: canCreateGroup(ctx.user),
      allowed_reactions: ALLOWED_REACTIONS,
    };
  });

  // فهرست اعضای کانون برای ساخت گروه اختصاصی (فقط معلمان و مدیر)
  r.get('/api/groups/candidates', { roles: ['manager', 'teacher', 'admin'] }, (ctx) => {
    const cid = ctx.user.role === 'admin' ? Number(ctx.query.center_id || ctx.user.center_id || 1) : ctx.user.center_id;
    if (!cid) return [];
    return all(`
      SELECT u.id, u.full_name, u.role, u.is_counselor, s.grade, c.name AS class_name, s.avatar
      FROM users u
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE u.center_id = ? AND u.active = 1 AND u.role IN ('manager','teacher','counselor','student')
      ORDER BY CASE u.role WHEN 'manager' THEN 0 WHEN 'teacher' THEN 1 WHEN 'counselor' THEN 2 ELSE 3 END, s.grade, u.full_name
    `, cid);
  });

  // ساخت گروه اختصاصی (فقط معلمان و مدیر کانون؛ دانش‌آموز و مشاور ۴۰۳)
  r.post('/api/groups', {}, (ctx) => {
    if (!canCreateGroup(ctx.user)) {
      fail(403, 'فقط معلمان و مدیر کانون مجاز به تشکیل گروه هستند');
    }
    const title = clampStr(ctx.body.title, 80);
    const description = clampStr(ctx.body.description || '', 300);
    const adminsOnly = ctx.body.admins_only ? 1 : 0;
    const tone = Number.isInteger(Number(ctx.body.avatar_tone)) ? ((Number(ctx.body.avatar_tone) % 7) + 7) % 7 : Math.floor(Math.random() * 7);
    if (!title || title.length < 2) fail(400, 'عنوان گروه باید حداقل ۲ حرف باشد');

    const cid = ctx.user.role === 'admin' ? Number(ctx.body.center_id || ctx.user.center_id || 1) : ctx.user.center_id;
    if (!cid || !get('SELECT 1 FROM centers WHERE id = ?', cid)) fail(400, 'کانون معتبر نیست');

    const rawIds = Array.isArray(ctx.body.member_ids) ? ctx.body.member_ids : [];
    const memberIds = [...new Set(rawIds.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
    if (memberIds.length > 500) fail(400, 'تعداد اعضای گروه بیش از حد مجاز است');

    const validIds = [];
    for (const uid of memberIds) {
      const u = get(`SELECT id, role FROM users WHERE id = ? AND center_id = ? AND active = 1 AND role IN ('manager','teacher','counselor','student')`, uid, cid);
      if (!u) fail(400, 'یکی از اعضای انتخاب‌شده متعلق به این کانون نیست');
      validIds.push(u);
    }

    const groupId = tx(() => {
      const res = run(
        `INSERT INTO chat_groups (center_id, class_id, kind, title, description, avatar_tone, admins_only, created_by)
         VALUES (?, NULL, 'custom', ?, ?, ?, ?, ?)`,
        cid, title, description, tone, adminsOnly, ctx.user.id,
      );
      const gid = Number(res.lastInsertRowid);
      run(`INSERT OR IGNORE INTO chat_group_members (group_id, user_id, role) VALUES (?, ?, 'admin')`, gid, ctx.user.id);
      for (const u of validIds) {
        const mRole = u.role === 'manager' || u.role === 'teacher' ? 'admin' : 'member';
        run(`INSERT OR IGNORE INTO chat_group_members (group_id, user_id, role) VALUES (?, ?, ?)`, gid, u.id, mRole);
      }
      return gid;
    });

    const g = loadGroupRow(groupId);
    return summarizeGroup(g, ctx.user, null);
  });

  // جزئیات کامل گروه + فهرست اعضا (با علامت can_pv بر اساس نقش کاربر)
  r.get('/api/groups/:id', {}, (ctx) => {
    ensureClassGroups(ctx.user.role === 'admin' ? null : ctx.user.center_id);
    const g = requireGroupAccess(ctx);
    const rd = get('SELECT last_read_id, muted FROM chat_group_reads WHERE group_id = ? AND user_id = ?', g.id, ctx.user.id);
    const summary = summarizeGroup(g, ctx.user, rd);
    const members = groupMembers(g).map((m) => ({
      ...m,
      can_pv: Number(m.id) !== Number(ctx.user.id) && canPvSend(ctx.user, m.id),
    }));
    const mediaStats = get(`
      SELECT
        SUM(CASE WHEN file_mime IN ('image/jpeg','image/png','image/webp') THEN 1 ELSE 0 END) AS photos,
        SUM(CASE WHEN file_path IS NOT NULL AND file_mime NOT IN ('image/jpeg','image/png','image/webp') THEN 1 ELSE 0 END) AS files
      FROM chat_group_messages
      WHERE group_id = ? AND deleted_at IS NULL
    `, g.id);
    return {
      ...summary,
      members,
      photos_count: Number(mediaStats?.photos || 0),
      files_count: Number(mediaStats?.files || 0),
    };
  });

  // ویرایش تنظیمات و اعضای گروه (ادمین‌های گروه: مدیر و معلم و مشاور)
  r.put('/api/groups/:id', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    if (!isGroupAdmin(ctx.user, g)) fail(403, 'فقط ادمین‌های گروه مجاز به تغییر تنظیمات هستند');

    const title = ctx.body.title !== undefined ? clampStr(ctx.body.title, 80) : g.title;
    if (!title || title.length < 2) fail(400, 'عنوان گروه باید حداقل ۲ حرف باشد');
    const description = ctx.body.description !== undefined ? clampStr(ctx.body.description, 300) : (g.description || '');
    const adminsOnly = ctx.body.admins_only !== undefined ? (ctx.body.admins_only ? 1 : 0) : Number(g.admins_only || 0);
    const tone = ctx.body.avatar_tone !== undefined ? (((Number(ctx.body.avatar_tone) || 0) % 7) + 7) % 7 : Number(g.avatar_tone || 0);

    tx(() => {
      run(
        'UPDATE chat_groups SET title = ?, description = ?, admins_only = ?, avatar_tone = ? WHERE id = ?',
        title, description, adminsOnly, tone, g.id,
      );
      if (g.kind === 'custom' && Array.isArray(ctx.body.member_ids) && canCreateGroup(ctx.user)) {
        const ids = [...new Set(ctx.body.member_ids.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))];
        run('DELETE FROM chat_group_members WHERE group_id = ? AND user_id <> ?', g.id, ctx.user.id);
        for (const uid of ids) {
          const u = get(`SELECT id, role FROM users WHERE id = ? AND center_id = ? AND active = 1 AND role IN ('manager','teacher','counselor','student')`, uid, g.center_id);
          if (!u) fail(400, 'یکی از اعضای انتخاب‌شده متعلق به این کانون نیست');
          run('INSERT OR IGNORE INTO chat_group_members (group_id, user_id, role) VALUES (?, ?, ?)', g.id, u.id, u.role === 'manager' || u.role === 'teacher' ? 'admin' : 'member');
        }
      }
    });

    const updated = loadGroupRow(g.id);
    const rd = get('SELECT last_read_id, muted FROM chat_group_reads WHERE group_id = ? AND user_id = ?', g.id, ctx.user.id);
    return summarizeGroup(updated, ctx.user, rd);
  });

  // حذف گروه اختصاصی (مدیر: همه گروه‌های اختصاصی کانون؛ معلم: گروه‌های اختصاصی ساخته خودش)
  r.del('/api/groups/:id', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    if (g.kind !== 'custom') fail(400, 'گروه رسمی کلاس را نمی‌توان حذف کرد');
    if (!canDeleteCustomGroup(ctx.user, g)) fail(403, 'اجازه حذف این گروه را ندارید');
    run('DELETE FROM chat_groups WHERE id = ?', g.id);
    return { ok: true };
  });

  // بی‌صدا / باصدا کردن اعلان گروه
  r.put('/api/groups/:id/mute', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    const cur = get('SELECT muted FROM chat_group_reads WHERE group_id = ? AND user_id = ?', g.id, ctx.user.id);
    const next = ctx.body.muted !== undefined ? (ctx.body.muted ? 1 : 0) : (cur?.muted ? 0 : 1);
    run(`
      INSERT INTO chat_group_reads (group_id, user_id, last_read_id, muted, updated_at)
      VALUES (?, ?, 0, ?, datetime('now'))
      ON CONFLICT(group_id, user_id) DO UPDATE SET muted = excluded.muted, updated_at = datetime('now')
    `, g.id, ctx.user.id, next);
    return { ok: true, muted: Boolean(next) };
  });

  // دریافت پیام‌های گروه
  r.get('/api/groups/:id/messages', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    const limit = Math.min(200, Math.max(10, Number(ctx.query.limit) || 100));
    const before = Number(ctx.query.before) || 0;
    const search = normalizeFa(ctx.query.q || '');

    let rows;
    let hasMore = false;

    if (search) {
      const allRows = all(`
        SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
        FROM chat_group_messages m
        JOIN users u ON u.id = m.sender_id
        LEFT JOIN students s ON s.user_id = u.id
        WHERE m.group_id = ? AND m.deleted_at IS NULL
        ORDER BY m.id DESC
        LIMIT 600
      `, g.id);
      rows = allRows.filter((m) =>
        normalizeFa(m.body).includes(search) ||
        normalizeFa(m.file_name).includes(search) ||
        normalizeFa(m.sender_name).includes(search)
      ).slice(0, limit).reverse();
    } else if (before > 0) {
      const fetched = all(`
        SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
        FROM chat_group_messages m
        JOIN users u ON u.id = m.sender_id
        LEFT JOIN students s ON s.user_id = u.id
        WHERE m.group_id = ? AND m.deleted_at IS NULL AND m.id < ?
        ORDER BY m.id DESC
        LIMIT ?
      `, g.id, before, limit + 1);
      hasMore = fetched.length > limit;
      rows = fetched.slice(0, limit).reverse();
    } else {
      const fetched = all(`
        SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
        FROM chat_group_messages m
        JOIN users u ON u.id = m.sender_id
        LEFT JOIN students s ON s.user_id = u.id
        WHERE m.group_id = ? AND m.deleted_at IS NULL
        ORDER BY m.id DESC
        LIMIT ?
      `, g.id, limit + 1);
      hasMore = fetched.length > limit;
      rows = fetched.slice(0, limit).reverse();

      const maxId = rows.length ? rows[rows.length - 1].id : 0;
      if (maxId > 0) {
        run(`
          INSERT INTO chat_group_reads (group_id, user_id, last_read_id, muted, updated_at)
          VALUES (?, ?, ?, 0, datetime('now'))
          ON CONFLICT(group_id, user_id) DO UPDATE SET
            last_read_id = MAX(last_read_id, excluded.last_read_id),
            updated_at = datetime('now')
        `, g.id, ctx.user.id, maxId);
      }
    }

    const adminFlag = isGroupAdmin(ctx.user, g);
    return {
      messages: hydrateGroupMessages(rows, g, ctx.user.id),
      has_more: hasMore,
      pinned_message: getPinnedPreview(g),
      admins_only: Boolean(g.admins_only),
      is_admin: adminFlag,
      can_send: !g.admins_only || adminFlag,
      member_count: groupMembers(g).length,
    };
  });

  // ارسال پیام در گروه
  r.post('/api/groups/:id/messages', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    const adminFlag = isGroupAdmin(ctx.user, g);
    if (g.admins_only && !adminFlag) {
      fail(403, 'در حال حاضر فقط مدیر، معلمان و مشاوران مجاز به ارسال پیام در این گروه هستند');
    }

    const body = clampStr(ctx.body.body || '', 4000);
    const attachment = ctx.body.upload_token
      ? resolveUploadToken(ctx.body.upload_token, ctx.user)
      : (ctx.body.file ? validateFilePayload(ctx.body.file, ctx.user) : null);
    if (!body && !attachment) fail(400, 'متن پیام یا فایل پیوست را وارد کنید');

    let replyToId = null;
    if (ctx.body.reply_to_id) {
      const rid = Number(ctx.body.reply_to_id);
      const target = get('SELECT id FROM chat_group_messages WHERE id = ? AND group_id = ? AND deleted_at IS NULL', rid, g.id);
      if (!target) fail(400, 'پیام موردنظر برای پاسخ یافت نشد');
      replyToId = target.id;
    }

    const insertedId = tx(() => {
      const res = run(`
        INSERT INTO chat_group_messages (group_id, sender_id, body, reply_to_id, file_path, file_name, file_mime, file_size)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      g.id, ctx.user.id, body, replyToId,
      attachment?.file_path || null, attachment?.file_name || null, attachment?.file_mime || null, attachment?.file_size || null);

      const mid = Number(res.lastInsertRowid);
      run(`
        INSERT INTO chat_group_reads (group_id, user_id, last_read_id, muted, updated_at)
        VALUES (?, ?, ?, 0, datetime('now'))
        ON CONFLICT(group_id, user_id) DO UPDATE SET
          last_read_id = MAX(last_read_id, excluded.last_read_id),
          updated_at = datetime('now')
      `, g.id, ctx.user.id, mid);
      return mid;
    });

    return hydrateOneGroupMessage(insertedId, g, ctx.user.id);
  });

  // ویرایش پیام گروه
  r.put('/api/groups/:id/messages/:mid', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    const mid = Number(ctx.params.mid);
    const msg = get('SELECT * FROM chat_group_messages WHERE id = ? AND group_id = ? AND deleted_at IS NULL', mid, g.id);
    if (!msg) fail(404, 'پیام یافت نشد');
    if (Number(msg.sender_id) !== Number(ctx.user.id)) fail(403, 'فقط می‌توانید پیام‌های خودتان را ویرایش کنید');

    const body = clampStr(ctx.body.body || '', 4000);
    if (!body && !msg.file_path) fail(400, 'متن پیام نمی‌تواند خالی باشد');

    run("UPDATE chat_group_messages SET body = ?, edited_at = datetime('now') WHERE id = ?", body, msg.id);
    return hydrateOneGroupMessage(msg.id, g, ctx.user.id);
  });

  // حذف پیام گروه
  r.del('/api/groups/:id/messages/:mid', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    const mid = Number(ctx.params.mid);
    const msg = get('SELECT * FROM chat_group_messages WHERE id = ? AND group_id = ? AND deleted_at IS NULL', mid, g.id);
    if (!msg) fail(404, 'پیام یافت نشد');
    const canDelete = Number(msg.sender_id) === Number(ctx.user.id) || isGroupAdmin(ctx.user, g);
    if (!canDelete) fail(403, 'اجازه حذف این پیام را ندارید');

    const oldFile = msg.file_path;
    tx(() => {
      run(`
        UPDATE chat_group_messages
        SET deleted_at = datetime('now'), body = '', file_path = NULL, file_name = NULL, file_mime = NULL, file_size = NULL
        WHERE id = ?
      `, msg.id);
      run('DELETE FROM chat_group_reactions WHERE message_id = ?', msg.id);
      if (Number(g.pinned_message_id) === Number(msg.id)) {
        run('UPDATE chat_groups SET pinned_message_id = NULL WHERE id = ?', g.id);
      }
    });

    safeRemoveUpload(oldFile);
    return { ok: true, id: msg.id, unpinned: Number(g.pinned_message_id) === Number(msg.id) };
  });

  // واکنش ایموجی پیام گروه
  r.post('/api/groups/:id/messages/:mid/react', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    const mid = Number(ctx.params.mid);
    const emoji = String(ctx.body.emoji || '').trim();
    if (!ALLOWED_REACTIONS.includes(emoji)) fail(400, 'واکنش انتخاب‌شده مجاز نیست');
    const msg = get('SELECT id FROM chat_group_messages WHERE id = ? AND group_id = ? AND deleted_at IS NULL', mid, g.id);
    if (!msg) fail(404, 'پیام یافت نشد');

    const exists = get('SELECT 1 FROM chat_group_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', mid, ctx.user.id, emoji);
    if (exists) run('DELETE FROM chat_group_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', mid, ctx.user.id, emoji);
    else run('INSERT INTO chat_group_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)', mid, ctx.user.id, emoji);

    const reactMap = buildReactionsMap('chat_group_reactions', [mid], ctx.user.id);
    return { message_id: mid, reactions: reactMap.get(mid) || [] };
  });

  // سنجاق پیام در گروه
  r.post('/api/groups/:id/pin', {}, (ctx) => {
    const g = requireGroupAccess(ctx);
    if (!isGroupAdmin(ctx.user, g)) fail(403, 'فقط ادمین‌های گروه مجاز به سنجاق کردن پیام هستند');

    const mid = ctx.body.message_id ? Number(ctx.body.message_id) : null;
    if (!mid) {
      run('UPDATE chat_groups SET pinned_message_id = NULL WHERE id = ?', g.id);
      return { ok: true, pinned_message: null };
    }
    const msg = get('SELECT id FROM chat_group_messages WHERE id = ? AND group_id = ? AND deleted_at IS NULL', mid, g.id);
    if (!msg) fail(404, 'پیام موردنظر برای سنجاق یافت نشد');

    run('UPDATE chat_groups SET pinned_message_id = ? WHERE id = ?', mid, g.id);
    const updated = loadGroupRow(g.id);
    return { ok: true, pinned_message: getPinnedPreview(updated) };
  });

  // ---------- ۲. پیام خصوصی (پی‌وی) امن ----------
  // دانش‌آموز: فقط همکلاسی‌ها (و خواندن پیام‌های ارسالی معلم/مدیر در صورت وجود) | معلم و مدیر: اختیار کامل در کانون
  r.get('/api/pv/peers', {}, (ctx) => {
    const uid = ctx.user.id;
    const basePeers = pvPeersFor(ctx.user);
    const byId = new Map(basePeers.map((p) => [Number(p.id), { ...p, can_send: true }]));

    // اگر معلم یا مدیر قبلاً برای دانش‌آموز پی‌وی فرستاده، دانش‌آموز بتواند آن را فقط-خواندنی ببیند
    if (ctx.user.role === 'student') {
      const incomingStaff = all(`
        SELECT DISTINCT m.from_id
        FROM chat_pv_messages m
        JOIN users u ON u.id = m.from_id
        WHERE m.to_id = ? AND m.deleted_at IS NULL AND u.active = 1 AND u.center_id = ? AND u.role IN ('manager','teacher')
      `, uid, ctx.user.center_id);
      for (const row of incomingStaff) {
        if (!byId.has(Number(row.from_id))) {
          const sum = loadPeerSummary(ctx.user, row.from_id);
          if (sum) byId.set(Number(sum.id), { ...sum, can_send: false });
        }
      }
    }

    const mutedSet = new Set(
      all('SELECT peer_id FROM chat_pv_prefs WHERE user_id = ? AND muted = 1', uid).map((x) => Number(x.peer_id)),
    );

    const lastRows = all(`
      SELECT CASE WHEN from_id = ? THEN to_id ELSE from_id END AS other_id, MAX(id) AS mid
      FROM chat_pv_messages
      WHERE (from_id = ? OR to_id = ?) AND deleted_at IS NULL
      GROUP BY other_id
    `, uid, uid, uid);
    const lastMap = new Map();
    for (const lr of lastRows) {
      const m = get(`
        SELECT m.id, m.from_id AS sender_id, u.full_name AS sender_name, m.body, m.file_name, m.file_mime, m.created_at
        FROM chat_pv_messages m
        JOIN users u ON u.id = m.from_id
        WHERE m.id = ?
      `, lr.mid);
      if (m) lastMap.set(Number(lr.other_id), m);
    }

    const unreadMap = new Map(
      all(`
        SELECT from_id, COUNT(*) n
        FROM chat_pv_messages
        WHERE to_id = ? AND read_at IS NULL AND deleted_at IS NULL
        GROUP BY from_id
      `, uid).map((r) => [Number(r.from_id), Number(r.n)]),
    );

    const peers = [...byId.values()].map((p) => ({
      ...p,
      muted: mutedSet.has(Number(p.id)),
      unread: unreadMap.get(Number(p.id)) || 0,
      last_message: lastMap.get(Number(p.id)) || null,
    }));

    peers.sort((a, b) => {
      const ta = a.last_message?.created_at || '';
      const tb = b.last_message?.created_at || '';
      if (ta !== tb) return tb.localeCompare(ta);
      return String(a.full_name).localeCompare(String(b.full_name), 'fa');
    });

    return {
      peers,
      student_only_classmates: ctx.user.role === 'student',
    };
  });

  r.get('/api/pv/:uid/messages', {}, (ctx) => {
    const peerId = Number(ctx.params.uid);
    if (!canPvRead(ctx.user, peerId)) {
      fail(403, ctx.user.role === 'student'
        ? 'دانش‌آموزان فقط مجاز به گفت‌وگوی خصوصی با همکلاسی‌ها، معلمان، مشاور و مدیر کانون خود هستند'
        : 'امکان گفت‌وگوی خصوصی با این کاربر وجود ندارد');
    }
    const peer = loadPeerSummary(ctx.user, peerId);
    if (!peer) fail(404, 'کاربر یافت نشد');

    const limit = Math.min(200, Math.max(10, Number(ctx.query.limit) || 100));
    const before = Number(ctx.query.before) || 0;
    const search = normalizeFa(ctx.query.q || '');

    let rows;
    let hasMore = false;

    if (search) {
      const allRows = all(`
        SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
        FROM chat_pv_messages m
        JOIN users u ON u.id = m.from_id
        LEFT JOIN students s ON s.user_id = u.id
        WHERE ((m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?)) AND m.deleted_at IS NULL
        ORDER BY m.id DESC
        LIMIT 600
      `, ctx.user.id, peerId, peerId, ctx.user.id);
      rows = allRows.filter((m) => normalizeFa(m.body).includes(search) || normalizeFa(m.file_name).includes(search)).slice(0, limit).reverse();
    } else if (before > 0) {
      const fetched = all(`
        SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
        FROM chat_pv_messages m
        JOIN users u ON u.id = m.from_id
        LEFT JOIN students s ON s.user_id = u.id
        WHERE ((m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?)) AND m.deleted_at IS NULL AND m.id < ?
        ORDER BY m.id DESC
        LIMIT ?
      `, ctx.user.id, peerId, peerId, ctx.user.id, before, limit + 1);
      hasMore = fetched.length > limit;
      rows = fetched.slice(0, limit).reverse();
    } else {
      run(
        "UPDATE chat_pv_messages SET read_at = datetime('now') WHERE from_id = ? AND to_id = ? AND read_at IS NULL AND deleted_at IS NULL",
        peerId, ctx.user.id,
      );
      const fetched = all(`
        SELECT m.*, u.full_name AS sender_name, u.role AS sender_role, u.is_counselor AS sender_is_counselor, s.avatar AS sender_avatar
        FROM chat_pv_messages m
        JOIN users u ON u.id = m.from_id
        LEFT JOIN students s ON s.user_id = u.id
        WHERE ((m.from_id = ? AND m.to_id = ?) OR (m.from_id = ? AND m.to_id = ?)) AND m.deleted_at IS NULL
        ORDER BY m.id DESC
        LIMIT ?
      `, ctx.user.id, peerId, peerId, ctx.user.id, limit + 1);
      hasMore = fetched.length > limit;
      rows = fetched.slice(0, limit).reverse();
    }

    const muted = Boolean(get('SELECT muted FROM chat_pv_prefs WHERE user_id = ? AND peer_id = ?', ctx.user.id, peerId)?.muted);
    return {
      peer,
      muted,
      can_send: canPvSend(ctx.user, peerId),
      has_more: hasMore,
      messages: hydratePvMessages(rows, ctx.user.id, peerId),
    };
  });

  r.post('/api/pv/:uid/messages', {}, (ctx) => {
    const peerId = Number(ctx.params.uid);
    if (!canPvSend(ctx.user, peerId)) {
      fail(403, ctx.user.role === 'student'
        ? 'دانش‌آموزان فقط مجاز به ارسال پیام خصوصی به همکلاسی‌ها، معلمان، مشاور و مدیر کانون خود هستند'
        : 'امکان ارسال پیام خصوصی به این کاربر وجود ندارد');
    }

    const body = clampStr(ctx.body.body || '', 4000);
    const attachment = ctx.body.upload_token
      ? resolveUploadToken(ctx.body.upload_token, ctx.user)
      : (ctx.body.file ? validateFilePayload(ctx.body.file, ctx.user) : null);
    if (!body && !attachment) fail(400, 'متن پیام یا فایل پیوست را وارد کنید');

    let replyToId = null;
    if (ctx.body.reply_to_id) {
      const rid = Number(ctx.body.reply_to_id);
      const target = get(`
        SELECT id FROM chat_pv_messages
        WHERE id = ? AND deleted_at IS NULL AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))
      `, rid, ctx.user.id, peerId, peerId, ctx.user.id);
      if (!target) fail(400, 'پیام موردنظر برای پاسخ یافت نشد');
      replyToId = target.id;
    }

    const peer = get('SELECT center_id FROM users WHERE id = ?', peerId);
    const centerId = ctx.user.center_id || peer?.center_id || 1;
    const res = run(`
      INSERT INTO chat_pv_messages (center_id, from_id, to_id, body, reply_to_id, file_path, file_name, file_mime, file_size)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    centerId, ctx.user.id, peerId, body, replyToId,
    attachment?.file_path || null, attachment?.file_name || null, attachment?.file_mime || null, attachment?.file_size || null);

    return hydrateOnePvMessage(Number(res.lastInsertRowid), ctx.user.id, peerId);
  });

  r.put('/api/pv/:uid/messages/:mid', {}, (ctx) => {
    const peerId = Number(ctx.params.uid);
    if (!canPvSend(ctx.user, peerId)) fail(403, 'اجازه ویرایش در این گفت‌وگو را ندارید');
    const mid = Number(ctx.params.mid);
    const msg = get(
      'SELECT * FROM chat_pv_messages WHERE id = ? AND from_id = ? AND to_id = ? AND deleted_at IS NULL',
      mid, ctx.user.id, peerId,
    );
    if (!msg) fail(404, 'پیام یافت نشد');
    const body = clampStr(ctx.body.body || '', 4000);
    if (!body && !msg.file_path) fail(400, 'متن پیام نمی‌تواند خالی باشد');

    run("UPDATE chat_pv_messages SET body = ?, edited_at = datetime('now') WHERE id = ?", body, msg.id);
    return hydrateOnePvMessage(msg.id, ctx.user.id, peerId);
  });

  r.del('/api/pv/:uid/messages/:mid', {}, (ctx) => {
    const peerId = Number(ctx.params.uid);
    if (!canPvRead(ctx.user, peerId)) fail(403, 'دسترسی غیرمجاز');
    const mid = Number(ctx.params.mid);
    const msg = get(`
      SELECT * FROM chat_pv_messages
      WHERE id = ? AND deleted_at IS NULL AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))
    `, mid, ctx.user.id, peerId, peerId, ctx.user.id);
    if (!msg) fail(404, 'پیام یافت نشد');

    const canDelete = Number(msg.from_id) === Number(ctx.user.id) || ['manager', 'teacher', 'admin'].includes(ctx.user.role);
    if (!canDelete) fail(403, 'اجازه حذف این پیام را ندارید');

    const oldFile = msg.file_path;
    tx(() => {
      run(`
        UPDATE chat_pv_messages
        SET deleted_at = datetime('now'), body = '', file_path = NULL, file_name = NULL, file_mime = NULL, file_size = NULL
        WHERE id = ?
      `, msg.id);
      run('DELETE FROM chat_pv_reactions WHERE message_id = ?', msg.id);
    });
    safeRemoveUpload(oldFile);
    return { ok: true, id: msg.id };
  });

  r.post('/api/pv/:uid/messages/:mid/react', {}, (ctx) => {
    const peerId = Number(ctx.params.uid);
    if (!canPvRead(ctx.user, peerId)) fail(403, 'دسترسی غیرمجاز');
    const mid = Number(ctx.params.mid);
    const emoji = String(ctx.body.emoji || '').trim();
    if (!ALLOWED_REACTIONS.includes(emoji)) fail(400, 'واکنش انتخاب‌شده مجاز نیست');
    const msg = get(`
      SELECT id FROM chat_pv_messages
      WHERE id = ? AND deleted_at IS NULL AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))
    `, mid, ctx.user.id, peerId, peerId, ctx.user.id);
    if (!msg) fail(404, 'پیام یافت نشد');

    const exists = get('SELECT 1 FROM chat_pv_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', mid, ctx.user.id, emoji);
    if (exists) run('DELETE FROM chat_pv_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', mid, ctx.user.id, emoji);
    else run('INSERT INTO chat_pv_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)', mid, ctx.user.id, emoji);

    const reactMap = buildReactionsMap('chat_pv_reactions', [mid], ctx.user.id);
    return { message_id: mid, reactions: reactMap.get(mid) || [] };
  });

  r.put('/api/pv/:uid/mute', {}, (ctx) => {
    const peerId = Number(ctx.params.uid);
    if (!canPvRead(ctx.user, peerId)) fail(403, 'دسترسی غیرمجاز');
    const cur = get('SELECT muted FROM chat_pv_prefs WHERE user_id = ? AND peer_id = ?', ctx.user.id, peerId);
    const next = ctx.body.muted !== undefined ? (ctx.body.muted ? 1 : 0) : (cur?.muted ? 0 : 1);
    run(`
      INSERT INTO chat_pv_prefs (user_id, peer_id, muted) VALUES (?, ?, ?)
      ON CONFLICT(user_id, peer_id) DO UPDATE SET muted = excluded.muted
    `, ctx.user.id, peerId, next);
    return { ok: true, muted: Boolean(next) };
  });
}
