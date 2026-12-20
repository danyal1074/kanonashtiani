import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { UPLOAD_DIR } from './db.js';
import { fail, clampStr, allocateUploadName } from './util.js';

export async function readAssignmentUpload(req, savedFiles) {
  if (req.headers['content-type'] !== 'application/octet-stream') fail(415, 'نوع محتوای فایل معتبر نیست');
  // The byte length is for the JSON metadata only. File bodies follow in order.
  const metadataBytes = Number(req.headers['x-assignment-metadata-length']);
  if (!Number.isInteger(metadataBytes) || metadataBytes < 2 || metadataBytes > 32768) fail(400, 'مشخصات پیوست‌ها معتبر نیست');
  const source = req.iterator({ destroyOnReturn: false });
  let remainder = Buffer.alloc(0);
  async function* take(bytes) {
    while (bytes > 0) {
      if (!remainder.length) {
        const { value, done } = await source.next();
        if (done) fail(400, 'بارگذاری فایل کامل نشد');
        remainder = value;
      }
      const count = Math.min(bytes, remainder.length);
      const part = remainder.subarray(0, count);
      remainder = remainder.subarray(count);
      bytes -= count;
      yield part;
    }
  }

  try {
    const metadata = [];
    for await (const part of take(metadataBytes)) metadata.push(part);
    let input;
    try { input = JSON.parse(Buffer.concat(metadata).toString('utf8')); } catch { fail(400, 'مشخصات پیوست‌ها معتبر نیست'); }
    if (!Array.isArray(input?.files) || !input.files.length || input.files.length > 10) fail(400, 'بین ۱ تا ۱۰ فایل انتخاب کنید');
    const files = input.files.map((file) => {
      if (!Number.isSafeInteger(file?.size) || file.size < 1) fail(400, 'فایل خالی یا نامعتبر است');
      return {
        size: file.size,
        file_path: allocateUploadName(typeof file.type === 'string' ? file.type : ''),
        file_name: clampStr(file.name, 120) || 'فایل',
        note: '',
      };
    });
    for (const { size, ...file } of files) {
      const destination = path.join(UPLOAD_DIR, file.file_path);
      const handle = await fs.promises.open(destination, 'wx');
      savedFiles.push(file);
      await pipeline(take(size), handle.createWriteStream());
    }
    if (remainder.length || !(await source.next()).done) fail(400, 'حجم فایل با مشخصات پیوست همخوانی ندارد');
    return clampStr(input.note, 2000);
  } finally {
    await source.return();
    req.resume();
  }
}
