// مدیریت عضویت پویا، همگام‌سازی خودکار گروه‌های کلاسی و کنترل دسترسی پیام‌رسان گروهی و پی‌وی کانون
import { all, get, run } from './db.js';
import { counselorCanSee, counselorScope } from './counselor-access.js';

export const GRADE_FA = {
  1: 'اول', 2: 'دوم', 3: 'سوم', 4: 'چهارم', 5: 'پنجم',
  6: 'ششم', 7: 'هفتم', 8: 'هشتم', 9: 'نهم',
};

export function defaultClassGroupTitle(grade, name) {
  const g = GRADE_FA[Number(grade)] || String(grade || '');
  const clean = String(name || '').trim();
  if (!clean) return `گروه پایه ${g}`;
  if (g && clean.includes(g)) return `گروه کلاس ${clean}`;
  return `گروه کلاس ${g} ${clean}`;
}

export function defaultClassGroupDesc(grade, name) {
  const g = GRADE_FA[Number(grade)] || String(grade || '');
  const clean = String(name || '').trim();
  return `گروه رسمی کلاس ${clean || '—'} پایه ${g}`;
}

// فقط معلم‌ها و مدیر (و ادمین سامانه) حق ساخت گروه و اختیار کامل در پیام‌رسان دارند
export function canCreateGroup(user) {
  return Boolean(user && user.active !== 0 && ['manager', 'teacher', 'admin'].includes(user.role));
}

export function ensureStaffGroups(centerId = null) {
  const centers = centerId != null
    ? all('SELECT id FROM centers WHERE id = ?', Number(centerId))
    : all('SELECT id FROM centers ORDER BY id');
  let created = 0;
  for (const c of centers) {
    if (!get("SELECT 1 FROM chat_groups WHERE center_id = ? AND kind = 'teachers'", c.id)) {
      run(
        `INSERT INTO chat_groups (center_id, class_id, kind, title, description, avatar_tone)
         VALUES (?, NULL, 'teachers', 'گروه معلمان کانون', 'گروه رسمی هماهنگی مدیر و معلمان کانون', 0)`,
        c.id,
      );
      created++;
    }
    if (!get("SELECT 1 FROM chat_groups WHERE center_id = ? AND kind = 'counselors'", c.id)) {
      run(
        `INSERT INTO chat_groups (center_id, class_id, kind, title, description, avatar_tone)
         VALUES (?, NULL, 'counselors', 'گروه مشاوران کانون', 'گروه رسمی هماهنگی مدیر و مشاوران کانون', 2)`,
        c.id,
      );
      created++;
    }
  }
  return created;
}

// ساخت خودکار و ایدمپوتنت گروه برای تمام کلاس‌هایی که هنوز گروه ندارند + گروه‌های کادر
export function ensureClassGroups(centerId = null) {
  ensureStaffGroups(centerId);
  const missing = centerId != null
    ? all(`SELECT c.id, c.center_id, c.grade, c.name
           FROM classes c
           LEFT JOIN chat_groups g ON g.class_id = c.id
           WHERE c.center_id = ? AND g.id IS NULL
           ORDER BY c.grade, c.name`, Number(centerId))
    : all(`SELECT c.id, c.center_id, c.grade, c.name
           FROM classes c
           LEFT JOIN chat_groups g ON g.class_id = c.id
           WHERE g.id IS NULL
           ORDER BY c.center_id, c.grade, c.name`);

  for (const c of missing) {
    run(
      `INSERT OR IGNORE INTO chat_groups (center_id, class_id, kind, title, description, avatar_tone)
       VALUES (?, ?, 'class', ?, ?, ?)`,
      c.center_id,
      c.id,
      defaultClassGroupTitle(c.grade, c.name),
      defaultClassGroupDesc(c.grade, c.name),
      (Number(c.id) + Number(c.grade || 0)) % 7,
    );
  }
  return missing.length;
}

