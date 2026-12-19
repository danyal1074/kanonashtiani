// خزانه رمزنگاری‌شدهٔ اطلاعات ورود کاربران (فقط قابل مشاهده برای مدیر کل سامانه)
import { get, run } from './db.js';
import { encryptSecret, decryptSecret } from './util.js';

let vaultReady = false;
export function ensureVaultTable() {
  if (vaultReady) return;
  run(`
    CREATE TABLE IF NOT EXISTS user_credentials_vault (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      password_enc TEXT,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);
  vaultReady = true;
}

export function saveUserPasswordVault(userId, plainPassword, updatedBy = null) {
  if (!userId || plainPassword == null || String(plainPassword) === '') return;
  try {
    ensureVaultTable();
    const enc = encryptSecret(String(plainPassword));
    run(`
      INSERT INTO user_credentials_vault (user_id, password_enc, updated_by, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        password_enc = excluded.password_enc,
        updated_by = excluded.updated_by,
        updated_at = datetime('now')
    `, Number(userId), enc, updatedBy != null ? Number(updatedBy) : null);
  } catch { /* خطای ذخیره خزانه نباید ورود یا تغییر رمز را متوقف کند */ }
}

export function getUserKnownPassword(u) {
  ensureVaultTable();
  try {
    const v = get('SELECT password_enc FROM user_credentials_vault WHERE user_id=?', Number(u.id));
    if (v?.password_enc) {
      const dec = decryptSecret(v.password_enc);
      if (dec) return { password: dec, source: 'saved' };
    }
  } catch {}
  try {
    const sc = get('SELECT password_enc FROM student_credentials WHERE student_id=?', Number(u.id));
    if (sc?.password_enc) {
      const dec = decryptSecret(sc.password_enc);
      if (dec) return { password: dec, source: 'saved' };
    }
  } catch {}
  if (u.role === 'student' && u.national_code && Number(u.must_change_password)) {
    return { password: String(u.national_code), source: 'initial' };
  }
  return { password: null, source: 'unknown' };
}
