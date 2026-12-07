import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ROSHD_AUDIT_PLAYWRIGHT || 'playwright');
const output = process.argv[2] || 'scratch/ui-audit';
mkdirSync(output, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'roshd-ui-'));
const port = Number(process.env.ROSHD_AUDIT_PORT || 3987);
const base = `http://127.0.0.1:${port}`;
const textbookDetails = Boolean(process.env.ROSHD_AUDIT_TEXTBOOK_DETAILS);
const counselorTeacher = Boolean(process.env.ROSHD_AUDIT_TEACHER_COUNSELOR);
const chartAudit = Boolean(process.env.ROSHD_AUDIT_CHARTS);
const gradeAudit = Boolean(process.env.ROSHD_AUDIT_GRADES);
const env = { ...process.env, PORT: String(port), ROSHD_HOST: '127.0.0.1',
  ROSHD_DATA_DIR: join(tmp, 'data'), ROSHD_UPLOAD_DIR: join(tmp, 'uploads'), ROSHD_DEMO: '1',
  ROSHD_TEXTBOOKS_DIR: textbookDetails ? resolve('data/textbooks/library') : join(tmp, 'textbooks'),
  ROSHD_USER_BURST: '1000', ROSHD_USER_RPS: '100' };
const rows = [], issues = [], missingRoutes = [];
const checks = [];
const overrides = process.env.ROSHD_AUDIT_BASELINE;
const before = new Map();
if (overrides) {
  for (const file of ['css/roshd-system.css', 'js/app.js', 'js/icons.js']) {
    before.set('/' + file, readFileSync(join(overrides, file)));
  }
  for (const file of ['js/core.js', 'js/login.js', 'js/student.js', 'js/shop.js', 'js/teacher.js', 'js/legacy.js']) {
    const source = spawnSync('git', ['show', `a4f1fde:public/${file}`]);
    assert.equal(source.status, 0);
    before.set('/' + file, source.stdout);
  }
}
let server;
let browser;
let textbookRoutes;
const gradeRoles = [];
const alternateLook = Boolean(process.env.ROSHD_AUDIT_ALTERNATE_LOOK);

function inspectPage(root) {
  const visible = item => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden';
  const items = [...document.querySelectorAll('button, input:not([type=hidden]), select, textarea, a[href]')].filter(visible);
  const panel = document.querySelector(root);
  const tasks = panel?.querySelector('.ep-today, .student-today');
  const dock = document.querySelector('.bottom-nav');
  const visibleBottom = dock && visible(dock) ? Math.min(innerHeight, dock.getBoundingClientRect().top) : innerHeight;
  const links = [...(panel?.querySelectorAll('a[href^="#/"], [data-href^="#/"]') || [])]
    .map(item => (item.getAttribute('href') || item.dataset.href).slice(1).split('?')[0]);
  const contact = panel?.querySelector('[data-ms-contact]');
  if (contact) links.push('/messages/' + contact.dataset.msContact);
  return {
    actual: location.hash.slice(1), dir: document.documentElement.dir,
    overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    rendered: Boolean(panel?.textContent.trim()) && !panel?.querySelector('.spinner'),
    failed: Boolean(panel?.textContent.includes('این بخش باز نشد')),
    tasksBelowFold: tasks ? Math.max(0, Math.round(tasks.getBoundingClientRect().bottom - visibleBottom)) : null,
    unlabeled: items.filter(item => !item.textContent.trim() && !item.labels?.length &&
      !item.getAttribute('aria-label') && !item.getAttribute('aria-labelledby') &&
      !item.title && !item.querySelector('img[alt]:not([alt=""])')).length,
    links,
  };
}