// همگام‌سازی عنوان گروه کلاسی هنگام تغییر نام/پایه کلاس (فقط اگر عنوان هنوز پیش‌فرض باشد)
export function syncClassGroupOnRename(classId, oldGrade, oldName, newGrade, newName) {
  const g = get('SELECT id, title, description FROM chat_groups WHERE class_id = ?', Number(classId));
  if (!g) {
    const cls = get('SELECT id, center_id, grade, name FROM classes WHERE id = ?', Number(classId));
    if (cls) ensureClassGroups(cls.center_id);
    return;
  }
  const prevDefault = defaultClassGroupTitle(oldGrade, oldName);
  const nextDefault = defaultClassGroupTitle(newGrade, newName);
  const prevDesc = defaultClassGroupDesc(oldGrade, oldName);
  const nextDesc = defaultClassGroupDesc(newGrade, newName);
  const nextTitle = g.title === prevDefault ? nextDefault : g.title;
  const finalDesc = g.description === prevDesc ? nextDesc : g.description;
  if (nextTitle !== g.title || finalDesc !== g.description) {
    run('UPDATE chat_groups SET title = ?, description = ? WHERE id = ?', nextTitle, finalDesc, g.id);
  }
}

export function loadGroupRow(groupId) {
  const id = Number(groupId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return get(`
    SELECT g.*, c.grade, c.name AS class_name
    FROM chat_groups g
    LEFT JOIN classes c ON c.id = g.class_id
    WHERE g.id = ?
  `, id) || null;
}

function counselorMatchesClass(scope, grade, classId) {
  const gradeOk = !scope.grades.length || scope.grades.includes(Number(grade));
  const classOk = scope.classes === null || scope.classes.includes(Number(classId));
  return gradeOk && classOk;
}

function teacherClassIdSet(teacherId) {
  const rows = all(`
    SELECT class_id FROM teacher_classes WHERE teacher_id = ?
    UNION
    SELECT class_id FROM schedule WHERE teacher_id = ?
  `, teacherId, teacherId);
  return new Set(rows.map((r) => Number(r.class_id)));
}

export function canAccessGroup(user, groupOrId) {
  if (!user || user.active === 0 || user.role === 'parent') return false;
  const g = typeof groupOrId === 'object' && groupOrId ? groupOrId : loadGroupRow(groupOrId);
  if (!g) return false;
  if (user.role === 'admin') return true;
  if (Number(g.center_id) !== Number(user.center_id)) return false;
  if (user.role === 'manager') return true;

  if (g.kind === 'teachers') {
    return user.role === 'teacher';
  }

  if (g.kind === 'counselors') {
    return user.role === 'counselor' || (user.role === 'teacher' && Boolean(user.is_counselor));
  }

  if (g.kind === 'custom') {
    if (Number(g.created_by) === Number(user.id)) return true;
    return Boolean(get('SELECT 1 FROM chat_group_members WHERE group_id = ? AND user_id = ?', g.id, user.id));
  }

  // گروه کلاسی (kind === 'class')
  if (!g.class_id) return false;
  if (user.role === 'student') {
    const s = get('SELECT class_id FROM students WHERE user_id = ?', user.id);
    return Boolean(s && Number(s.class_id) === Number(g.class_id));
  }
  if (user.role === 'teacher') {
    if (get('SELECT 1 FROM teacher_classes WHERE teacher_id = ? AND class_id = ?', user.id, g.class_id)) return true;
    if (get('SELECT 1 FROM schedule WHERE teacher_id = ? AND class_id = ?', user.id, g.class_id)) return true;
    if (user.is_counselor && counselorMatchesClass(counselorScope(user), g.grade, g.class_id)) return true;
    return false;
  }
  if (user.role === 'counselor') {
    return counselorMatchesClass(counselorScope(user), g.grade, g.class_id);
  }
  return false;
}

export function isGroupAdmin(user, group) {
  if (!user || !group || !canAccessGroup(user, group)) return false;
  if (user.role === 'admin' || user.role === 'manager') return true;
  if (group.kind === 'teachers' || group.kind === 'counselors') return false;
  if (group.kind === 'class') {
    return user.role === 'teacher' || user.role === 'counselor';
  }
  if (Number(group.created_by) === Number(user.id)) return true;
  const m = get('SELECT role FROM chat_group_members WHERE group_id = ? AND user_id = ?', group.id, user.id);
  return m?.role === 'admin';
}

export function canDeleteCustomGroup(user, group) {
  if (!user || !group || group.kind !== 'custom' || !canAccessGroup(user, group)) return false;
  if (user.role === 'admin' || user.role === 'manager') return true;
  return user.role === 'teacher' && Number(group.created_by) === Number(user.id);
}

// فهرست اعضای فعال گروه (بدون افشای شماره تماس یا کد ملی)
export function groupMembers(group) {
  if (!group) return [];
  const byId = new Map();

  const upsert = (row, roleRank, roleLabel, isAdminFlag) => {
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, {
        id: row.id,
        full_name: row.full_name,
        role: row.role,
        role_label: roleLabel,
        is_counselor: Boolean(row.is_counselor),
        avatar: row.avatar || null,
        subject: row.subject || '',
        is_admin: Boolean(isAdminFlag),
        _rank: roleRank,
      });
    } else {
      if (roleRank < existing._rank) {
        existing._rank = roleRank;
        existing.role_label = roleLabel;
      }
      if (row.subject && !existing.subject) existing.subject = row.subject;
      if (isAdminFlag) existing.is_admin = true;
    }
  };

  if (group.kind === 'teachers') {
    const managers = all(
      `SELECT id, full_name, role, is_counselor FROM users WHERE center_id = ? AND role = 'manager' AND active = 1 ORDER BY full_name`,
      group.center_id,
    );
    for (const m of managers) upsert(m, 0, 'مدیر کانون', true);

    const teachers = all(
      `SELECT id, full_name, role, is_counselor FROM users WHERE center_id = ? AND role = 'teacher' AND active = 1 ORDER BY full_name`,
      group.center_id,
    );
    for (const t of teachers) upsert(t, 1, t.is_counselor ? 'معلم و مشاور' : 'معلم', false);
  } else if (group.kind === 'counselors') {
    const managers = all(
      `SELECT id, full_name, role, is_counselor FROM users WHERE center_id = ? AND role = 'manager' AND active = 1 ORDER BY full_name`,
      group.center_id,
    );
    for (const m of managers) upsert(m, 0, 'مدیر کانون', true);

    const counselors = all(
      `SELECT id, full_name, role, is_counselor
       FROM users
       WHERE center_id = ? AND active = 1 AND (role = 'counselor' OR (role = 'teacher' AND is_counselor = 1))
       ORDER BY full_name`,
      group.center_id,
    );
    for (const c of counselors) upsert(c, 2, c.role === 'teacher' ? 'معلم و مشاور' : 'مشاور', false);
  } else if (group.kind === 'custom') {
    const managers = all(
      `SELECT id, full_name, role, is_counselor FROM users WHERE center_id = ? AND role = 'manager' AND active = 1`,
      group.center_id,
    );
    for (const m of managers) upsert(m, 0, 'مدیر کانون', true);

    const rows = all(`
      SELECT u.id, u.full_name, u.role, u.is_counselor, s.avatar, m.role AS member_role
      FROM chat_group_members m
      JOIN users u ON u.id = m.user_id
      LEFT JOIN students s ON s.user_id = u.id
      WHERE m.group_id = ? AND u.active = 1
    `, group.id);
    for (const r of rows) {
      const rank = r.role === 'manager' ? 0 : r.role === 'teacher' ? 1 : r.role === 'counselor' ? 2 : 3;
      const lbl = r.role === 'manager' ? 'مدیر کانون' : r.role === 'teacher' ? 'معلم' : r.role === 'counselor' ? 'مشاور' : 'دانش‌آموز';
      const isAdm = r.role === 'manager' || r.member_role === 'admin' || Number(group.created_by) === Number(r.id);
      upsert(r, rank, lbl, isAdm);
    }
  } else if (group.class_id) {
    // ۱. مدیران کانون
    const managers = all(
      `SELECT id, full_name, role, is_counselor FROM users WHERE center_id = ? AND role = 'manager' AND active = 1`,
      group.center_id,
    );
    for (const m of managers) upsert(m, 0, 'مدیر کانون', true);

    // ۲. معلمان کلاس (از teacher_classes و schedule)
    const teachers = all(`
      SELECT u.id, u.full_name, u.role, u.is_counselor,
             GROUP_CONCAT(DISTINCT sub.subject) AS subject
      FROM users u
      JOIN (
        SELECT teacher_id, subject FROM teacher_classes WHERE class_id = ?
        UNION
        SELECT teacher_id, subject FROM schedule WHERE class_id = ?
      ) sub ON sub.teacher_id = u.id
      WHERE u.center_id = ? AND u.role = 'teacher' AND u.active = 1
      GROUP BY u.id
    `, group.class_id, group.class_id, group.center_id);
    for (const t of teachers) {
      const subj = t.subject ? String(t.subject).split(',').filter(Boolean).join('، ') : '';
      upsert({ ...t, subject: subj }, 1, subj ? `معلم ${subj}` : 'معلم', true);
    }

    // ۳. مشاوران دارای دسترسی به این کلاس
    const counselors = all(
      `SELECT id, full_name, role, is_counselor, counselor_grades_json, counselor_section
       FROM users
       WHERE center_id = ? AND active = 1 AND (role = 'counselor' OR (role = 'teacher' AND is_counselor = 1))`,
      group.center_id,
    );
    for (const c of counselors) {
      if (counselorMatchesClass(counselorScope(c), group.grade, group.class_id)) {
        upsert(c, 2, 'مشاور', true);
      }
    }

    // ۴. دانش‌آموزان کلاس
    const students = all(`
      SELECT u.id, u.full_name, u.role, 0 AS is_counselor, s.avatar
      FROM students s
      JOIN users u ON u.id = s.user_id
      WHERE s.class_id = ? AND u.center_id = ? AND u.active = 1
    `, group.class_id, group.center_id);
    for (const s of students) upsert(s, 3, 'دانش‌آموز', false);
  }

  return [...byId.values()]
    .sort((a, b) => a._rank - b._rank || a.full_name.localeCompare(b.full_name, 'fa'))
    .map(({ _rank, ...rest }) => rest);
}

