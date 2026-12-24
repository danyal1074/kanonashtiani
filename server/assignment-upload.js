import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { UPLOAD_DIR } from './db.js';
import { fail, clampStr, allocateUploadName } from './util.js';

function phonePhotoExtension(prefix) {
  if (prefix.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (prefix.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (/^GIF8[79]a$/.test(prefix.toString('latin1', 0, 6))) return 'gif';
  if (prefix.toString('latin1', 0, 4) === 'RIFF' && prefix.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (prefix.length < 16 || prefix.toString('latin1', 4, 8) !== 'ftyp') return null;
  const brands = [prefix.toString('latin1', 8, 12)];
  const brandEnd = Math.min(prefix.length, prefix.readUInt32BE(0));
  if (brandEnd < 16) return null;
  for (let offset = 16; offset + 4 <= brandEnd; offset += 4) brands.push(prefix.toString('latin1', offset, offset + 4));
  if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return 'avif';
  if (brands.some((brand) => ['heic', 'heix', 'hevc', 'hevx', 'heis', 'heim', 'hevs', 'hevm'].includes(brand))) return 'heic';
  if (brands.some((brand) => brand === 'mif1' || brand === 'msf1')) return 'heif';
  return null;
}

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
        type: typeof file.type === 'string' ? file.type.trim().toLowerCase() : '',
        file_name: clampStr(file.name, 120) || 'فایل',
        note: '',
      };
    });
    for (const { size, type, ...file } of files) {
      // Some mobile pickers leave the MIME type blank or report a generic binary file.
      const prefixSize = Math.min(size, 64);
      const initial = [];
      for await (const part of take(prefixSize)) initial.push(part);
      const prefix = Buffer.concat(initial);
      const extension = phonePhotoExtension(prefix);
      const normalizedType = prefix.subarray(0,5).toString('ascii') === '%PDF-' ? 'application/pdf' : type === 'application/x-zip-compressed' ? 'application/zip' : type;
      const filePath = extension ? `${randomUUID()}.${extension}` : allocateUploadName(normalizedType);
      const destination = path.join(UPLOAD_DIR, filePath);
      const handle = await fs.promises.open(destination, 'wx');
      savedFiles.push({ ...file, file_path: filePath });
      await pipeline(async function* () {
        yield prefix;
        yield* take(size - prefixSize);
      }, handle.createWriteStream());
    }
    if (remainder.length || !(await source.next()).done) fail(400, 'حجم فایل با مشخصات پیوست همخوانی ندارد');
    return clampStr(input.note, 2000);
  } finally {
    await source.return();
    req.resume();
  }
}
