// Each suite runs with isolated data; no requests are made to a deployed server.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
const out = path.resolve('scratch/full-system-audit');
fs.mkdirSync(out, { recursive: true });
const suites = process.argv.slice(2).length ? process.argv.slice(2) : ['smoke', 'test-audit-repairs', 'test-counselor', 'test-migrations', 'test-question-bank', 'test-exam-center', 'test-classroom', 'test-messenger', 'test-teacher-look', 'test-textbooks', 'test-textbook-exercises', 'test-profile-photo', 'test-safe-restore', 'test-system-scope'];
const results = [];
for (const name of suites) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'roshd-suite-'));
  const log = fs.openSync(path.join(out, `${name}.log`), 'w');
  const started = Date.now();
  const child = spawn(process.execPath, ['--experimental-vm-modules', `scripts/${name}.mjs`, ...(name==='test-system-scope'?['--classes']:[])], {
    env: { ...process.env, NODE_ENV: 'test', ROSHD_DATA_DIR: path.join(temp, 'data'), ROSHD_UPLOAD_DIR: path.join(temp, 'uploads') },
    stdio: ['ignore', log, log], windowsHide: true,
  });
  const timeout = setTimeout(() => child.kill(), 300000);
  const code = await new Promise((resolve) => { child.on('exit', resolve); child.on('error', () => resolve(-1)); });
  clearTimeout(timeout); fs.closeSync(log);
  const result = { name, code, seconds: Math.round((Date.now() - started) / 1000), log: `scratch/full-system-audit/${name}.log` };
  results.push(result); console.log(JSON.stringify(result));
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
}
process.exitCode = results.some((r) => r.code !== 0) ? 1 : 0;