// گروه‌های مجاز برای یک کاربر (پویا و همیشه همگام با کلاس‌ها)
export function accessibleGroupsFor(user) {
  if (!user || user.active === 0 || user.role === 'parent') return [];
  ensureClassGroups(user.role === 'admin' ? null : user.center_id);

  if (user.role === 'admin') {
    return all(`
      SELECT g.*, c.grade, c.name AS class_name
      FROM chat_groups g
      LEFT JOIN classes c ON c.id = g.class_id
      ORDER BY g.center_id, c.grade, c.name, g.title
    `);
  }

  if (user.role === 'manager') {
    return all(`
      SELECT g.*, c.grade, c.name AS class_name
      FROM chat_groups g
      LEFT JOIN classes c ON c.id = g.class_id
      WHERE g.center_id = ?
      ORDER BY c.grade, c.name, g.title
    `, user.center_id);
  }

  const allCenter = all(`
    SELECT g.*, c.grade, c.name AS class_name
    FROM chat_groups g
    LEFT JOIN classes c ON c.id = g.class_id
    WHERE g.center_id = ?
    ORDER BY c.grade, c.name, g.title
  `, user.center_id);

  const customIds = new Set(
    all('SELECT group_id FROM chat_group_members WHERE user_id = ?', user.id).map((r) => Number(r.group_id)),
  );

  if (user.role === 'student') {
    const s = get('SELECT class_id FROM students WHERE user_id = ?', user.id);
    const cid = s?.class_id ? Number(s.class_id) : null;
    return allCenter.filter((g) => (g.kind === 'custom' ? customIds.has(g.id) : cid && Number(g.class_id) === cid));
  }

  if (user.role === 'teacher') {
    const tSet = teacherClassIdSet(user.id);
    const cScope = user.is_counselor ? counselorScope(user) : null;
    return allCenter.filter((g) => {
      if (g.kind === 'teachers') return true;
      if (g.kind === 'counselors') return Boolean(user.is_counselor);
      if (g.kind === 'custom') return Number(g.created_by) === Number(user.id) || customIds.has(g.id);
      if (tSet.has(Number(g.class_id))) return true;
      return Boolean(cScope && counselorMatchesClass(cScope, g.grade, g.class_id));
    });
  }

  if (user.role === 'counselor') {
    const scope = counselorScope(user);
    return allCenter.filter((g) => {
      if (g.kind === 'counselors') return true;
      if (g.kind === 'teachers') return false;
      return g.kind === 'custom' ? customIds.has(g.id) : counselorMatchesClass(scope, g.grade, g.class_id);
    });
  }

  return [];
}

