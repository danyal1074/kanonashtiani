import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');

export function getLivekitConfig() {
  const url = String(process.env.LIVEKIT_URL || 'wss://rtc.class.kanonashtiani.ir').trim();
  const apiKey = String(process.env.LIVEKIT_API_KEY || '').trim();
  const apiSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
  if (!url || !apiKey || !apiSecret) return null;
  const httpBase = url.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:').replace(/\/+$/, '');
  return { url, httpBase, apiKey, apiSecret };
}

export const livekitEnabled = () => !!getLivekitConfig();

export function signLivekitJwt(payload, { apiKey, apiSecret, ttlSec = 6 * 3600 } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({
    iss: apiKey,
    nbf: now - 10,
    exp: now + ttlSec,
    ...payload,
  }));
  const sig = crypto.createHmac('sha256', apiSecret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function createJoinToken({ identity, name, roomName, metadata = '', canPublish = true, canPublishData = true, roomAdmin = false }) {
  const cfg = getLivekitConfig();
  if (!cfg) throw new Error('تنظیمات سرور صوت و تصویر (LiveKit) کامل نیست');
  return signLivekitJwt({
    sub: String(identity),
    name: String(name || identity),
    metadata: typeof metadata === 'string' ? metadata : JSON.stringify(metadata),
    video: {
      roomJoin: true,
      room: String(roomName),
      canPublish: !!canPublish,
      canSubscribe: true,
      canPublishData: !!canPublishData,
      roomAdmin: !!roomAdmin,
    },
  }, cfg);
}

export async function livekitTwirp(method, body = {}) {
  const cfg = getLivekitConfig();
  if (!cfg) return null;
  const tok = signLivekitJwt({
    sub: 'roshd-panel-server',
    video: { roomAdmin: true, roomCreate: true, roomList: true },
  }, { ...cfg, ttlSec: 120 });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const res = await fetch(`${cfg.httpBase}/twirp/livekit.RoomService/${method}`, {
      method: 'POST',
      signal: ctl.signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tok}`,
      },
      body: JSON.stringify(body),
    });
    const text = await res.text().catch(() => '');
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch {}
    if (!res.ok) {
      throw new Error(data?.msg || data?.message || `LiveKit ${method} -> ${res.status}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}
