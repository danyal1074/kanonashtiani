// کلاس آنلاین بومی داخل پنل رشد (LiveKit + تخته بی‌نهایت + خروجی PDF + درخواست صدا با تایید معلم)
import { api, post, esc, fa, toast, modal, busy, $ } from './core.js';

const SUBJECT_MAP = {
  MATH: { label: 'ریاضی' },
  SCIENCE: { label: 'علوم' },
  IQ: { label: 'هوش و استعداد' },
  ENGLISH: { label: 'زبان انگلیسی' },
  PERSIAN: { label: 'فارسی و نگارش' },
  COUNSELING: { label: 'مشاوره' },
};

const COLORS = ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea'];
const SVG = {
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
  mic: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>',
  micOff: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" x2="22" y1="2" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" x2="12" y1="19" y2="22"/></svg>',
  cam: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>',
  camOff: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.66 6H14a2 2 0 0 1 2 2v2.5l5.248-3.062A.5.5 0 0 1 22 7.87v8.196"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/><path d="m2 2 20 20"/></svg>',
  screen: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/><path d="m9 10 3-3 3 3"/></svg>',
  hand: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>',
  layout: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>',
  vol: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  panel: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  leave: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91"/><line x1="22" x2="2" y1="2" y2="22"/></svg>',
};

let livekitPromise = null;
function loadLivekit() {
  if (window.LivekitClient) return Promise.resolve(window.LivekitClient);
  if (livekitPromise) return livekitPromise;
  livekitPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/livekit-client.umd.min.js';
    s.async = true;
    const t = setTimeout(() => { livekitPromise = null; reject(new Error('بارگذاری ابزار کلاس آنلاین بیش از حد طول کشید')); }, 15000);
    s.onload = () => {
      clearTimeout(t);
      if (window.LivekitClient) resolve(window.LivekitClient);
      else { livekitPromise = null; reject(new Error('ابزار LiveKit در دسترس نیست')); }
    };
    s.onerror = () => { clearTimeout(t); livekitPromise = null; reject(new Error('خطا در بارگذاری LiveKit')); };
    document.head.appendChild(s);
  });
  return livekitPromise;
}

function backPathFor(me) {
  const role = me?.user?.role;
  if (role === 'student') return '#/classes';
  return '#/online';
}

// ---------- ساخت فایل PDF چندصفحه‌ای از صفحات JPEG بدون کتابخانه خارجی ----------
function buildPdfFromJpegs(pages) {
  const enc = new TextEncoder();
  const chunks = [];
  let offset = 0;
  const offsets = [0];

  const pushStr = (s) => { const b = enc.encode(s); chunks.push(b); offset += b.length; };
  const pushBytes = (b) => { chunks.push(b); offset += b.length; };
  const startObj = (n) => { offsets[n] = offset; pushStr(`${n} 0 obj\n`); };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const nPages = pages.length;
  const kidsRefs = [];
  for (let i = 0; i < nPages; i++) kidsRefs.push(`${3 + i * 3} 0 R`);

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  startObj(2);
  pushStr(`<< /Type /Pages /Kids [${kidsRefs.join(' ')}] /Count ${nPages} >>\nendobj\n`);

  const pageW = 595, pageH = 842; // A4 pt
  for (let i = 0; i < nPages; i++) {
    const pageObj = 3 + i * 3;
    const imgObj = pageObj + 1;
    const contentObj = pageObj + 2;
    const { bytes, width, height } = pages[i];

    startObj(pageObj);
    pushStr(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`);

    startObj(imgObj);
    pushStr(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
    pushBytes(bytes);
    pushStr('\nendstream\nendobj\n');

    const streamStr = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
    startObj(contentObj);
    pushStr(`<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream\nendobj\n`);
  }

  const xrefPos = offset;
  const totalObjs = 2 + nPages * 3 + 1;
  pushStr(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
  for (let i = 1; i < totalObjs; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

  const out = new Uint8Array(offset);
  let p = 0;
  for (const c of chunks) { out.set(c, p); p += c.length; }
  return out;
}

function dataUrlToBytes(dataUrl) {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

function bytesToBase64(bytes) {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

export async function classroomRoomView(el, params, me) {
  const roomKey = String(params?.id || '').trim();
  const backHref = backPathFor(me);
  if (!roomKey) { location.hash = backHref; return; }

  document.body.classList.add('in-classroom-room');
  el.innerHTML = `<div class="cr-lobby"><div class="cr-lobby-inner"><div class="cr-card" style="text-align:center;padding:40px">در حال آماده‌سازی کلاس آنلاین…</div></div></div>`;

  let roomInfo;
  try {
    roomInfo = await api(`/api/classroom/rooms/${encodeURIComponent(roomKey)}`);
  } catch (e) {
    document.body.classList.remove('in-classroom-room');
    el.innerHTML = `<div class="card" style="max-width:460px;margin:40px auto;text-align:center"><h3>ورود به کلاس ممکن نشد</h3><p class="muted">${esc(e.message)}</p><a class="btn primary" href="${backHref}">بازگشت</a></div>`;
    return;
  }

  if (roomInfo.ended) {
    renderEndedScreen(el, roomInfo, backHref);
    return;
  }

  const cleanupFns = [];
  const onHashLeave = () => {
    cleanupFns.forEach((fn) => { try { fn(); } catch {} });
    document.body.classList.remove('in-classroom-room');
  };
  window.addEventListener('hashchange', onHashLeave, { once: true });

  await showPreJoinLobby(el, roomInfo, backHref, cleanupFns, async (joinOpts) => {
    await enterClassroom(el, roomInfo, joinOpts, backHref, cleanupFns);
  });
}

function renderEndedScreen(el, roomInfo, backHref) {
  document.body.classList.remove('in-classroom-room');
  el.innerHTML = `
    <div class="cr-lobby" style="display:grid;place-items:center">
      <div class="cr-card" style="max-width:420px;text-align:center;padding:32px">
        <div style="font-size:44px;margin-bottom:8px">🎉</div>
        <h2 style="margin:0 0 8px">کلاس به پایان رسید</h2>
        <p class="muted" style="margin-bottom:18px">${roomInfo.isTeacher ? 'جلسه با موفقیت بسته شد و حضور و غیاب ذخیره گردید.' : 'آفرین که امروز همراه کلاس بودی!'}</p>
        <a class="btn primary" href="${backHref}">بازگشت به پنل</a>
      </div>
    </div>
  `;
}

// ---------- مرحله ۱: لابی پیش‌ورود ----------
async function showPreJoinLobby(el, roomInfo, backHref, cleanupFns, onJoin) {
  const isTeacher = !!roomInfo.isTeacher;
  let mic = isTeacher;
  let cam = isTeacher;
  let stream = null;
  let raf = 0;
  let audioCtx = null;
  let permission = 'checking';

  const stopPreview = () => {
    cancelAnimationFrame(raf);
    if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
    if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  };
  cleanupFns.push(stopPreview);

  el.innerHTML = `
    <div class="cr-lobby">
      <div class="cr-lobby-inner">
        <div class="cr-lobby-top">
          <a href="${backHref}" class="cr-pill-btn" style="text-decoration:none">${SVG.back} بازگشت به پنل</a>
          <span class="cr-chip ok">${esc(SUBJECT_MAP[roomInfo.subject]?.label || roomInfo.subject)}</span>
        </div>
        <div class="cr-lobby-grid">
          <div class="cr-card">
            <h2 style="margin:0 0 12px;font-size:17px;font-weight:900">${esc(roomInfo.title)}</h2>
            <div class="cr-preview-box">
              <video id="cr-pre-video" autoplay playsinline muted></video>
              <div id="cr-pre-off" style="position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:linear-gradient(145deg,#0f172a,#1e293b)">
                <div style="width:68px;height:68px;border-radius:999px;background:#2563eb;display:grid;place-items:center;font-size:26px;font-weight:900">${esc((roomInfo.user.name || 'ک')[0])}</div>
                <span style="font-size:12.5px;opacity:.85">دوربین خاموش است</span>
              </div>
            </div>
            <div class="cr-meter"><i id="cr-pre-meter"></i></div>
            <div id="cr-pre-status" class="tiny muted" style="margin-top:8px">در حال بررسی دسترسی دوربین و میکروفون…</div>
            <div class="cr-lobby-ctrls">
              <button type="button" class="cr-pill-btn ${mic ? 'on' : 'off'}" id="cr-pre-mic" ${!isTeacher ? 'disabled title="دانش‌آموز پس از ورود باید درخواست صحبت بدهد"' : ''}></button>
              <button type="button" class="cr-pill-btn ${cam ? 'on' : 'off'}" id="cr-pre-cam"></button>
            </div>
          </div>
          <div class="cr-card" style="justify-content:space-between">
            <div>
              <h3 style="margin:0 0 8px;font-size:16px;font-weight:900">آماده ورود به کلاس</h3>
              <p class="small muted" style="margin:0 0 14px">نام شما در کلاس: <b style="color:#0f172a">${esc(roomInfo.user.name)}</b></p>
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;margin-bottom:16px">
                <ul class="small" style="padding-inline-start:18px;line-height:1.95;color:#334155;margin:0">
                  <li>در جای آرام و با نور کافی بنشین.</li>
                  ${isTeacher
                    ? '<li>تخته هوشمند بی‌نهایت است و در پایان کلاس می‌توانید خروجی PDF آن را برای بچه‌ها بفرستید.</li><li>دانش‌آموزان برای صحبت باید درخواست دهند و شما تأیید کنید.</li>'
                    : '<li>تصویر (دوربین) خود را هر زمان می‌توانید باز کنید.</li><li>برای صحبت در کلاس، روی دکمه «درخواست صدا» بزنید تا معلم تأیید کند.</li>'}
                </ul>
              </div>
            </div>
            <button type="button" class="btn primary" id="cr-pre-join" style="width:100%;padding:13px;font-size:15px;border-radius:14px">ورود به کلاس آنلاین</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const videoEl = $('#cr-pre-video', el);
  const offEl = $('#cr-pre-off', el);
  const meterEl = $('#cr-pre-meter', el);
  const statusEl = $('#cr-pre-status', el);
  const micBtn = $('#cr-pre-mic', el);
  const camBtn = $('#cr-pre-cam', el);
  const joinBtn = $('#cr-pre-join', el);

  const syncUi = () => {
    if (!isTeacher) {
      micBtn.innerHTML = `${SVG.micOff} <span>صدا با اجازه معلم</span>`;
      micBtn.className = 'cr-pill-btn off';
    } else {
      micBtn.innerHTML = mic ? `${SVG.mic} <span>میکروفون روشن</span>` : `${SVG.micOff} <span>میکروفون خاموش</span>`;
      micBtn.className = `cr-pill-btn ${mic ? 'on' : 'off'}`;
    }
    camBtn.innerHTML = cam ? `${SVG.cam} <span>دوربین روشن</span>` : `${SVG.camOff} <span>دوربین خاموش</span>`;
    camBtn.className = `cr-pill-btn ${cam ? 'on' : 'off'}`;
    offEl.style.display = (cam && permission === 'granted') ? 'none' : 'flex';
    if (stream) {
      stream.getAudioTracks().forEach((t) => (t.enabled = isTeacher && mic));
      stream.getVideoTracks().forEach((t) => (t.enabled = cam));
    }
  };
  syncUi();

  if (navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: { width: 640, height: 360 },
    })
      .then((s) => {
        if (!el.isConnected) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        permission = 'granted';
        videoEl.srcObject = s;
        statusEl.textContent = isTeacher ? 'دسترسی دوربین و میکروفون برقرار است.' : 'دسترسی دوربین آماده است؛ صدا پس از تایید معلم فعال می‌شود.';
        syncUi();
        try {
          audioCtx = new AudioContext();
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          audioCtx.createMediaStreamSource(s).connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(buf);
            const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
            meterEl.style.width = `${Math.min(100, Math.round((avg / 55) * 100))}%`;
            raf = requestAnimationFrame(tick);
          };
          tick();
        } catch {}
      })
      .catch(() => {
        permission = 'denied';
        statusEl.textContent = 'دسترسی دوربین/میکروفون داده نشد؛ می‌توانید بدون تصویر وارد شوید.';
        syncUi();
      });
  } else {
    permission = 'unavailable';
    statusEl.textContent = 'مرورگر دسترسی مستقیم دوربین ندارد.';
    syncUi();
  }

  if (isTeacher) micBtn.onclick = () => { mic = !mic; syncUi(); };
  camBtn.onclick = () => { cam = !cam; syncUi(); };
  joinBtn.onclick = () => busy(joinBtn, async () => {
    stopPreview();
    await onJoin({ mic: isTeacher && permission === 'granted' && mic, cam: permission === 'granted' && cam });
  });
}