// ---------- کنترل دسترسی پی‌وی (گفت‌وگوی خصوصی) ----------
// دانش‌آموز: فقط همکلاسی‌های خودش | معلم و مدیر: اختیار کامل در کل کانون | مشاور: همکاران و دانش‌آموزان حوزه خود
function formatPeerRow(r) {
  const gFa = r.grade ? `پایه ${GRADE_FA[Number(r.grade)] || r.grade}${r.class_name ? ' ' + r.class_name : ''}` : '';
  const roleLabel = r.role === 'manager' ? 'مدیر کانون'
    : r.role === 'teacher' ? (r.is_counselor ? 'معلم و مشاور' : 'معلم')
    : r.role === 'counselor' ? 'مشاور'
    : gFa ? `همکلاسی · ${gFa}` : 'دانش‌آموز';
  const staffRoleLabel = r.role === 'student' ? (gFa ? `دانش‌آموز · ${gFa}` : 'دانش‌آموز') : roleLabel;
  return {
    id: r.id,
    full_name: r.full_name,
    role: r.role,
    is_counselor: Boolean(r.is_counselor),
    avatar: r.avatar || null,
    grade: r.grade || null,
    class_id: r.class_id || null,
    class_name: r.class_name || null,
    role_label: staffRoleLabel,
    classmate_label: roleLabel,
  };
}

