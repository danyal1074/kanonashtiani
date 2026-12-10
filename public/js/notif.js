// نشان (بج) آیتم‌های منو برای همهٔ موضوعات — سمت کلاینت
import { api, post, fa } from './core.js';

// کدام مسیر منو به کدام شمارنده وصل است
export const NOTIF_BY_PATH = {
  student: {
    '/messages': 'messages',
    '/announcements': 'announcements',
    '/assignments': 'assignments',
    '/exams': 'exams',
    '/payment': 'fees',
    '/counselor': 'reports',
  },
  teacher: {
    '/messages': 'messages',
    '/announcements': 'announcements',
    '/assignments': 'submissions',
    '/reports': 'reports',
  },
  counselor: {
    '/messages': 'messages',
    '/announcements': 'announcements',
    '/submissions': 'reports',
    '/reports': 'reports',
  },
  manager: {
    '/messages': 'messages',
    '/announcements': 'announcements',
    '/students': 'fees',
    '/fees': 'receipts',
  },
  admin: {},
};

// کلیدهایی که با بازکردن همان بخش، «دیده‌شده» می‌شوند
export const SEEN_KEYS = ['submissions', 'reports', 'sessions'];

let counts = {};
let timer = null;

export const getCounts = () => counts;
export const keyFor = (role, path) => (NOTIF_BY_PATH[role] || {})[String(path || '').split('?')[0]] || null;

export function withBadges(items, role) {
  return items.map((n) => {
    const key = keyFor(role, n.path);
    if (!key) return n;
    const c = counts[key] || 0;
    return { ...n, notifKey: key, badge: c > 0 ? c : (n.badge || 0) };
  });
}

export function paint() {
  for (const el of document.querySelectorAll('[data-notif]')) {
    const key = el.dataset.notif;
    const c = Number(counts[key] || 0);
    let badge = el.querySelector(':scope > .cnt');
    if (!c) { badge?.remove(); continue; }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'cnt';
      el.append(badge);
    }
    badge.textContent = fa(c);
  }
}

export async function refresh(role) {
  try {
    counts = await api('/api/notifications');
    paint();
    if (role && timer === null) {
      timer = setInterval(() => { api('/api/notifications').then((c) => { counts = c; paint(); }).catch(() => {}); }, 60000);
    }
  } catch { /* بی‌صدا: نشان‌ها اختیاری‌اند */ }
  return counts;
}

export async function markSeen(role, path) {
  const key = keyFor(role, path);
  if (!key || !SEEN_KEYS.includes(key)) return;
  try {
    const r = await post('/api/notifications/seen', { key });
    if (r?.counts) { counts = r.counts; paint(); }
  } catch { /* ignore */ }
}