// ---------- مرحله ۲: اتاق کلاس آنلاین ----------
async function enterClassroom(el, roomInfo, joinOpts, backHref, cleanupFns) {
  const LK = await loadLivekit();
  const room = new LK.Room({
    adaptiveStream: true,
    dynacast: true,
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      sampleRate: 48000,
    },
    publishDefaults: {
      audioPreset: LK.AudioPresets?.speech,
      dtx: true,
      red: true,
    },
  });

  const isTeacher = !!roomInfo.isTeacher;
  let stage = roomInfo.state?.stage || 'board';
  let studentsCanDraw = !!roomInfo.state?.studentsCanDraw;
  let micAllowed = isTeacher || !!roomInfo.user.micAllowed;
  let speakRequested = false;
  const speakRequests = new Map(); // identity -> name (فقط معلم می‌بیند)

  let desktopTab = 'people';
  let mobilePanel = 'chat';
  let unreadChat = 0;
  let masterVol = 1;
  let micOn = isTeacher && !!joinOpts.mic;
  let camOn = !!joinOpts.cam;
  let screenOn = false;
  let myHand = false;
  const hands = {};
  const chatMsgs = [...(roomInfo.chat || [])];
  let activities = [...(roomInfo.activities || [])];
  const wbEvents = [...(roomInfo.whiteboard || [])];

  const subj = SUBJECT_MAP[roomInfo.subject] || { label: roomInfo.subject || 'کلاس' };

  el.innerHTML = `
    <div class="cr-room">
      <header class="cr-head">
        <button type="button" class="cr-head-back" id="cr-leave-top" aria-label="خروج از کلاس">${SVG.back}</button>
        <div class="cr-head-title">
          <h1><span class="cr-live-dot"></span>${esc(roomInfo.title)}</h1>
          <div class="cr-head-sub">${esc(subj.label)} ${roomInfo.topic ? `• ${esc(roomInfo.topic)}` : ''} • ${roomInfo.mode === 'PRIVATE' ? 'خصوصی' : 'گروهی'} • <span id="cr-count">${fa(1)}</span> نفر</div>
        </div>
        <span id="cr-conn-badge" class="cr-chip warn">در حال اتصال…</span>
      </header>
      <button type="button" class="cr-audio-banner" id="cr-audio-unblock" style="display:none">🔊 برای شنیدن صدای کلاس اینجا را بزن</button>
      <div id="cr-speak-bar-host"></div>
      <div class="cr-body">
        <section class="cr-stage-col">
          <div class="cr-strip" id="cr-strip"></div>
          <div class="cr-video-grid" id="cr-video-grid" style="display:none"></div>
          <div class="cr-screen-stage" id="cr-screen-stage" style="display:none"></div>
          <div class="cr-board-wrap" id="cr-board-wrap">
            <div class="cr-board-tools" id="cr-board-tools">
              <button type="button" class="cr-tool-btn active" data-tool="pen">قلم</button>
              <button type="button" class="cr-tool-btn" data-tool="hl">ماژیک</button>
              <button type="button" class="cr-tool-btn" data-tool="line">خط</button>
              <button type="button" class="cr-tool-btn" data-tool="rect">مستطیل</button>
              <button type="button" class="cr-tool-btn" data-tool="circle">دایره</button>
              <button type="button" class="cr-tool-btn" data-tool="text">متن</button>
              <button type="button" class="cr-tool-btn" data-tool="eraser">پاک‌کن</button>
              <button type="button" class="cr-tool-btn" data-tool="pan">جابجایی</button>
              <span style="display:inline-flex;gap:4px;margin-inline:4px;flex-shrink:0" id="cr-colors">
                ${COLORS.map((c, i) => `<button type="button" class="cr-color-dot ${i === 0 ? 'active' : ''}" data-color="${c}" style="background:${c}" aria-label="رنگ"></button>`).join('')}
              </span>
              <input type="range" id="cr-size" min="2" max="16" value="3" style="width:62px;flex-shrink:0" title="ضخامت">
              <button type="button" class="cr-tool-btn" id="cr-wb-more">+ صفحه بیشتر</button>
              ${isTeacher ? `<button type="button" class="cr-tool-btn" id="cr-wb-img">تصویر</button><input type="file" id="cr-wb-file" accept="image/*" style="display:none">` : ''}
              <button type="button" class="cr-tool-btn" id="cr-wb-undo">بازگشت</button>
              ${isTeacher ? `<button type="button" class="cr-tool-btn" id="cr-wb-clear">پاک کردن</button><button type="button" class="cr-tool-btn pdf" id="cr-wb-pdf">خروجی PDF</button>` : ''}
            </div>
            <div class="cr-canvas-scroll draw-mode" id="cr-canvas-scroll"><canvas id="cr-canvas"></canvas></div>
            <div class="cr-board-foot">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="cr-chip" id="cr-wb-status">تخته بی‌نهایت آماده است</span>
                ${isTeacher ? `<button type="button" class="cr-tool-btn" id="cr-toggle-draw"></button>` : `<span id="cr-student-draw-note" class="tiny muted"></span>`}
              </div>
              <span class="tiny muted" id="cr-wb-height-label">ارتفاع تخته: نامحدود</span>
            </div>
          </div>
        </section>
        <aside class="cr-aside">
          <div class="cr-tabs" id="cr-desk-tabs">
            <button type="button" class="cr-tab active" data-tab="people">شرکت‌کنندگان</button>
            <button type="button" class="cr-tab" data-tab="chat">چت کلاس <span class="cr-tab-dot" id="cr-chat-dot" style="display:none"></span></button>
            <button type="button" class="cr-tab" data-tab="activity">فعالیت کلاسی</button>
          </div>
          <div class="cr-panel-body" id="cr-aside-body"></div>
        </aside>
      </div>
      <div class="cr-ctrl-wrap" id="cr-ctrl-wrap"></div>
    </div>
  `;

  const audioElements = new Map();
  let audioCtx = null;

  const publishSignal = async (obj) => {
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      await room.localParticipant.publishData(bytes, { reliable: true });
    } catch {}
  };

  // ---------- تخته هوشمند بی‌نهایت ----------
  const canvasScroll = $('#cr-canvas-scroll', el);
  const canvas = $('#cr-canvas', el);
  const ctx2d = canvas.getContext('2d');
  const BOARD_W = 1200;
  let boardH = 1400; // به‌صورت پویا هرچقدر بنویسید رشد می‌کند!
  let tool = 'pen';
  let color = COLORS[0];
  let strokeWidth = 3;
  let drawing = false;
  let curPts = [];
  let startPt = null;
  const loadedImages = new Map();

  const canDrawNow = () => {
    if (isTeacher) return true;
    if (studentsCanDraw) return true;
    try {
      const meta = JSON.parse(room.localParticipant?.metadata || '{}');
      return !!meta.boardAllowed;
    } catch { return false; }
  };

  const updateDrawUi = () => {
    const allowed = canDrawNow();
    $('#cr-board-tools', el).style.display = allowed ? 'flex' : 'none';
    canvasScroll.classList.toggle('draw-mode', allowed && tool !== 'pan');
    canvasScroll.classList.toggle('pan-mode', !allowed || tool === 'pan');
    if (isTeacher) {
      const b = $('#cr-toggle-draw', el);
      b.textContent = studentsCanDraw ? 'نوشتن دانش‌آموزان: باز' : 'نوشتن دانش‌آموزان: بسته';
    } else {
      $('#cr-student-draw-note', el).textContent = allowed ? 'اجازه نوشتن روی تخته برای شما باز است' : 'فقط معلم روی تخته می‌نویسد';
    }
  };

  // مختصات جدید: x در [0..1] عرض، y = yPx / BOARD_W (مستقل از ارتفاع تخته تا با بزرگ شدن تخته چیزی کش نیاید!)
  const maxEventY = () => {
    let maxY = 0;
    let startIdx = 0;
    for (let i = wbEvents.length - 1; i >= 0; i--) {
      if (wbEvents[i].type === 'CLEAR') { startIdx = i + 1; break; }
    }
    for (let i = startIdx; i < wbEvents.length; i++) {
      const ev = wbEvents[i];
      if (ev.pts) for (const p of ev.pts) if (p[1] > maxY) maxY = p[1];
      if (ev.a && ev.a[1] > maxY) maxY = ev.a[1];
      if (ev.b && ev.b[1] > maxY) maxY = ev.b[1];
      if (ev.at && ev.at[1] > maxY) maxY = ev.at[1];
      if (ev.type === 'IMAGE' && ev.y != null) maxY = Math.max(maxY, ev.y + 0.55);
    }
    return maxY;
  };

  const ensureBoardHeight = (minLogicalH) => {
    const needed = Math.max(1400, Math.ceil(minLogicalH / 400) * 400);
    if (needed !== boardH) {
      boardH = needed;
      syncCanvasSize();
    }
  };

  const syncCanvasSize = () => {
    const rectW = Math.max(300, canvasScroll.clientWidth || 800);
    const cssH = Math.round((boardH / BOARD_W) * rectW);
    canvas.style.height = `${cssH}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(BOARD_W * dpr);
    const targetH = Math.round(boardH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const pagesEst = Math.max(1, Math.ceil(boardH / 1696));
    const lbl = $('#cr-wb-height-label', el);
    if (lbl) lbl.textContent = `تخته بی‌نهایت (${fa(pagesEst)} صفحه)`;
    redrawBoard();
  };

  const renderEventOn = (targetCtx, ev, w, scale) => {
    if (ev.type === 'IMAGE' && ev.url) {
      let im = loadedImages.get(ev.url);
      if (!im) {
        im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => redrawBoard();
        im.src = ev.url;
        loadedImages.set(ev.url, im);
      }
      if (im.complete && im.naturalWidth) {
        const dw = Math.min(w * 0.78, im.naturalWidth * scale);
        const dh = dw * (im.naturalHeight / im.naturalWidth);
        const yPos = (ev.y != null ? ev.y : 0.08) * w;
        targetCtx.drawImage(im, (w - dw) / 2, yPos, dw, dh);
      }
      return;
    }
    targetCtx.save();
    targetCtx.lineCap = 'round';
    targetCtx.lineJoin = 'round';
    targetCtx.strokeStyle = ev.tool === 'eraser' ? '#ffffff' : (ev.color || '#0f172a');
    targetCtx.fillStyle = ev.color || '#0f172a';
    targetCtx.globalAlpha = ev.tool === 'hl' ? 0.35 : 1;
    targetCtx.lineWidth = (ev.width || 3) * (ev.tool === 'hl' ? 3.2 : ev.tool === 'eraser' ? 4.5 : 1) * scale;

    if (ev.type === 'STROKE' && Array.isArray(ev.pts) && ev.pts.length) {
      targetCtx.beginPath();
      targetCtx.moveTo(ev.pts[0][0] * w, ev.pts[0][1] * w);
      for (let i = 1; i < ev.pts.length; i++) targetCtx.lineTo(ev.pts[i][0] * w, ev.pts[i][1] * w);
      targetCtx.stroke();
    } else if (ev.type === 'SHAPE' && ev.a && ev.b) {
      const x1 = ev.a[0] * w, y1 = ev.a[1] * w, x2 = ev.b[0] * w, y2 = ev.b[1] * w;
      targetCtx.beginPath();
      if (ev.shape === 'line') { targetCtx.moveTo(x1, y1); targetCtx.lineTo(x2, y2); }
      else if (ev.shape === 'rect') { targetCtx.rect(x1, y1, x2 - x1, y2 - y1); }
      else if (ev.shape === 'circle') {
        const rad = Math.hypot(x2 - x1, y2 - y1);
        targetCtx.arc(x1, y1, rad, 0, Math.PI * 2);
      }
      targetCtx.stroke();
    } else if (ev.type === 'TEXT' && ev.text && ev.at) {
      targetCtx.font = `700 ${18 * scale}px Vazirmatn, sans-serif`;
      targetCtx.fillText(ev.text, ev.at[0] * w, ev.at[1] * w);
    }
    targetCtx.restore();
  };

  const redrawBoard = () => {
    const scale = canvas.width / BOARD_W;
    ctx2d.clearRect(0, 0, canvas.width, canvas.height);
    let startIdx = 0;
    for (let i = wbEvents.length - 1; i >= 0; i--) {
      if (wbEvents[i].type === 'CLEAR') { startIdx = i + 1; break; }
    }
    const undone = new Set();
    for (let i = startIdx; i < wbEvents.length; i++) {
      if (wbEvents[i].type === 'UNDO' && wbEvents[i].targetId) undone.add(wbEvents[i].targetId);
    }
    for (let i = startIdx; i < wbEvents.length; i++) {
      const ev = wbEvents[i];
      if (ev.type === 'UNDO' || (ev.id && undone.has(ev.id))) continue;
      renderEventOn(ctx2d, ev, canvas.width, scale);
    }
  };

  const generateWhiteboardPdf = () => {
    const contentH = Math.max(1696, Math.ceil(maxEventY() * BOARD_W + 240));
    const pageW = 1190; // 2x A4
    const pageH = 1684;
    const totalPages = Math.max(1, Math.ceil(contentH / pageH));
    const scale = pageW / BOARD_W;

    let startIdx = 0;
    for (let i = wbEvents.length - 1; i >= 0; i--) {
      if (wbEvents[i].type === 'CLEAR') { startIdx = i + 1; break; }
    }
    const undone = new Set();
    for (let i = startIdx; i < wbEvents.length; i++) {
      if (wbEvents[i].type === 'UNDO' && wbEvents[i].targetId) undone.add(wbEvents[i].targetId);
    }

    const pages = [];
    for (let p = 0; p < totalPages; p++) {
      const off = document.createElement('canvas');
      off.width = pageW;
      off.height = pageH;
      const octx = off.getContext('2d');
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, pageW, pageH);
      octx.save();
      octx.translate(0, -p * pageH);
      for (let i = startIdx; i < wbEvents.length; i++) {
        const ev = wbEvents[i];
        if (ev.type === 'UNDO' || (ev.id && undone.has(ev.id))) continue;
        renderEventOn(octx, ev, pageW, scale);
      }
      octx.restore();
      const jpgUrl = off.toDataURL('image/jpeg', 0.88);
      pages.push({ bytes: dataUrlToBytes(jpgUrl), width: pageW, height: pageH });
    }
    return buildPdfFromJpegs(pages);
  };

  const openPdfExportModal = () => {
    modal({
      title: 'خروجی PDF تخته کلاس',
      body: `<div class="stack">
        <p class="small muted">تمام نوشته‌ها و تصاویر تخته به‌صورت فایل PDF چندصفحه‌ای آماده می‌شود.</p>
        <div class="field"><label>عنوان فایل جزوه</label><input class="input" id="cr-pdf-title" value="${esc(`جزوه تخته — ${roomInfo.title}`)}"></div>
      </div>`,
      actions: [
        { label: 'بستن', cls: 'ghost', value: false },
        {
          label: 'دانلود PDF',
          cls: 'soft',
          onClick: async (m) => {
            const title = ($('#cr-pdf-title', m)?.value || 'whiteboard').trim();
            const pdfBytes = generateWhiteboardPdf();
            const blob = new Blob([pdfBytes], { type: 'application/pdf' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `${title.replace(/[^\u0600-\u06FF\w-]+/g, '_')}.pdf`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            toast('فایل PDF دانلود شد', 'ok');
            return false;
          },
        },
        {
          label: 'ارسال برای دانش‌آموزان کلاس',
          cls: 'primary',
          onClick: async (m) => {
            const title = ($('#cr-pdf-title', m)?.value || `جزوه تخته — ${roomInfo.title}`).trim();
            const pdfBytes = generateWhiteboardPdf();
            const dataUrl = `data:application/pdf;base64,${bytesToBase64(pdfBytes)}`;
            const res = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/whiteboard/publish-pdf`, {
              title,
              file: { name: 'whiteboard.pdf', data: dataUrl },
            });
            toast('جزوه PDF تخته برای همه دانش‌آموزان کلاس ارسال شد', 'ok');
            const notice = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/chat`, {
              body: `📄 جزوه تخته کلاس با عنوان «${title}» در بخش کتابخانه و جزوه‌های پنل شما قرار گرفت.`,
            }).catch(() => null);
            if (notice?.message) {
              chatMsgs.push(notice.message);
              await publishSignal({ kind: 'chat', msg: notice.message });
              if (desktopTab === 'chat') renderSidePanel($('#cr-aside-body', el), 'chat');
            }
            return true;
          },
        },
      ],
    });
  };

  const emitBoardEvent = async (ev) => {
    wbEvents.push(ev);
    const maxY = maxEventY() * BOARD_W;
    if (maxY > boardH - 350) ensureBoardHeight(maxY + 900);
    else redrawBoard();
    $('#cr-wb-status', el).textContent = 'در حال ذخیره…';
    await publishSignal({ kind: 'wb', ev });
    try {
      await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/whiteboard`, { event: ev });
      $('#cr-wb-status', el).textContent = 'تخته همگام است';
    } catch {
      $('#cr-wb-status', el).textContent = 'خطا در ذخیره تخته';
    }
  };

  const ptOf = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const y = Math.max(0, (e.clientY - r.top) / r.width); // نرمال‌شده به عرض
    return [x, y];
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!canDrawNow() || tool === 'pan') return;
    const p = ptOf(e);
    if (tool === 'text') {
      const txt = prompt('متن روی تخته:');
      if (txt && txt.trim()) void emitBoardEvent({ id: `${Date.now()}-${Math.random()}`, type: 'TEXT', at: p, text: txt.trim(), color });
      return;
    }
    drawing = true;
    canvas.setPointerCapture(e.pointerId);
    startPt = p;
    curPts = [p];
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = ptOf(e);
    const scale = canvas.width / BOARD_W;
    if (['pen', 'hl', 'eraser'].includes(tool)) {
      curPts.push(p);
      redrawBoard();
      renderEventOn(ctx2d, { type: 'STROKE', tool, color, width: strokeWidth, pts: curPts }, canvas.width, scale);
    } else {
      redrawBoard();
      renderEventOn(ctx2d, { type: 'SHAPE', shape: tool, color, width: strokeWidth, a: startPt, b: p }, canvas.width, scale);
    }
  });
  canvas.addEventListener('pointerup', () => {
    if (!drawing) return;
    drawing = false;
    const id = `${Date.now()}-${Math.random()}`;
    if (['pen', 'hl', 'eraser'].includes(tool)) {
      if (curPts.length > 1) void emitBoardEvent({ id, type: 'STROKE', tool, color, width: strokeWidth, pts: curPts });
    } else if (startPt && curPts.length) {
      void emitBoardEvent({ id, type: 'SHAPE', shape: tool, color, width: strokeWidth, a: startPt, b: curPts[curPts.length - 1] });
    }
    curPts = [];
    startPt = null;
  });

  $('#cr-board-tools', el).addEventListener('click', (e) => {
    const tb = e.target.closest('[data-tool]');
    if (tb) {
      tool = tb.dataset.tool;
      el.querySelectorAll('[data-tool]').forEach((x) => x.classList.toggle('active', x === tb));
      updateDrawUi();
    }
    const cb = e.target.closest('[data-color]');
    if (cb) {
      color = cb.dataset.color;
      el.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('active', x === cb));
    }
  });
  $('#cr-size', el).addEventListener('input', (e) => { strokeWidth = Number(e.target.value); });
  $('#cr-wb-more', el).addEventListener('click', () => {
    ensureBoardHeight(boardH + 1000);
    canvasScroll.scrollTo({ top: canvasScroll.scrollHeight, behavior: 'smooth' });
  });
  $('#cr-wb-undo', el).addEventListener('click', () => {
    const last = [...wbEvents].reverse().find((x) => x.type !== 'CLEAR' && x.type !== 'UNDO');
    if (last?.id) void emitBoardEvent({ id: `${Date.now()}`, type: 'UNDO', targetId: last.id });
  });
  if (isTeacher) {
    $('#cr-wb-clear', el).addEventListener('click', () => void emitBoardEvent({ id: `${Date.now()}`, type: 'CLEAR' }));
    $('#cr-wb-pdf', el).addEventListener('click', openPdfExportModal);
    $('#cr-toggle-draw', el).addEventListener('click', async () => {
      studentsCanDraw = !studentsCanDraw;
      updateDrawUi();
      await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'studentsCanDraw', allowed: studentsCanDraw });
      await publishSignal({ kind: 'drawPerm', allowed: studentsCanDraw });
    });
    const wbFile = $('#cr-wb-file', el);
    $('#cr-wb-img', el).addEventListener('click', () => wbFile.click());
    wbFile.addEventListener('change', async () => {
      const f = wbFile.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const yNorm = (canvasScroll.scrollTop + 40) / Math.max(300, canvasScroll.clientWidth);
          const r = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/whiteboard/image`, { file: { name: f.name, data: reader.result } });
          if (r?.url) await emitBoardEvent({ id: `${Date.now()}`, type: 'IMAGE', url: r.url, y: yNorm });
        } catch (err) { toast(err.message, 'err'); }
      };
      reader.readAsDataURL(f);
    });
  }

  ensureBoardHeight(maxEventY() * BOARD_W + 600);
  const ro = new ResizeObserver(syncCanvasSize);
  ro.observe(canvasScroll);
  cleanupFns.push(() => ro.disconnect());

  // ---------- بنر تایید درخواست صحبت برای معلم ----------
  const renderSpeakRequestsBar = () => {
    const host = $('#cr-speak-bar-host', el);
    if (!isTeacher || !speakRequests.size) { host.innerHTML = ''; return; }
    const [reqId, reqName] = speakRequests.entries().next().value;
    host.innerHTML = `
      <div class="cr-speak-bar">
        <span>✋ <b>${esc(reqName)}</b> درخواست باز کردن میکروفون و صحبت دارد</span>
        <div style="display:flex;gap:6px">
          <button type="button" class="btn sm primary" id="cr-approve-speak">تأیید و وصل صدا</button>
          <button type="button" class="btn sm ghost" id="cr-reject-speak">رد</button>
        </div>
      </div>
    `;
    $('#cr-approve-speak', host).onclick = async () => {
      speakRequests.delete(reqId);
      renderSpeakRequestsBar();
      await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'studentMic', identity: reqId, allowed: true });
      await publishSignal({ kind: 'micGrant', id: reqId, allowed: true });
      toast(`اجازه صحبت به ${reqName} داده شد`, 'ok');
      renderSidePanel($('#cr-aside-body', el), desktopTab);
    };
    $('#cr-reject-speak', host).onclick = async () => {
      speakRequests.delete(reqId);
      renderSpeakRequestsBar();
      await publishSignal({ kind: 'micGrant', id: reqId, allowed: false });
    };
  };

  // ---------- رندر ویدیو و شرکت‌کنندگان ----------
  const getParticipants = () => {
    const all = [room.localParticipant, ...room.remoteParticipants.values()].filter(Boolean);
    return all.map((p) => {
      let meta = {};
      try { meta = JSON.parse(p.metadata || '{}'); } catch {}
      const camPub = [...p.videoTrackPublications.values()].find((x) => x.source === LK.Track.Source.Camera);
      const micPub = [...p.audioTrackPublications.values()].find((x) => x.source === LK.Track.Source.Microphone);
      const scrPub = [...p.videoTrackPublications.values()].find((x) => x.source === LK.Track.Source.ScreenShare);
      return {
        p,
        id: p.identity,
        name: p.name || p.identity,
        isLocal: p === room.localParticipant,
        role: meta.role || (p === room.localParticipant ? roomInfo.user.role : 'STUDENT'),
        boardAllowed: !!meta.boardAllowed,
        micAllowed: meta.role === 'TEACHER' || !!meta.micAllowed,
        camTrack: camPub?.track && !camPub.isMuted ? camPub.track : null,
        micOn: !!(micPub && !micPub.isMuted),
        screenTrack: scrPub?.track && !scrPub.isMuted ? scrPub.track : null,
        speaking: !!p.isSpeaking,
        hand: !!hands[p.identity] || (p === room.localParticipant && myHand),
        wantSpeak: speakRequests.has(p.identity),
      };
    });
  };

  const renderTile = (item, cls = 'sm') => {
    const div = document.createElement('div');
    div.className = `cr-tile ${cls} ${item.speaking ? 'speaking' : ''}`;
    if (item.camTrack) {
      const v = item.camTrack.attach();
      v.playsInline = true;
      if (item.isLocal) v.muted = true;
      div.appendChild(v);
    } else {
      const av = document.createElement('div');
      av.className = 'cr-tile-avatar';
      av.textContent = (item.name || 'ک')[0];
      div.appendChild(av);
    }
    const meta = document.createElement('div');
    meta.className = 'cr-tile-meta';
    meta.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.hand || item.wantSpeak ? '✋ ' : ''}${esc(item.name)}</span><span>${item.micOn ? '🎙️' : '🔇'}</span>`;
    div.appendChild(meta);
    return div;
  };

  const renderStage = () => {
    const people = getParticipants();
    $('#cr-count', el).textContent = fa(people.length);
    const scrOwner = people.find((x) => x.screenTrack);
    const effectiveStage = (stage === 'screen' && !scrOwner) ? 'board' : stage;

    const strip = $('#cr-strip', el);
    const grid = $('#cr-video-grid', el);
    const scrBox = $('#cr-screen-stage', el);
    const boardWrap = $('#cr-board-wrap', el);

    strip.innerHTML = '';
    grid.innerHTML = '';
    scrBox.innerHTML = '';

    if (effectiveStage === 'video') {
      strip.style.display = 'none';
      boardWrap.style.display = 'none';
      scrBox.style.display = 'none';
      grid.style.display = 'grid';
      people.forEach((p) => grid.appendChild(renderTile(p, '')));
    } else if (effectiveStage === 'screen' && scrOwner) {
      strip.style.display = 'flex';
      boardWrap.style.display = 'none';
      grid.style.display = 'none';
      scrBox.style.display = 'flex';
      people.forEach((p) => strip.appendChild(renderTile(p, 'sm')));
      const v = scrOwner.screenTrack.attach();
      v.playsInline = true;
      scrBox.appendChild(v);
    } else {
      strip.style.display = 'flex';
      boardWrap.style.display = 'flex';
      grid.style.display = 'none';
      scrBox.style.display = 'none';
      people.forEach((p) => strip.appendChild(renderTile(p, 'sm')));
      syncCanvasSize();
    }
  };

  const renderSidePanel = (targetBox, tab) => {
    if (!targetBox) return;
    const people = getParticipants();
    if (tab === 'chat') {
      targetBox.innerHTML = `
        <div class="cr-chat-list" id="cr-chat-list">
          ${chatMsgs.map((m) => `<div class="cr-msg ${m.user_role === 'TEACHER' ? 'teacher' : ''}"><b>${esc(m.user_name)}</b><div style="margin-top:2px">${esc(m.body)}</div></div>`).join('') || '<p class="muted small center">هنوز پیامی ارسال نشده است.</p>'}
        </div>
        <form id="cr-chat-form" style="display:flex;gap:6px">
          <input class="input" id="cr-chat-inp" placeholder="پیام خود را بنویسید…" style="flex:1">
          <button class="btn primary sm" type="submit">ارسال</button>
        </form>
      `;
      const list = $('#cr-chat-list', targetBox);
      list.scrollTop = list.scrollHeight;
      $('#cr-chat-form', targetBox).onsubmit = async (e) => {
        e.preventDefault();
        const inp = $('#cr-chat-inp', targetBox);
        const txt = inp.value.trim();
        if (!txt) return;
        inp.value = '';
        try {
          const r = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/chat`, { body: txt });
          if (r?.message) {
            chatMsgs.push(r.message);
            await publishSignal({ kind: 'chat', msg: r.message });
            renderSidePanel(targetBox, 'chat');
          }
        } catch (err) { toast(err.message, 'err'); }
      };
      return;
    }

    if (tab === 'people') {
      targetBox.innerHTML = `
        ${isTeacher ? `<button type="button" class="btn ghost sm" id="cr-mute-all">بستن صدای همه دانش‌آموزان</button>` : ''}
        ${people.map((p) => `
          <div class="cr-person-row">
            <div style="min-width:0">
              <b style="font-size:13px">${p.hand || p.wantSpeak ? '✋ ' : ''}${esc(p.name)}</b>
              <div class="tiny muted">${p.role === 'TEACHER' ? 'معلم / میزبان' : (p.wantSpeak ? 'درخواست صحبت دارد' : (p.micAllowed ? 'مجاز به صحبت' : 'دانش‌آموز'))} ${p.micOn ? '• صدا وصل' : ''}</div>
            </div>
            ${isTeacher && !p.isLocal ? `
              <div style="display:flex;gap:4px;flex-shrink:0">
                <button type="button" class="btn sm ${p.micAllowed ? 'primary' : 'ghost'}" data-mic-p="${esc(p.id)}" data-allow="${p.micAllowed ? '0' : '1'}" title="اجازه/قطع صدا">${p.micAllowed ? 'قطع صدا' : 'اجازه صحبت'}</button>
                <button type="button" class="btn sm ${p.boardAllowed ? 'primary' : 'ghost'}" data-brd-p="${esc(p.id)}" data-allow="${p.boardAllowed ? '0' : '1'}" title="اجازه تخته">تخته</button>
              </div>
            ` : ''}
          </div>
        `).join('')}
      `;
      if (isTeacher) {
        $('#cr-mute-all', targetBox)?.addEventListener('click', async () => {
          speakRequests.clear();
          renderSpeakRequestsBar();
          await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'allStudentsMic', allowed: false });
          await publishSignal({ kind: 'micGrant', id: 'ALL', allowed: false });
          toast('صدای همه دانش‌آموزان بسته شد', 'ok');
          renderSidePanel(targetBox, 'people');
        });
        targetBox.querySelectorAll('[data-mic-p]').forEach((b) => {
          b.onclick = async () => {
            const allow = b.dataset.allow === '1';
            speakRequests.delete(b.dataset.micP);
            renderSpeakRequestsBar();
            await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'studentMic', identity: b.dataset.micP, allowed: allow });
            await publishSignal({ kind: 'micGrant', id: b.dataset.micP, allowed: allow });
            toast(allow ? 'اجازه صحبت داده شد' : 'اجازه صحبت لغو شد', 'ok');
            renderSidePanel(targetBox, 'people');
          };
        });
        targetBox.querySelectorAll('[data-brd-p]').forEach((b) => {
          b.onclick = async () => {
            await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'studentBoard', identity: b.dataset.brdP, allowed: b.dataset.allow === '1' });
            toast('دسترسی تخته به‌روزرسانی شد', 'ok');
            renderSidePanel(targetBox, 'people');
          };
        });
      }
      return;
    }

    targetBox.innerHTML = `
      ${isTeacher ? `
        <form id="cr-act-new" class="cr-act-card">
          <b style="font-size:13px">ایجاد سؤال یا نظرسنجی سریع</b>
          <input class="input" id="cr-act-q" placeholder="صورت سؤال…" style="margin-top:8px">
          <input class="input" id="cr-act-opts" placeholder="گزینه‌ها با ویرگول (مثلاً: بله، خیر)" style="margin-top:6px">
          <button class="btn primary sm" type="submit" style="margin-top:8px;width:100%">شروع فعالیت کلاسی</button>
        </form>
      ` : ''}
      ${activities.map((a) => `
        <div class="cr-act-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <b style="font-size:13.5px">${esc(a.title)}</b>
            <span class="cr-chip ${a.status === 'open' ? 'ok' : ''}">${a.status === 'open' ? 'باز' : 'بسته'}</span>
          </div>
          ${a.options.map((opt) => {
            const cnt = a.counts?.[opt] || 0;
            return `<button type="button" class="cr-opt-btn ${a.myAnswer === opt ? 'picked' : ''}" data-act-id="${a.id}" data-ans="${esc(opt)}" ${a.status !== 'open' || isTeacher ? 'disabled' : ''}>${esc(opt)} <span class="tiny muted" style="float:left">${fa(cnt)} رای</span></button>`;
          }).join('')}
          ${isTeacher && a.status === 'open' ? `<button type="button" class="btn ghost sm" data-act-close="${a.id}" style="margin-top:8px;width:100%">بستن فعالیت</button>` : ''}
        </div>
      `).join('') || '<p class="muted small center">هنوز فعالیتی شروع نشده است.</p>'}
    `;

    if (isTeacher) {
      $('#cr-act-new', targetBox)?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = $('#cr-act-q', targetBox).value.trim();
        const opts = $('#cr-act-opts', targetBox).value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
        if (!title || opts.length < 2) return toast('سؤال و حداقل ۲ گزینه وارد کنید', 'err');
        const r = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/activities`, { title, kind: 'choice', options: opts });
        activities = r.activities || [];
        await publishSignal({ kind: 'activities', activities });
        renderSidePanel(targetBox, 'activity');
      });
      targetBox.querySelectorAll('[data-act-close]').forEach((b) => {
        b.onclick = async () => {
          const r = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/activities/${b.dataset.actClose}/close`);
          activities = r.activities || [];
          await publishSignal({ kind: 'activities', activities });
          renderSidePanel(targetBox, 'activity');
        };
      });
    } else {
      targetBox.querySelectorAll('[data-act-id]').forEach((b) => {
        b.onclick = async () => {
          const r = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/activities/${b.dataset.actId}/answer`, { answer: b.dataset.ans });
          activities = r.activities || [];
          await publishSignal({ kind: 'activities', activities });
          renderSidePanel(targetBox, 'activity');
          toast('پاسخ شما ثبت شد', 'ok');
        };
      });
    }
  };

  // ---------- نوار کنترل پایین (۵ دکمه ثابت در موبایل بدون بریدگی + کامل در دسکتاپ) ----------
  const openVolumeModal = () => {
    modal({
      title: 'ولوم صدای کلاس',
      body: `<div class="stack">
        <input type="range" id="cr-vol-rng" min="0" max="4" step="0.1" value="${masterVol}" dir="ltr">
        <div class="row" style="gap:6px">${[1, 2, 3, 4].map((v) => `<button type="button" class="btn sm ghost" data-v="${v}">${fa(v * 100)}٪</button>`).join('')}</div>
        <p class="tiny muted">در ولوم ۱۰۰٪ صدای استاندارد بدون نویز پخش می‌شود؛ در صورت کم بودن صدا ولوم را بالاتر ببرید.</p>
      </div>`,
      onOpen: (m) => {
        const applyVol = (v) => {
          masterVol = v;
          for (const item of audioElements.values()) {
            if (v <= 1) {
              if (item.gain) item.gain.gain.value = 0;
              item.audioEl.muted = false;
              item.audioEl.volume = Math.max(0, v);
            } else {
              ensureBoostChain(item);
              if (item.gain) {
                item.audioEl.muted = true;
                item.gain.gain.value = Math.min(4, v);
              } else {
                item.audioEl.muted = false;
                item.audioEl.volume = 1;
              }
            }
          }
          renderControls();
        };
        $('#cr-vol-rng', m).oninput = (e) => applyVol(Number(e.target.value));
        m.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { $('#cr-vol-rng', m).value = b.dataset.v; applyVol(Number(b.dataset.v)); }; });
      },
    });
  };

  const openLayoutModal = () => {
    modal({
      title: 'مدیریت صفحه نمایش',
      body: `<div class="stack">
        <button type="button" class="btn ${stage === 'board' ? 'primary' : 'ghost'}" data-st="board">تخته هوشمند بی‌نهایت</button>
        <button type="button" class="btn ${stage === 'video' ? 'primary' : 'ghost'}" data-st="video">تصویر افراد</button>
        <button type="button" class="btn ${stage === 'screen' ? 'primary' : 'ghost'}" data-st="screen">اشتراک صفحه</button>
      </div>`,
      onOpen: (m, close) => {
        m.querySelectorAll('[data-st]').forEach((b) => {
          b.onclick = async () => {
            stage = b.dataset.st;
            await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'stage', stage });
            await publishSignal({ kind: 'stage', stage });
            renderStage(); close();
          };
        });
      },
    });
  };

  const openLeaveModal = () => {
    modal({
      title: 'خروج از کلاس',
      body: `<p class="small">آیا می‌خواهید از کلاس خارج شوید؟${isTeacher ? ' پیش از پایان می‌توانید خروجی PDF تخته را برای دانش‌آموزان ارسال کنید.' : ''}</p>`,
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        ...(isTeacher ? [{ label: 'خروجی PDF تخته', cls: 'soft', onClick: () => { openPdfExportModal(); return true; } }] : []),
        {
          label: 'خروج از کلاس',
          onClick: async () => {
            await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/leave`).catch(() => {});
            cleanupFns.forEach((fn) => { try { fn(); } catch {} });
            location.hash = backHref;
            return true;
          },
        },
        ...(isTeacher ? [{
          label: 'پایان کلاس برای همه',
          cls: 'red',
          onClick: async () => {
            await publishSignal({ kind: 'ended' });
            await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/end`).catch(() => {});
            cleanupFns.forEach((fn) => { try { fn(); } catch {} });
            renderEndedScreen(el, roomInfo, backHref);
            return true;
          },
        }] : []),
      ],
    });
  };

  const handleMicClick = async () => {
    if (!isTeacher && !micAllowed) {
      speakRequested = !speakRequested;
      await publishSignal({ kind: 'speakReq', id: roomInfo.user.id, name: roomInfo.user.name, want: speakRequested });
      toast(speakRequested ? 'درخواست صحبت برای معلم ارسال شد' : 'درخواست صحبت لغو شد', speakRequested ? 'ok' : '');
      renderControls();
      return;
    }
    try {
      micOn = !micOn;
      await room.localParticipant.setMicrophoneEnabled(micOn);
      renderControls(); renderStage();
    } catch (e) {
      micOn = !micOn;
      toast(e.message || 'خطا در میکروفون', 'err');
    }
  };

  const handleCamClick = async () => {
    try {
      camOn = !camOn;
      await room.localParticipant.setCameraEnabled(camOn);
      renderControls(); renderStage();
    } catch (e) {
      camOn = !camOn;
      toast(e.message || 'خطا در دوربین', 'err');
    }
  };

  const handleScreenClick = async () => {
    try {
      screenOn = !screenOn;
      await room.localParticipant.setScreenShareEnabled(screenOn);
      if (screenOn && isTeacher) {
        stage = 'screen';
        await publishSignal({ kind: 'stage', stage });
      }
      renderControls(); renderStage();
    } catch (e) {
      screenOn = !screenOn;
      toast(e.message || 'اشتراک صفحه لغو شد', 'err');
    }
  };

  const renderControls = () => {
    const isDesktop = window.innerWidth >= 1024;
    const badgeCount = unreadChat + (isTeacher ? speakRequests.size : 0);

    let micCls = micOn ? 'active' : 'off';
    let micIcon = micOn ? SVG.mic : SVG.micOff;
    let micLabel = micOn ? 'صدا وصل' : 'صدا قطع';
    if (!isTeacher && !micAllowed) {
      micCls = speakRequested ? 'pending' : 'off';
      micIcon = speakRequested ? SVG.hand : SVG.micOff;
      micLabel = speakRequested ? 'در انتظار تایید' : 'درخواست صدا';
    }

    const wrap = $('#cr-ctrl-wrap', el);
    if (isDesktop) {
      wrap.innerHTML = `<div class="cr-ctrl-bar">
        <button type="button" class="cr-ctrl-btn ${micCls}" id="cr-btn-mic">${micIcon}<span>${micLabel}</span></button>
        <button type="button" class="cr-ctrl-btn ${camOn ? 'active' : 'off'}" id="cr-btn-cam">${camOn ? SVG.cam : SVG.camOff}<span>${camOn ? 'دوربین باز' : 'دوربین بسته'}</span></button>
        ${isTeacher ? `<button type="button" class="cr-ctrl-btn ${screenOn ? 'active' : ''}" id="cr-btn-scr">${SVG.screen}<span>اشتراک صفحه</span></button>` : ''}
        ${isTeacher
          ? `<button type="button" class="cr-ctrl-btn" id="cr-btn-layout">${SVG.layout}<span>نمایش</span></button>`
          : `<button type="button" class="cr-ctrl-btn ${myHand ? 'active' : ''}" id="cr-btn-hand">${SVG.hand}<span>${myHand ? 'پایین آوردن' : 'دست بلند'}</span></button>`}
        <button type="button" class="cr-ctrl-btn" id="cr-btn-vol">${SVG.vol}<span>ولوم ${fa(Math.round(masterVol * 100))}٪</span></button>
        <button type="button" class="cr-ctrl-btn danger" id="cr-btn-leave">${SVG.leave}<span>خروج</span></button>
      </div>`;
    } else {
      // موبایل: دقیقاً ۵ دکمه بدون هیچ بیرون‌زدگی
      wrap.innerHTML = `<div class="cr-ctrl-bar">
        <button type="button" class="cr-ctrl-btn ${micCls}" id="cr-btn-mic">${micIcon}<span>${micLabel}</span></button>
        <button type="button" class="cr-ctrl-btn ${camOn ? 'active' : 'off'}" id="cr-btn-cam">${camOn ? SVG.cam : SVG.camOff}<span>${camOn ? 'دوربین' : 'دوربین بسته'}</span></button>
        ${isTeacher
          ? `<button type="button" class="cr-ctrl-btn" id="cr-btn-layout">${SVG.layout}<span>نمایش</span></button>`
          : `<button type="button" class="cr-ctrl-btn ${myHand ? 'active' : ''}" id="cr-btn-hand">${SVG.hand}<span>${myHand ? 'دست پایین' : 'دست بلند'}</span></button>`}
        <button type="button" class="cr-ctrl-btn" id="cr-btn-more">${SVG.panel}<span>پنل / بیشتر</span>${badgeCount ? `<span class="cr-ctrl-badge">${fa(badgeCount)}</span>` : ''}</button>
        <button type="button" class="cr-ctrl-btn danger" id="cr-btn-leave">${SVG.leave}<span>خروج</span></button>
      </div>`;
    }

    $('#cr-btn-mic', wrap).onclick = handleMicClick;
    $('#cr-btn-cam', wrap).onclick = handleCamClick;
    $('#cr-btn-scr', wrap)?.addEventListener('click', handleScreenClick);
    $('#cr-btn-layout', wrap)?.addEventListener('click', openLayoutModal);
    $('#cr-btn-vol', wrap)?.addEventListener('click', openVolumeModal);
    $('#cr-btn-leave', wrap).onclick = openLeaveModal;
    $('#cr-leave-top', el).onclick = openLeaveModal;
    $('#cr-btn-hand', wrap)?.addEventListener('click', async () => {
      myHand = !myHand;
      await publishSignal({ kind: 'hand', id: roomInfo.user.id, up: myHand });
      renderControls(); renderStage();
    });
    $('#cr-btn-more', wrap)?.addEventListener('click', () => {
      modal({
        title: 'امکانات و پنل‌های کلاس',
        body: `
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">
            <button type="button" class="btn sm ghost" id="cr-m-vol">🔊 ولوم (${fa(Math.round(masterVol * 100))}٪)</button>
            ${isTeacher ? `<button type="button" class="btn sm ghost" id="cr-m-scr">🖥️ اشتراک صفحه</button><button type="button" class="btn sm soft" id="cr-m-pdf">📄 خروجی PDF تخته</button>` : ''}
          </div>
          <div class="cr-tabs" id="cr-mob-tabs">
            <button type="button" class="cr-tab ${mobilePanel === 'people' ? 'active' : ''}" data-mt="people">شرکت‌کنندگان</button>
            <button type="button" class="cr-tab ${mobilePanel === 'chat' ? 'active' : ''}" data-mt="chat">چت کلاس</button>
            <button type="button" class="cr-tab ${mobilePanel === 'activity' ? 'active' : ''}" data-mt="activity">فعالیت</button>
          </div>
          <div id="cr-mob-body" style="min-height:240px;max-height:46dvh;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-top:10px"></div>
        `,
        onOpen: (m, close) => {
          $('#cr-m-vol', m).onclick = () => { close(); openVolumeModal(); };
          $('#cr-m-scr', m)?.addEventListener('click', () => { close(); handleScreenClick(); });
          $('#cr-m-pdf', m)?.addEventListener('click', () => { close(); openPdfExportModal(); });
          let cur = mobilePanel || 'chat';
          const body = $('#cr-mob-body', m);
          const draw = () => {
            if (cur === 'chat') { unreadChat = 0; renderControls(); }
            renderSidePanel(body, cur);
          };
          draw();
          m.querySelectorAll('[data-mt]').forEach((b) => {
            b.onclick = () => {
              cur = b.dataset.mt;
              mobilePanel = cur;
              m.querySelectorAll('[data-mt]').forEach((x) => x.classList.toggle('active', x === b));
              draw();
            };
          });
        },
      });
    });
  };

  $('#cr-desk-tabs', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    desktopTab = b.dataset.tab;
    if (desktopTab === 'chat') { unreadChat = 0; $('#cr-chat-dot', el).style.display = 'none'; }
    el.querySelectorAll('#cr-desk-tabs .cr-tab').forEach((x) => x.classList.toggle('active', x === b));
    renderSidePanel($('#cr-aside-body', el), desktopTab);
  });

  const onResize = () => { renderControls(); syncCanvasSize(); };
  window.addEventListener('resize', onResize);
  cleanupFns.push(() => window.removeEventListener('resize', onResize));

  // ---------- رویدادهای LiveKit ----------
  room.on(LK.RoomEvent.ConnectionStateChanged, (st) => {
    const badge = $('#cr-conn-badge', el);
    if (!badge) return;
    if (st === LK.ConnectionState.Connected) { badge.className = 'cr-chip ok'; badge.textContent = 'متصل'; }
    else if (st === LK.ConnectionState.Reconnecting) { badge.className = 'cr-chip warn'; badge.textContent = 'اتصال دوباره…'; }
    else if (st === LK.ConnectionState.Disconnected) { badge.className = 'cr-chip err'; badge.textContent = 'قطع'; }
  });
  room.on(LK.RoomEvent.AudioPlaybackStatusChanged, () => {
    $('#cr-audio-unblock', el).style.display = room.canPlaybackAudio ? 'none' : 'flex';
  });
  $('#cr-audio-unblock', el).onclick = () => room.startAudio();

  const ensureBoostChain = (item) => {
    if (item.gain) return;
    try {
      if (!audioCtx) audioCtx = new AudioContext();
      const src = audioCtx.createMediaStreamSource(new MediaStream([item.track.mediaStreamTrack]));
      const comp = audioCtx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      const gain = audioCtx.createGain();
      gain.gain.value = masterVol;
      src.connect(gain).connect(comp).connect(audioCtx.destination);
      item.gain = gain;
    } catch {}
  };

  room.on(LK.RoomEvent.TrackSubscribed, (track) => {
    if (track.kind === LK.Track.Kind.Audio) {
      const audioEl = track.attach();
      audioEl.autoplay = true;
      audioEl.volume = Math.min(1, masterVol);
      const item = { audioEl, track, gain: null };
      if (masterVol > 1) {
        ensureBoostChain(item);
        if (item.gain) audioEl.muted = true;
      }
      audioElements.set(track.sid, item);
    }
    renderStage();
  });
  room.on(LK.RoomEvent.TrackUnsubscribed, (track) => {
    if (track.kind === LK.Track.Kind.Audio) {
      track.detach().forEach((n) => n.remove());
      audioElements.delete(track.sid);
    }
    renderStage();
  });
  room.on(LK.RoomEvent.ParticipantConnected, () => { renderStage(); renderSidePanel($('#cr-aside-body', el), desktopTab); });
  room.on(LK.RoomEvent.ParticipantDisconnected, (p) => {
    delete hands[p.identity];
    speakRequests.delete(p.identity);
    renderSpeakRequestsBar();
    renderStage();
    renderSidePanel($('#cr-aside-body', el), desktopTab);
  });
  room.on(LK.RoomEvent.ActiveSpeakersChanged, renderStage);
  room.on(LK.RoomEvent.TrackMuted, renderStage);
  room.on(LK.RoomEvent.TrackUnmuted, renderStage);
  room.on(LK.RoomEvent.ParticipantMetadataChanged, () => {
    updateDrawUi();
    renderStage();
    renderSidePanel($('#cr-aside-body', el), desktopTab);
  });

  room.on(LK.RoomEvent.DataReceived, async (payload) => {
    let msg;
    try { msg = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
    if (msg.kind === 'wb' && msg.ev) {
      wbEvents.push(msg.ev);
      const maxY = maxEventY() * BOARD_W;
      if (maxY > boardH - 350) ensureBoardHeight(maxY + 900);
      else redrawBoard();
    } else if (msg.kind === 'drawPerm') {
      studentsCanDraw = !!msg.allowed;
      updateDrawUi();
    } else if (msg.kind === 'stage') {
      stage = msg.stage || 'board';
      renderStage();
    } else if (msg.kind === 'hand') {
      if (msg.up) hands[msg.id] = true; else delete hands[msg.id];
      renderStage();
      if (desktopTab === 'people') renderSidePanel($('#cr-aside-body', el), 'people');
      renderControls();
    } else if (msg.kind === 'speakReq' && isTeacher) {
      if (msg.want) {
        speakRequests.set(msg.id, msg.name || 'دانش‌آموز');
        toast(`✋ ${msg.name || 'دانش‌آموز'} درخواست صحبت دارد`, 'ok');
      } else {
        speakRequests.delete(msg.id);
      }
      renderSpeakRequestsBar();
      renderStage();
      renderControls();
      if (desktopTab === 'people') renderSidePanel($('#cr-aside-body', el), 'people');
    } else if (msg.kind === 'micGrant' && !isTeacher) {
      if (msg.id === roomInfo.user.id || msg.id === 'ALL') {
        micAllowed = !!msg.allowed;
        speakRequested = false;
        if (micAllowed) {
          toast('معلم اجازه صحبت داد — میکروفون شما فعال شد', 'ok');
          try {
            micOn = true;
            await room.localParticipant.setMicrophoneEnabled(true);
          } catch { micOn = false; }
        } else {
          if (micOn) toast('میکروفون شما توسط معلم بسته شد');
          micOn = false;
          await room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
        }
        renderControls();
        renderStage();
      }
    } else if (msg.kind === 'chat' && msg.msg) {
      chatMsgs.push(msg.msg);
      if (desktopTab !== 'chat') { unreadChat++; $('#cr-chat-dot', el).style.display = 'block'; }
      else renderSidePanel($('#cr-aside-body', el), 'chat');
      renderControls();
    } else if (msg.kind === 'activities' && Array.isArray(msg.activities)) {
      activities = msg.activities;
      if (!isTeacher) {
        desktopTab = 'activity';
        el.querySelectorAll('#cr-desk-tabs .cr-tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === 'activity'));
      }
      renderSidePanel($('#cr-aside-body', el), desktopTab);
    } else if (msg.kind === 'ended') {
      cleanupFns.forEach((fn) => { try { fn(); } catch {} });
      renderEndedScreen(el, roomInfo, backHref);
    }
  });

  cleanupFns.push(() => {
    try { room.disconnect(); } catch {}
    if (audioCtx) { try { audioCtx.close(); } catch {} }
  });

  try {
    await room.connect(roomInfo.livekitUrl, roomInfo.token);
    if (micOn && micAllowed) await room.localParticipant.setMicrophoneEnabled(true).catch(() => { micOn = false; });
    if (camOn) await room.localParticipant.setCameraEnabled(true).catch(() => { camOn = false; });
  } catch (e) {
    toast(e.message || 'اتصال به سرور کلاس برقرار نشد', 'err');
  }

  updateDrawUi();
  syncCanvasSize();
  renderStage();
  renderControls();
  renderSidePanel($('#cr-aside-body', el), desktopTab);
}