export function pvPeersFor(user) {
  if (!user || user.active === 0 || user.role === 'parent') return [];

  // دانش‌آموز: همکلاسی‌ها + معلم‌های کلاس خودش + مشاوران حوزه خودش + مدیر کانون
  if (user.role === 'student') {
    const me = get(`
      SELECT s.user_id, s.grade, s.class_id, u.center_id
      FROM students s
      JOIN users u ON u.id = s.user_id
      WHERE s.user_id = ?
    `, user.id);

    const byId = new Map();
    const putPeer = (row, rank, customLabel) => {
      const f = formatPeerRow(row);
      const existing = byId.get(f.id);
      if (!existing) {
        byId.set(f.id, { ...f, role_label: customLabel || f.classmate_label, _rank: rank });
      } else if (rank < existing._rank) {
        existing._rank = rank;
        existing.role_label = customLabel || f.classmate_label;
      }
    };

    // ۱. مدیران کانون
    const managers = all(`
      SELECT id, full_name, role, is_counselor, NULL AS avatar, NULL AS grade, NULL AS class_id, NULL AS class_name
      FROM users
      WHERE center_id = ? AND role = 'manager' AND active = 1 AND id <> ?
      ORDER BY full_name
    `, user.center_id, user.id);
    for (const m of managers) putPeer(m, 0, 'مدیر کانون');

    // ۲. معلم‌های کلاس دانش‌آموز (از teacher_classes و schedule)
    if (me?.class_id) {
      const teachers = all(`
        SELECT u.id, u.full_name, u.role, u.is_counselor, NULL AS avatar, NULL AS grade, NULL AS class_id, NULL AS class_name,
               GROUP_CONCAT(DISTINCT sub.subject) AS subject
        FROM users u
        JOIN (
          SELECT teacher_id, subject FROM teacher_classes WHERE class_id = ?
          UNION
          SELECT teacher_id, subject FROM schedule WHERE class_id = ?
        ) sub ON sub.teacher_id = u.id
        WHERE u.center_id = ? AND u.role = 'teacher' AND u.active = 1 AND u.id <> ?
        GROUP BY u.id
        ORDER BY u.full_name
      `, me.class_id, me.class_id, user.center_id, user.id);
      for (const t of teachers) {
        const subj = t.subject ? String(t.subject).split(',').filter(Boolean).join('، ') : '';
        putPeer(t, 1, subj ? `معلم ${subj}` : 'معلم');
      }
    }

    // ۳. مشاوران دارای دسترسی به این دانش‌آموز
    if (me) {
      const counselors = all(`
        SELECT id, center_id, full_name, role, is_counselor, counselor_grades_json, counselor_section,
               NULL AS avatar, NULL AS grade, NULL AS class_id, NULL AS class_name
        FROM users
        WHERE center_id = ? AND active = 1 AND id <> ? AND (role = 'counselor' OR (role = 'teacher' AND is_counselor = 1))
        ORDER BY full_name
      `, user.center_id, user.id);
      for (const c of counselors) {
        if (counselorCanSee(c, me)) {
          putPeer(c, 2, c.role === 'teacher' ? 'معلم و مشاور' : 'مشاور');
        }
      }
    }

    // ۴. همکلاسی‌های کلاس خودش
    if (me?.class_id) {
      const classmates = all(`
        SELECT u.id, u.full_name, u.role, 0 AS is_counselor, s.avatar, s.grade, s.class_id, c.name AS class_name
        FROM students s
        JOIN users u ON u.id = s.user_id
        LEFT JOIN classes c ON c.id = s.class_id
        WHERE s.class_id = ? AND u.center_id = ? AND u.role = 'student' AND u.active = 1 AND u.id <> ?
        ORDER BY u.full_name
      `, me.class_id, user.center_id, user.id);
      for (const st of classmates) putPeer(st, 3);
    }

    return [...byId.values()]
      .sort((a, b) => a._rank - b._rank || a.full_name.localeCompare(b.full_name, 'fa'))
      .map(({ _rank, ...rest }) => rest);
  }

  // مدیر و معلم: اختیار کامل در پیام‌رسان کل کانون
  if (user.role === 'manager' || user.role === 'teacher') {
    const rows = all(`
      SELECT u.id, u.full_name, u.role, u.is_counselor, s.avatar, s.grade, s.class_id, c.name AS class_name
      FROM users u
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE u.center_id = ? AND u.active = 1 AND u.id <> ? AND u.role IN ('manager','teacher','counselor','student')
      ORDER BY CASE u.role WHEN 'manager' THEN 0 WHEN 'teacher' THEN 1 WHEN 'counselor' THEN 2 ELSE 3 END, s.grade, c.name, u.full_name
    `, user.center_id, user.id);
    return rows.map(formatPeerRow);
  }

  // ادمین سامانه
  if (user.role === 'admin') {
    const rows = all(`
      SELECT u.id, u.full_name, u.role, u.is_counselor, s.avatar, s.grade, s.class_id, c.name AS class_name
      FROM users u
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE u.active = 1 AND u.id <> ? AND u.role IN ('manager','teacher','counselor','student')
      ORDER BY u.center_id, u.role, u.full_name
      LIMIT 400
    `, user.id);
    return rows.map(formatPeerRow);
  }

  // مشاور: مدیر، معلمان، مشاوران و دانش‌آموزان تحت پوشش خود
  if (user.role === 'counselor') {
    const rows = all(`
      SELECT u.id, u.full_name, u.role, u.is_counselor, u.center_id, s.avatar, s.grade, s.class_id, c.name AS class_name
      FROM users u
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE u.center_id = ? AND u.active = 1 AND u.id <> ? AND u.role IN ('manager','teacher','counselor','student')
      ORDER BY CASE u.role WHEN 'manager' THEN 0 WHEN 'teacher' THEN 1 WHEN 'counselor' THEN 2 ELSE 3 END, s.grade, c.name, u.full_name
    `, user.center_id, user.id);
    return rows
      .filter((r) => r.role !== 'student' || counselorCanSee(user, { center_id: r.center_id, grade: r.grade, class_id: r.class_id }))
      .map(formatPeerRow);
  }

  return [];
}