try {
  assert.equal(spawnSync(process.execPath, ['server/seed.js'], { env, stdio: 'inherit' }).status, 0);
  const db = new DatabaseSync(join(tmp, 'data', 'roshd.db'));
  db.exec('UPDATE fee_settings SET amount = 0');
  if (counselorTeacher) db.exec(`UPDATE users SET is_counselor = 1, counselor_grades_json = '[7,8,9]' WHERE username = 'teacher'`);
  if (gradeAudit) {
    const find = db.prepare(`
      SELECT u.id FROM users u JOIN students s ON s.user_id = u.id
      WHERE s.grade = ? AND u.gender = ? AND u.username IS NULL AND u.active = 1
      ORDER BY u.id LIMIT 1
    `);
    const rename = db.prepare('UPDATE users SET username = ? WHERE id = ?');
    for (const grade of [4, 5, 6, 7, 8, 9]) {
      for (const gender of ['f', 'm']) {
        const name = `audit-grade-${grade}-${gender}`;
        rename.run(name, find.get(grade, gender).id);
        gradeRoles.push([name, 'student', name, '123456', null, { grade, gender }]);
      }
    }
  }
  db.close();
  if (textbookDetails) {
    const fixture = spawnSync(process.execPath, ['scripts/audit-ui-fixtures.mjs'], { env, encoding: 'utf8' });
    assert.equal(fixture.status, 0, fixture.stderr);
    textbookRoutes = JSON.parse(fixture.stdout);
  }
  server = spawn(process.execPath, ['server/index.js'], { env, stdio: 'inherit' });
  let ready = false;
  for (let i = 0; i < 50 && !ready; i++) {
    try { ready = (await fetch(base + '/api/health')).ok; } catch {}
    if (!ready) await new Promise(resolve => setTimeout(resolve, 150));
  }
  assert(ready, 'Local audit server did not start');
  browser = await chromium.launch({ executablePath: process.env.ROSHD_AUDIT_CHROME, headless: true });
  const roles = gradeAudit ? gradeRoles : alternateLook ? [
    ['manager-classic', 'manager', 'manager', '123456', 'classic'],
    ['teacher-minimal', 'teacher', 'teacher', '123456', 'new'],
  ] : [
    ['public'],
    ['manager', 'manager', 'manager'],
    ['admin', 'admin', 'admin'],
    ['teacher', 'teacher', 'teacher'],
    ['counselor', 'counselor', 'ui_audit', 'AuditExample123!'],
    ['student-elementary', 'student', 'student5'],
    ['student-secondary', 'student', 'student9'],
  ];
  for (const [name, role, identifier, password = '123456', look, sample] of roles) {
    if (process.env.ROSHD_AUDIT_ROLE && name !== process.env.ROSHD_AUDIT_ROLE) continue;
    if (process.env.ROSHD_AUDIT_STUDIO_ONLY && !['manager', 'teacher'].includes(role)) continue;
    if (process.env.ROSHD_AUDIT_HOME_ONLY && role !== 'student') continue;
    if (process.env.ROSHD_AUDIT_DETAILS_ONLY && !['manager', 'teacher', 'student'].includes(role)) continue;
    if (textbookDetails && !textbookRoutes[name]) continue;
    if (counselorTeacher && role !== 'teacher') continue;
    if (chartAudit && !['teacher', 'student-secondary'].includes(name)) continue;
    const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
    if (before.size) await context.route(base + '/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (!before.has(pathname)) return route.continue();
      await route.fulfill({ body: before.get(pathname), contentType: pathname.endsWith('.css') ? 'text/css' : 'text/javascript' });
    });
    if (role) {
      const response = await context.request.post(base + '/api/auth/login', { data: { role, identifier, password } });
      assert(response.ok(), `Login failed: ${name} (${response.status()})`);
      if (look) {
        const change = await context.request.put(base + '/api/me/look', { data: { look } });
        assert(change.ok(), `Could not activate ${look} for ${role}`);
      }
      if (role === 'manager') {
        const create = await context.request.post(base + '/api/manager/counselors', { data: {
          full_name: 'مشاور آزمایشی', username: 'ui_audit', password: 'AuditExample123!', grades: [4, 5, 6, 7, 8, 9], active: true,
        } });
        assert(create.ok(), `Counselor fixture: ${create.status()}`);
      }
      const me = await (await context.request.get(base + '/api/me')).json();
      for (const { id } of me.unseen || []) await context.request.post(`${base}/api/announcements/${id}/seen`, { data: {} });
    }
    const page = await context.newPage();
    page.on('pageerror', error => issues.push({ name, url: page.url(), error: error.message }));
    await page.goto(base + (role ? '/#/home' : '/#/login'));
    await page.locator(role ? '#view' : '#loginForm').waitFor();
    const patterns = await page.evaluate(async role => {
      const urls = { admin: 'admin', manager: 'manager', teacher: 'teacher', counselor: 'counselor', student: 'student' };
      if (!role) return ['/login', ...(await import('/js/shop.js')).publicRoutes.map(route => route.path)];
      return (await import('/js/' + urls[role] + '.js')).routes.map(route => route.path);
    }, role);
    const pending = new Set(patterns.filter(route => !route.includes(':')));
    if (process.env.ROSHD_AUDIT_HOME_ONLY || gradeAudit) {
      pending.clear();
      pending.add('/home');
    }
    if (process.env.ROSHD_AUDIT_STUDIO_ONLY) {
      pending.clear();
      pending.add('/hoosh-studio');
    }
    if (!role) {
      pending.add('/c/ashtiani');
      pending.add('/cart/ashtiani');
      pending.add('/p/1');
    }
    if (alternateLook) {
      if (role === 'manager') pending.add('/qb-books/math-4');
      if (role === 'teacher') pending.add('/qb-books/math-7');
    }
    if (counselorTeacher) {
      pending.clear();
      pending.add('/counselor');
    }
    if (chartAudit) {
      pending.clear();
      pending.add(role === 'teacher' ? '/assignments/report' : '/results');
    }
    if (process.env.ROSHD_AUDIT_DETAILS_ONLY) {
      pending.clear();
      pending.add('/messages');
      if (role === 'student') {
        const selfExam = await context.request.post(base + '/api/student/self-exams', { data: { count: 5 } });
        assert(selfExam.ok(), `Self-assessment fixture: ${selfExam.status()}`);
        pending.add('/self-exam/' + (await selfExam.json()).id);

        const makePractice = async () => {
          const practice = await context.request.post(base + '/api/exam-center/student/quick-practice', { data: {} });
          assert(practice.ok(), `Quick practice fixture: ${practice.status()}`);
          return (await practice.json()).exam_id;
        };
        pending.add('/qb-exam/' + await makePractice());
        const practiceId = await makePractice();
        const attempt = await (await context.request.get(`${base}/api/qb/exams/${practiceId}`)).json();
        const submitted = await context.request.post(`${base}/api/qb/attempts/${attempt.attempt.id}/submit`, { data: { answers: {} } });
        assert(submitted.ok(), `Practice report fixture: ${submitted.status()}`);
        pending.add('/qb-report/' + attempt.attempt.id);
      } else {
        const books = await (await context.request.get(base + '/api/qb/books')).json();
        assert(books.length > 0, 'Question-bank books are unavailable');
        pending.add('/qb-books/' + books[0].id);
      }
    }
    if (textbookDetails) {
      pending.clear();
      for (const route of textbookRoutes[name]) pending.add(route);
    }
    const visited = new Set();
    const dynamic = patterns.filter(route => route.includes(':')).map(pattern => ({
      pattern, regex: new RegExp('^' + pattern.replace(/:\w+/g, '[^/]+') + '$'), found: false,
    }));
    for (const route of pending) {
      if (visited.has(route)) continue;
      visited.add(route);
      for (const width of [1440, 768, 390]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        const start = performance.now();
        const oldContent = role ? await page.locator('#view').elementHandle({ timeout: 1000 }).catch(() => null) : null;
        if (page.url() !== base + '/#' + route) {
          await page.goto(base + '/#' + route);
          if (oldContent) await page.waitForFunction(previous => !previous.isConnected, oldContent, { timeout: 4000 }).catch(() => {});
        }
        const root = role ? '#view' : route === '/login' ? '#loginForm' : '#root';
        await page.locator(root).waitFor({ timeout: 4000 }).catch(() => {});
        await page.waitForFunction(() => !document.querySelector('#view[aria-busy="true"], #view .spinner'), null, { timeout: 4000 }).catch(() => {});
        const announcement = page.locator('.fullscreen [data-ok]').first();
        if (await announcement.isVisible()) await announcement.click();
        await page.waitForTimeout(85);
        const { links, ...record } = await page.evaluate(inspectPage, root);
        for (const link of links) {
          const match = dynamic.find(item => !item.found && item.regex.test(link));
          if (match) { match.found = true; pending.add(link); }
        }
        const file = `${name}-${route.slice(1).replace(/[^a-zA-Z0-9_-]+/g, '-') || 'index'}-${width}.png`;
        await page.screenshot({ path: join(output, file), animations: 'disabled', timeout: 10000 });
        rows.push({ name, route, width, ...record, durationMs: Math.round(performance.now() - start), file });
      }
    }
    missingRoutes.push(...dynamic.filter(item => !item.found && ![...visited].some(route => item.regex.test(route)))
      .map(item => ({ name, route: item.pattern })));
    if (name === 'public') {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(base + '/#/c/ashtiani');
      await page.locator('.product').first().waitFor();
      const product = page.locator('.product .pt[href]').first();
      const productLink = await product.isVisible();
      if (productLink) {
        await product.focus();
        await page.keyboard.press('Enter');
        await page.locator('.pub-main h1').waitFor();
        await page.locator('.pub-main [data-add]').first().click();
        await page.locator('.pub-main a[href^="#/cart/"]').first().click();
        await page.locator('[data-inc]').first().waitFor();
      }
      checks.push({ name: 'Product opens by keyboard and is added to the guest cart', passed: productLink && await page.locator('[data-inc]').first().isVisible() });
      await page.goto(base + '/#/login');
      await page.locator('#adminLink').click();
      checks.push({ name: 'Admin login is identified', passed: (await page.locator('h1').textContent()) === 'ورود مدیر سامانه' });
      if (!before.size) {
        await page.locator('#adminLink').click();
        checks.push({ name: 'Return from admin login restores role focus', passed: await page.locator('[data-role="student"]').evaluate(item => item === document.activeElement) });
      }
      await page.locator('#ident').fill('student5');
      await page.locator('#pw').fill('123456');
      if (before.size) await page.locator('[data-role="student"]').click();
      await page.locator('#loginBtn').click();
      checks.push({ name: 'Student can sign in from the public form', passed: await page.locator('#view').waitFor({ timeout: 5000 }).then(() => true, () => false) });
    }
    if (name === 'admin') {
      await page.goto(base + '/#/managers');
      await page.locator('#newM').click();
      await page.getByRole('dialog').waitFor();
      await page.screenshot({ path: join(output, 'admin-manager-dialog-390.png'), animations: 'disabled' });
      await page.keyboard.press('Escape');
      checks.push({ name: 'Closing manager dialog restores trigger focus', passed: await page.locator('#newM').evaluate(item => item === document.activeElement) });
      const skip = page.locator('.rs-skip-link');
      const skipPresent = await skip.count();
      if (skipPresent) {
        await skip.focus();
        await page.keyboard.press('Enter');
      }
      checks.push({ name: 'Keyboard shortcut reaches main content', passed: Boolean(skipPresent) && await page.locator('#view').evaluate(item => item === document.activeElement) });
    }
    if (name === 'teacher' && !chartAudit && !textbookDetails && !counselorTeacher && !process.env.ROSHD_AUDIT_DETAILS_ONLY && !process.env.ROSHD_AUDIT_STUDIO_ONLY) {
      await page.goto(base + '/#/plans');
      await page.locator('#addP').click();
      const subject = page.locator('[data-ps]').last();
      checks.push({ name: 'Adding a study plan row focuses its subject', passed: await subject.evaluate(item => item === document.activeElement) });
      await subject.fill('تمرین آزمایشی');
      await page.locator('[data-pt]').last().fill('2');
      const save = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/api/teacher/study-plans'));
      await page.locator('#saveP').click();
      checks.push({ name: 'Teacher can save the updated study plan', passed: (await save).ok() });
    }
    if (alternateLook) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(base + '/#/account');
      const toggle = page.locator(`[data-look-set="${look === 'classic' ? 'new' : 'classic'}"]:visible`).last();
      await toggle.click();
      const nextLook = look === 'classic' ? 'new' : 'classic';
      const changed = await page.locator(`body.look-${nextLook} #view`).waitFor({ timeout: 5000 }).then(() => true, () => false);
      checks.push({ name: `${name}: Appearance can be switched from account settings`, passed: changed });
    }
    if (counselorTeacher) {
      await page.goto(base + '/#/counselor');
      for (const [tab, filename] of [
        ['dashboard', 'home'], ['studentsView', 'students'], ['studyView', 'study'],
        ['plansView', 'plans'], ['sessionsView', 'sessions'], ['reportsView', 'reports'],
      ]) {
        await page.locator(`[data-tct="${tab}"]`).click();
        await page.locator('#tcBody > *').first().waitFor();
        const usable = await page.locator('#tcBody').evaluate(host => Boolean(host.textContent.trim()) &&
          !host.textContent.includes('این بخش باز نشد'));
        checks.push({ name: `Teacher counselor tab renders: ${tab}`, passed: usable });
        await page.screenshot({ path: join(output, `teacher-counselor-${filename}-390.png`), animations: 'disabled' });
      }
    }
    if (chartAudit) {
      await page.goto(base + '/#' + (role === 'teacher' ? '/assignments/report' : '/results'));
      await page.locator('#view svg.chart').first().waitFor();
      const details = page.locator('.rs-chart-data').first();
      const found = await details.isVisible();
      if (found) {
        await details.locator('summary').focus();
        await page.keyboard.press('Enter');
        await details.locator('table').evaluate(table => table.scrollIntoView({ block: 'center' }));
      }
      checks.push({ name: `${name}: Chart data opens as a table with the keyboard`, passed: found &&
        await details.locator('tbody th[scope="row"]').first().isVisible() &&
        await details.locator('thead th[scope="col"]').last().isVisible() });
      if (found) await page.screenshot({ path: join(output, `${name}-chart-data-390.png`), animations: 'disabled' });
    }
    if (sample) {
      const elementary = sample.grade <= 6;
      const girl = sample.gender === 'f';
      const expected = elementary ? (girl ? 'avatar-girl-v1.webp' : 'avatar-student-v2.webp')
        : (girl ? 'student-character-girl-v1.webp' : 'student-character.webp');
      const avatar = page.locator(elementary ? '.avwrap img' : '.student-character');
      await avatar.waitFor();
      const shown = await avatar.evaluate((img, file) => img.complete && img.naturalWidth > 0 && img.currentSrc.endsWith(file), expected);
      checks.push({ name: `پایه ${sample.grade}، ${girl ? 'دختر' : 'پسر'}، آواتار متناسب`, passed: shown });
    }
    if (process.env.ROSHD_AUDIT_STUDIO_ONLY) {
      const book = page.locator('button[data-book]').nth(1);
      const bookId = await book.getAttribute('data-book');
      const topics = page.waitForResponse(response => response.url().endsWith(`/api/exam-books/${bookId}/topics`));
      await book.click();
      const response = await topics;
      const selected = page.locator(`button[data-book="${bookId}"][aria-pressed="true"]`);
      const pressState = await selected.waitFor({ timeout: 1000 }).then(() => true, () => false);
      checks.push({ name: `${name}: Changing the studio book shows the selected state`, passed: response.ok() && pressState });
      await page.locator('#openPrintAnswerSheetBtn').click();
      checks.push({ name: `${name}: The answer sheet print dialog opens`, passed: await page.getByRole('dialog').waitFor({ timeout: 5000 }).then(() => true, () => false) });
    }
    if (role === 'student' && process.env.ROSHD_AUDIT_HOME_ONLY) {
      await page.goto(base + '/#/exams');
      await page.locator('a[href^="#/exam/"]').first().click();
      await page.getByRole('dialog').locator('[data-act="1"]').click();
      await page.locator('[data-opt]').first().waitFor();
      const route = new URL(page.url()).hash.slice(1);
      for (const width of [1440, 768, 390]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        const { links, ...record } = await page.evaluate(inspectPage, '#view');
        const file = `${name}-exam-active-${width}.png`;
        await page.screenshot({ path: join(output, file), animations: 'disabled' });
        rows.push({ name, route, width, ...record, file });
      }
      await page.evaluate(() => {
        document.querySelector('[data-opt]').click();
        document.querySelector('#next').click();
      });
      await page.waitForTimeout(350);
      checks.push({ name: `${name}: Manual next cancels queued advance`, passed: await page.locator('[data-go="1"]').evaluate(item => item.classList.contains('cur')) });
      await page.locator('#finish').click();
      await page.getByRole('dialog').locator('[data-act="1"]').click();
      const sent = await page.waitForURL('**/#/results/*', { timeout: 5000 }).then(() => true, () => false);
      checks.push({ name: `${name}: Student can submit the exam and open the report`, passed: sent });
    }
    await context.close();
    console.log(`${name}: ${visited.size} routes`);
  }
} finally {
  writeFileSync(join(output, 'results.json'), JSON.stringify({ rows, issues, missingRoutes, checks }, null, 2));
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = new Promise(resolve => server.once('exit', resolve));
    server.kill();
    await exited;
  }
  rmSync(tmp, { recursive: true, force: true });
}