export function canPvWith(user, peerId) {
  const pid = Number(peerId);
  if (!user || user.active === 0 || user.role === 'parent' || !Number.isSafeInteger(pid) || pid <= 0 || pid === Number(user.id)) {
    return false;
  }
  const peer = get(`
    SELECT u.id, u.center_id, u.role, u.active, u.is_counselor, u.counselor_grades_json, u.counselor_section, s.grade, s.class_id
    FROM users u
    LEFT JOIN students s ON s.user_id = u.id
    WHERE u.id = ?
  `, pid);
  if (!peer || !peer.active || !['manager', 'teacher', 'counselor', 'student'].includes(peer.role)) return false;
  if (user.role === 'admin') return true;
  if (Number(peer.center_id) !== Number(user.center_id)) return false;

  if (user.role === 'student') {
    const me = get('SELECT s.user_id, s.grade, s.class_id, u.center_id FROM students s JOIN users u ON u.id = s.user_id WHERE s.user_id = ?', user.id);
    if (peer.role === 'manager') return true;
    if (peer.role === 'student') {
      return Boolean(me?.class_id && peer.class_id && Number(me.class_id) === Number(peer.class_id));
    }
    if (peer.role === 'teacher') {
      if (me?.class_id && (
        get('SELECT 1 FROM teacher_classes WHERE teacher_id = ? AND class_id = ?', peer.id, me.class_id)
        || get('SELECT 1 FROM schedule WHERE teacher_id = ? AND class_id = ?', peer.id, me.class_id)
      )) return true;
      return Boolean(me && peer.is_counselor && counselorCanSee(peer, me));
    }
    if (peer.role === 'counselor') {
      return Boolean(me && counselorCanSee(peer, me));
    }
    return false;
  }
  if (user.role === 'manager' || user.role === 'teacher') return true;
  if (user.role === 'counselor') {
    return peer.role !== 'student' || counselorCanSee(user, peer);
  }
  return false;
}

export function canPvSend(user, peerId) {
  return canPvWith(user, peerId);
}

export function canPvRead(user, peerId) {
  if (canPvWith(user, peerId)) return true;
  if (!user || user.active === 0 || user.role !== 'student') return false;
  const pid = Number(peerId);
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  const peer = get("SELECT id, center_id, role, active FROM users WHERE id = ? AND active = 1 AND role IN ('manager','teacher')", pid);
  if (!peer || Number(peer.center_id) !== Number(user.center_id)) return false;
  return Boolean(get(
    'SELECT 1 FROM chat_pv_messages WHERE from_id = ? AND to_id = ? AND deleted_at IS NULL LIMIT 1',
    pid, user.id,
  ));
}

// مجموع پیام‌های خوانده‌نشده در گروه‌های بی‌صدانشده (برای نشان اعلان منوی اصلی)
export function unreadGroupsCount(user) {
  const groups = accessibleGroupsFor(user);
  if (!groups.length) return 0;
  const reads = new Map(
    all('SELECT group_id, last_read_id, muted FROM chat_group_reads WHERE user_id = ?', user.id)
      .map((r) => [Number(r.group_id), r]),
  );
  let total = 0;
  for (const g of groups) {
    const rd = reads.get(Number(g.id));
    if (rd?.muted) continue;
    const lastRead = Number(rd?.last_read_id || 0);
    const n = get(
      `SELECT COUNT(*) n FROM chat_group_messages
       WHERE group_id = ? AND id > ? AND sender_id <> ? AND deleted_at IS NULL`,
      g.id, lastRead, user.id,
    ).n;
    total += n;
  }
  return total;
}

// مجموع پیام‌های خوانده‌نشده در پی‌وی‌های بی‌صدانشده
export function unreadPvCount(user) {
  if (!user || user.active === 0 || user.role === 'parent') return 0;
  const row = get(`
    SELECT COUNT(*) n
    FROM chat_pv_messages m
    LEFT JOIN chat_pv_prefs p ON p.user_id = ? AND p.peer_id = m.from_id
    WHERE m.to_id = ? AND m.read_at IS NULL AND m.deleted_at IS NULL AND COALESCE(p.muted, 0) = 0
  `, user.id, user.id);
  return Number(row?.n || 0);
}
