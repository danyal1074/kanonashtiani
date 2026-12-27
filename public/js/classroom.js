// کلاس آنلاین بومی داخل پنل رشد (LiveKit + تخته هوشمند + چت + شرکت‌کنندگان + فعالیت کلاسی)
import { api, post, esc, fa, toast, modal, busy, $ } from './core.js';

const SUBJECT_MAP = {
  MATH: { label: 'ریاضی', emoji: '📐' },
  SCIENCE: { label: 'علوم', emoji: '🔬' },
  IQ: { label: 'هوش و استعداد', emoji: '🧠' },
  ENGLISH: { label: 'زبان انگلیسی', emoji: '🇬🇧' },
  PERSIAN: { label: 'فارسی و نگارش', emoji: '📖' },
  COUNSELING: { label: 'مشاوره', emoji: '🧭' },
};

const COLORS = ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea'];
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
  if (role === 'teacher') return '#/online';
  if (role === 'counselor') return '#/online';
  if (role === 'admin' || role === 'manager') return '#/online';
  return '#/home';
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

  // ---------- مرحله ۱: لابی پیش‌ورود (PreJoinLobby) ----------
  await showPreJoinLobby(el, roomInfo, backHref, cleanupFns, async (joinOpts) => {
    await enterClassroom(el, roomInfo, joinOpts, backHref, cleanupFns);
  });
}

function renderEndedScreen(el, roomInfo, backHref) {
  document.body.classList.remove('in-classroom-room');
  el.innerHTML = `
    <div class="cr-lobby" style="display:grid;place-items:center">
      <div class="cr-card" style="max-width:420px;text-align:center;padding:32px">
        <div style="font-size:48px;margin-bottom:8px">🎉</div>
        <h2 style="margin:0 0 8px">کلاس به پایان رسید</h2>
        <p class="muted" style="margin-bottom:18px">${roomInfo.isTeacher ? 'جلسه با موفقیت بسته شد و حضور و غیاب ذخیره گردید.' : 'آفرین که امروز همراه کلاس بودی!'}</p>
        <a class="btn primary" href="${backHref}">بازگشت به پنل</a>
      </div>
    </div>
  `;
}

async function showPreJoinLobby(el, roomInfo, backHref, cleanupFns, onJoin) {
  const isStudent = !roomInfo.isTeacher;
  let mic = !isStudent;
  let cam = !isStudent;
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
          <a href="${backHref}" class="btn ghost" id="cr-lobby-back">→ بازگشت</a>
          <span class="cr-chip">${esc(SUBJECT_MAP[roomInfo.subject]?.emoji || '🎓')} ${esc(SUBJECT_MAP[roomInfo.subject]?.label || roomInfo.subject)}</span>
        </div>
        <div class="cr-lobby-grid">
          <div class="cr-card">
            <h2 style="margin:0 0 12px;font-size:18px">${esc(roomInfo.title)}</h2>
            <div class="cr-preview-box">
              <video id="cr-pre-video" autoplay playsinline muted></video>
              <div id="cr-pre-off" style="position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#0f172a">
                <div style="width:64px;height:64px;border-radius:999px;background:#1d4ed8;display:grid;place-items:center;font-size:24px;font-weight:900">${esc((roomInfo.user.name || 'ک')[0])}</div>
                <span style="font-size:12.5px;opacity:.85">دوربین خاموش است</span>
              </div>
            </div>
            <div class="cr-meter"><i id="cr-pre-meter"></i></div>
            <div id="cr-pre-status" class="tiny muted" style="margin-top:8px">در حال بررسی دسترسی دوربین و میکروفون…</div>
            <div class="cr-lobby-ctrls">
              <button type="button" class="btn ${mic ? 'primary' : 'ghost'}" id="cr-pre-mic">${mic ? '🎙️ میکروفون روشن' : '🔇 میکروفون خاموش'}</button>
              <button type="button" class="btn ${cam ? 'primary' : 'ghost'}" id="cr-pre-cam">${cam ? '📹 دوربین روشن' : '📷 دوربین خاموش'}</button>
            </div>
          </div>
          <div class="cr-card">
            <h3 style="margin:0 0 10px">آماده ورود به کلاس</h3>
            <p class="small muted" style="margin:0 0 12px">نام شما در کلاس: <b>${esc(roomInfo.user.name)}</b></p>
            <ul class="small" style="padding-inline-start:18px;line-height:1.9;color:#334155;margin:0 0 18px">
              <li>در جای آرام و با نور کافی بنشین.</li>
              <li>قبل از صحبت، دست بلند کن ✋</li>
              <li>اگر صدا قطع شد، دکمه میکروفون یا ولوم را بررسی کن.</li>
            </ul>
            <button type="button" class="btn primary" id="cr-pre-join" style="width:100%;padding:12px;font-size:15px">ورود به کلاس</button>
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
    micBtn.textContent = mic ? '🎙️ میکروفون روشن' : '🔇 میکروفون خاموش';
    micBtn.className = `btn ${mic ? 'primary' : 'ghost'}`;
    camBtn.textContent = cam ? '📹 دوربین روشن' : '📷 دوربین خاموش';
    camBtn.className = `btn ${cam ? 'primary' : 'ghost'}`;
    offEl.style.display = (cam && permission === 'granted') ? 'none' : 'flex';
    if (stream) {
      stream.getAudioTracks().forEach((t) => (t.enabled = mic));
      stream.getVideoTracks().forEach((t) => (t.enabled = cam));
    }
  };
  syncUi();

  if (navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: { width: 640, height: 360 }
    })
      .then((s) => {
        if (!el.isConnected) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        permission = 'granted';
        videoEl.srcObject = s;
        statusEl.textContent = 'دسترسی دوربین و میکروفون برقرار است.';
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
        statusEl.textContent = 'دسترسی دوربین/میکروفون داده نشد؛ می‌توانید بدون صدا/تصویر وارد شوید.';
        syncUi();
      });
  } else {
    permission = 'unavailable';
    statusEl.textContent = 'مرورگر دسترسی مستقیم دوربین ندارد.';
    syncUi();
  }

  micBtn.onclick = () => { mic = !mic; syncUi(); };
  camBtn.onclick = () => { cam = !cam; syncUi(); };
  joinBtn.onclick = () => busy(joinBtn, async () => {
    stopPreview();
    await onJoin({ mic: permission === 'granted' && mic, cam: permission === 'granted' && cam });
  });
}

// ---------- مرحله ۲: اتاق کلاس آنلاین (ClassroomRoom) ----------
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

  let stage = roomInfo.state?.stage || 'board';
  let studentsCanDraw = !!roomInfo.state?.studentsCanDraw;
  let desktopTab = 'activity';
  let mobilePanel = null;
  let unreadChat = 0;
  let masterVol = 1;
  let micOn = !!joinOpts.mic;
  let camOn = !!joinOpts.cam;
  let screenOn = false;
  let myHand = false;
  const hands = {};
  const chatMsgs = [...(roomInfo.chat || [])];
  let activities = [...(roomInfo.activities || [])];
  const wbEvents = [...(roomInfo.whiteboard || [])];

  const subj = SUBJECT_MAP[roomInfo.subject] || { label: roomInfo.subject || 'کلاس', emoji: '🎓' };

  el.innerHTML = `
    <div class="cr-room">
      <header class="cr-head">
        <button type="button" class="btn ghost sm" id="cr-leave-top" aria-label="خروج از کلاس">→</button>
        <div class="cr-head-title">
          <h1><span class="cr-live-dot"></span>${esc(roomInfo.title)}</h1>
          <div class="cr-head-sub">${subj.emoji} ${esc(subj.label)} ${roomInfo.topic ? `• ${esc(roomInfo.topic)}` : ''} • ${roomInfo.mode === 'PRIVATE' ? 'کلاس خصوصی' : 'کلاس گروهی'} • <span id="cr-count">${fa(1)}</span> نفر</div>
        </div>
        <span id="cr-conn-badge" class="cr-chip warn">در حال اتصال…</span>
      </header>
      <button type="button" class="cr-audio-banner" id="cr-audio-unblock" style="display:none">🔊 برای شنیدن صدای کلاس اینجا را بزن</button>
      <div class="cr-body">
        <section class="cr-stage-col">
          <div class="cr-strip" id="cr-strip"></div>
          <div class="cr-video-grid" id="cr-video-grid" style="display:none"></div>
          <div class="cr-screen-stage" id="cr-screen-stage" style="display:none"></div>
          <div class="cr-board-wrap" id="cr-board-wrap">
            <div class="cr-board-tools" id="cr-board-tools">
              <button type="button" class="cr-tool-btn active" data-tool="pen">✏️ قلم</button>
              <button type="button" class="cr-tool-btn" data-tool="hl">🖍️ ماژیک</button>
              <button type="button" class="cr-tool-btn" data-tool="line">📏 خط</button>
              <button type="button" class="cr-tool-btn" data-tool="rect">▭ مستطیل</button>
              <button type="button" class="cr-tool-btn" data-tool="circle">◯ دایره</button>
              <button type="button" class="cr-tool-btn" data-tool="text">🔤 متن</button>
              <button type="button" class="cr-tool-btn" data-tool="eraser">🧽 پاک‌کن</button>
              <span style="display:inline-flex;gap:4px;margin-inline:4px" id="cr-colors">
                ${COLORS.map((c, i) => `<button type="button" class="cr-color-dot ${i === 0 ? 'active' : ''}" data-color="${c}" style="background:${c}" aria-label="رنگ"></button>`).join('')}
              </span>
              <input type="range" id="cr-size" min="2" max="16" value="3" style="width:66px" title="ضخامت">
              ${roomInfo.isTeacher ? `<button type="button" class="cr-tool-btn" id="cr-wb-img">🖼️ تصویر</button><input type="file" id="cr-wb-file" accept="image/*" style="display:none">` : ''}
              <button type="button" class="cr-tool-btn" id="cr-wb-undo">↩️ بازگشت</button>
              ${roomInfo.isTeacher ? `<button type="button" class="cr-tool-btn" id="cr-wb-clear">🗑️ پاک کردن</button>` : ''}
            </div>
            <div class="cr-canvas-box"><canvas id="cr-canvas"></canvas></div>
            <div class="cr-board-foot">
              <span class="cr-chip" id="cr-wb-status">تخته همگام است</span>
              ${roomInfo.isTeacher ? `<button type="button" class="cr-tool-btn" id="cr-toggle-draw"></button>` : `<span id="cr-student-draw-note" class="tiny muted"></span>`}
            </div>
          </div>
          <div id="cr-desktop-ctrl"></div>
        </section>
        <aside class="cr-aside">
          <div class="cr-tabs" id="cr-desk-tabs">
            <button type="button" class="cr-tab active" data-tab="activity">فعالیت کلاسی</button>
            <button type="button" class="cr-tab" data-tab="chat">چت کلاس <span class="cr-tab-dot" id="cr-chat-dot" style="display:none"></span></button>
            <button type="button" class="cr-tab" data-tab="people">شرکت‌کنندگان <span id="cr-hands-pill"></span></button>
          </div>
          <div class="cr-panel-body" id="cr-aside-body"></div>
        </aside>
      </div>
      <div id="cr-mobile-ctrl"></div>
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

  // ---------- تخته هوشمند ----------
  const canvas = $('#cr-canvas', el);
  const ctx2d = canvas.getContext('2d');
  let tool = 'pen';
  let color = COLORS[0];
  let strokeWidth = 3;
  let drawing = false;
  let curPts = [];
  let startPt = null;
  const loadedImages = new Map();

  const canDrawNow = () => {
    if (roomInfo.isTeacher) return true;
    if (studentsCanDraw) return true;
    try {
      const meta = JSON.parse(room.localParticipant?.metadata || '{}');
      return !!meta.boardAllowed;
    } catch { return false; }
  };

  const updateDrawUi = () => {
    const allowed = canDrawNow();
    $('#cr-board-tools', el).style.display = allowed ? 'flex' : 'none';
    if (roomInfo.isTeacher) {
      const b = $('#cr-toggle-draw', el);
      b.textContent = studentsCanDraw ? '✏️ دانش‌آموزان می‌توانند بنویسند' : '🔒 نوشتن دانش‌آموزان بسته است';
    } else {
      $('#cr-student-draw-note', el).textContent = allowed ? '✏️ اجازه نوشتن روی تخته برای شما باز است' : 'فقط معلم روی تخته می‌نویسد';
    }
  };

  const resizeCanvas = () => {
    const box = canvas.parentElement;
    if (!box) return;
    const r = box.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    canvas.width = Math.round(r.width * (window.devicePixelRatio || 1));
    canvas.height = Math.round(r.height * (window.devicePixelRatio || 1));
    redrawBoard();
  };

  const drawEvent = (ev) => {
    const w = canvas.width, h = canvas.height;
    if (!w || !h) return;
    if (ev.type === 'IMAGE' && ev.url) {
      let im = loadedImages.get(ev.url);
      if (!im) {
        im = new Image();
        im.onload = () => redrawBoard();
        im.src = ev.url;
        loadedImages.set(ev.url, im);
      }
      if (im.complete && im.naturalWidth) {
        const scale = Math.min((w * 0.8) / im.naturalWidth, (h * 0.8) / im.naturalHeight, 1);
        const dw = im.naturalWidth * scale, dh = im.naturalHeight * scale;
        ctx2d.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
      }
      return;
    }
    ctx2d.save();
    ctx2d.lineCap = 'round';
    ctx2d.lineJoin = 'round';
    ctx2d.strokeStyle = ev.tool === 'eraser' ? '#ffffff' : (ev.color || '#0f172a');
    ctx2d.fillStyle = ev.color || '#0f172a';
    ctx2d.globalAlpha = ev.tool === 'hl' ? 0.35 : 1;
    ctx2d.lineWidth = (ev.width || 3) * (ev.tool === 'hl' ? 3 : ev.tool === 'eraser' ? 4 : 1) * (window.devicePixelRatio || 1);

    if (ev.type === 'STROKE' && Array.isArray(ev.pts) && ev.pts.length) {
      ctx2d.beginPath();
      ctx2d.moveTo(ev.pts[0][0] * w, ev.pts[0][1] * h);
      for (let i = 1; i < ev.pts.length; i++) ctx2d.lineTo(ev.pts[i][0] * w, ev.pts[i][1] * h);
      ctx2d.stroke();
    } else if (ev.type === 'SHAPE' && ev.a && ev.b) {
      const x1 = ev.a[0] * w, y1 = ev.a[1] * h, x2 = ev.b[0] * w, y2 = ev.b[1] * h;
      ctx2d.beginPath();
      if (ev.shape === 'line') { ctx2d.moveTo(x1, y1); ctx2d.lineTo(x2, y2); }
      else if (ev.shape === 'rect') { ctx2d.rect(x1, y1, x2 - x1, y2 - y1); }
      else if (ev.shape === 'circle') {
        const rad = Math.hypot(x2 - x1, y2 - y1);
        ctx2d.arc(x1, y1, rad, 0, Math.PI * 2);
      }
      ctx2d.stroke();
    } else if (ev.type === 'TEXT' && ev.text && ev.at) {
      ctx2d.font = `700 ${16 * (window.devicePixelRatio || 1)}px Vazirmatn, sans-serif`;
      ctx2d.fillText(ev.text, ev.at[0] * w, ev.at[1] * h);
    }
    ctx2d.restore();
  };

  const redrawBoard = () => {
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
      drawEvent(ev);
    }
  };

  const emitBoardEvent = async (ev) => {
    wbEvents.push(ev);
    redrawBoard();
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
    return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (!canDrawNow()) return;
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
    if (['pen', 'hl', 'eraser'].includes(tool)) {
      curPts.push(p);
      redrawBoard();
      drawEvent({ type: 'STROKE', tool, color, width: strokeWidth, pts: curPts });
    } else {
      redrawBoard();
      drawEvent({ type: 'SHAPE', shape: tool, color, width: strokeWidth, a: startPt, b: p });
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
    }
    const cb = e.target.closest('[data-color]');
    if (cb) {
      color = cb.dataset.color;
      el.querySelectorAll('[data-color]').forEach((x) => x.classList.toggle('active', x === cb));
    }
  });
  $('#cr-size', el).addEventListener('input', (e) => { strokeWidth = Number(e.target.value); });
  $('#cr-wb-undo', el).addEventListener('click', () => {
    const last = [...wbEvents].reverse().find((x) => x.type !== 'CLEAR' && x.type !== 'UNDO');
    if (last?.id) void emitBoardEvent({ id: `${Date.now()}`, type: 'UNDO', targetId: last.id });
  });
  if (roomInfo.isTeacher) {
    $('#cr-wb-clear', el).addEventListener('click', () => void emitBoardEvent({ id: `${Date.now()}`, type: 'CLEAR' }));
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
          const r = await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/whiteboard/image`, { file: { name: f.name, data: reader.result } });
          if (r?.url) await emitBoardEvent({ id: `${Date.now()}`, type: 'IMAGE', url: r.url });
        } catch (err) { toast(err.message, 'err'); }
      };
      reader.readAsDataURL(f);
    });
  }

  const ro = new ResizeObserver(resizeCanvas);
  ro.observe(canvas.parentElement);
  cleanupFns.push(() => ro.disconnect());

  // ---------- رندر ویدیو، استیج و پنل‌ها ----------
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
        camTrack: camPub?.track && !camPub.isMuted ? camPub.track : null,
        micOn: !!(micPub && !micPub.isMuted),
        screenTrack: scrPub?.track && !scrPub.isMuted ? scrPub.track : null,
        speaking: !!p.isSpeaking,
        hand: !!hands[p.identity] || (p === room.localParticipant && myHand),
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
    meta.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.hand ? '✋ ' : ''}${esc(item.name)}</span><span>${item.micOn ? '🎙️' : '🔇'}</span>`;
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
      resizeCanvas();
    }
  };

  const renderSidePanel = (targetBox, tab) => {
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
        ${roomInfo.isTeacher ? `<button type="button" class="btn ghost sm" id="cr-mute-all">🔇 بستن میکروفون همه دانش‌آموزان</button>` : ''}
        ${people.map((p) => `
          <div class="cr-person-row">
            <div>
              <b style="font-size:13px">${p.hand ? '✋ ' : ''}${esc(p.name)}</b>
              <div class="tiny muted">${p.role === 'TEACHER' ? 'معلم / میزبان' : 'دانش‌آموز'} ${p.micOn ? '• 🎙️' : '• 🔇'}</div>
            </div>
            ${roomInfo.isTeacher && !p.isLocal ? `
              <div style="display:flex;gap:4px">
                <button type="button" class="btn sm ghost" data-mic-p="${esc(p.id)}" data-allow="${p.micOn ? '0' : '1'}" title="اجازه/قطع میکروفون">${p.micOn ? '🔇' : '🎙️'}</button>
                <button type="button" class="btn sm ghost" data-brd-p="${esc(p.id)}" data-allow="${p.boardAllowed ? '0' : '1'}" title="اجازه تخته">${p.boardAllowed ? '✏️✓' : '✏️'}</button>
              </div>
            ` : ''}
          </div>
        `).join('')}
      `;
      if (roomInfo.isTeacher) {
        $('#cr-mute-all', targetBox)?.addEventListener('click', async () => {
          await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'allStudentsMic', allowed: false });
          toast('میکروفون همه دانش‌آموزان بسته شد', 'ok');
        });
        targetBox.querySelectorAll('[data-mic-p]').forEach((b) => {
          b.onclick = async () => {
            await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'studentMic', identity: b.dataset.micP, allowed: b.dataset.allow === '1' });
            toast('تنظیم میکروفون انجام شد', 'ok');
          };
        });
        targetBox.querySelectorAll('[data-brd-p]').forEach((b) => {
          b.onclick = async () => {
            await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/controls`, { action: 'studentBoard', identity: b.dataset.brdP, allowed: b.dataset.allow === '1' });
            toast('دسترسی تخته به‌روزرسانی شد', 'ok');
          };
        });
      }
      return;
    }

    // فعالیت کلاسی
    targetBox.innerHTML = `
      ${roomInfo.isTeacher ? `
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
            return `<button type="button" class="cr-opt-btn ${a.myAnswer === opt ? 'picked' : ''}" data-act-id="${a.id}" data-ans="${esc(opt)}" ${a.status !== 'open' || roomInfo.isTeacher ? 'disabled' : ''}>${esc(opt)} <span class="tiny muted" style="float:left">${fa(cnt)} رای</span></button>`;
          }).join('')}
          ${roomInfo.isTeacher && a.status === 'open' ? `<button type="button" class="btn ghost sm" data-act-close="${a.id}" style="margin-top:8px;width:100%">بستن فعالیت</button>` : ''}
        </div>
      `).join('') || '<p class="muted small center">هنوز فعالیتی در این جلسه شروع نشده است.</p>'}
    `;

    if (roomInfo.isTeacher) {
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

  const renderControls = () => {
    const handsCount = Object.keys(hands).length + (myHand ? 1 : 0);
    const barHtml = `
      <div class="cr-ctrl-bar">
        <button type="button" class="cr-ctrl-btn ${micOn ? '' : 'off'}" id="cr-btn-mic">${micOn ? '🎙️' : '🔇'}<span>${micOn ? 'میکروفون' : 'قطع صدا'}</span></button>
        <button type="button" class="cr-ctrl-btn ${camOn ? '' : 'off'}" id="cr-btn-cam">${camOn ? '📹' : '📷'}<span>${camOn ? 'دوربین' : 'دوربین بسته'}</span></button>
        <button type="button" class="cr-ctrl-btn ${screenOn ? 'active' : ''}" id="cr-btn-scr">🖥️<span>اشتراک صفحه</span></button>
        ${roomInfo.isTeacher
          ? `<button type="button" class="cr-ctrl-btn" id="cr-btn-layout">🎛️<span>نمایش</span></button>`
          : `<button type="button" class="cr-ctrl-btn ${myHand ? 'active' : ''}" id="cr-btn-hand">✋<span>${myHand ? 'پایین آوردن' : 'بلند کردن دست'}</span></button>`}
        <button type="button" class="cr-ctrl-btn" id="cr-btn-vol">🔊<span>ولوم ${fa(Math.round(masterVol * 100))}٪</span></button>
        <button type="button" class="cr-ctrl-btn" id="cr-btn-more">💬<span>پنل‌ها</span>${(unreadChat || handsCount) ? `<span class="cr-ctrl-badge">${fa(unreadChat || handsCount)}</span>` : ''}</button>
        <button type="button" class="cr-ctrl-btn danger" id="cr-btn-leave">📞<span>خروج</span></button>
      </div>
    `;
    const isDesktop = window.innerWidth >= 1024;
    $('#cr-desktop-ctrl', el).innerHTML = isDesktop ? barHtml : '';
    $('#cr-mobile-ctrl', el).innerHTML = isDesktop ? '' : barHtml;

    const rootCtrl = isDesktop ? $('#cr-desktop-ctrl', el) : $('#cr-mobile-ctrl', el);
    $('#cr-btn-mic', rootCtrl).onclick = async () => {
      try {
        micOn = !micOn;
        await room.localParticipant.setMicrophoneEnabled(micOn);
        renderControls(); renderStage();
      } catch (e) { micOn = !micOn; toast(e.message || 'خطا در میکروفون', 'err'); }
    };
    $('#cr-btn-cam', rootCtrl).onclick = async () => {
      try {
        camOn = !camOn;
        await room.localParticipant.setCameraEnabled(camOn);
        renderControls(); renderStage();
      } catch (e) { camOn = !camOn; toast(e.message || 'خطا در دوربین', 'err'); }
    };
    $('#cr-btn-scr', rootCtrl).onclick = async () => {
      try {
        screenOn = !screenOn;
        await room.localParticipant.setScreenShareEnabled(screenOn);
        if (screenOn && roomInfo.isTeacher) {
          stage = 'screen';
          await publishSignal({ kind: 'stage', stage });
        }
        renderControls(); renderStage();
      } catch (e) { screenOn = !screenOn; toast(e.message || 'اشتراک صفحه لغو شد', 'err'); }
    };
    $('#cr-btn-hand', rootCtrl)?.addEventListener('click', async () => {
      myHand = !myHand;
      await publishSignal({ kind: 'hand', id: roomInfo.user.id, up: myHand });
      renderControls(); renderStage();
    });
    $('#cr-btn-layout', rootCtrl)?.addEventListener('click', () => {
      modal({
        title: 'مدیریت صفحه نمایش',
        body: `<div class="stack">
          <button type="button" class="btn ${stage === 'board' ? 'primary' : 'ghost'}" data-st="board">🧑‍🏫 تخته هوشمند</button>
          <button type="button" class="btn ${stage === 'video' ? 'primary' : 'ghost'}" data-st="video">🎥 تصویر افراد</button>
          <button type="button" class="btn ${stage === 'screen' ? 'primary' : 'ghost'}" data-st="screen">🖥️ اشتراک صفحه</button>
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
    });
    $('#cr-btn-vol', rootCtrl).onclick = () => {
      modal({
        title: 'ولوم صدای کلاس',
        body: `<div class="stack">
          <input type="range" id="cr-vol-rng" min="0" max="4" step="0.1" value="${masterVol}" dir="ltr">
          <div class="row" style="gap:6px">${[1, 2, 3, 4].map((v) => `<button type="button" class="btn sm ghost" data-v="${v}">${fa(v * 100)}٪</button>`).join('')}</div>
          <p class="tiny muted">اگر صدا کم است ولوم را بالا ببرید؛ در صورت اکو از هدفون استفاده کنید.</p>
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
    $('#cr-btn-more', rootCtrl).onclick = () => {
      if (isDesktop) return;
      modal({
        title: 'پنل‌های کلاس',
        body: `<div class="cr-tabs" id="cr-mob-tabs">
          <button type="button" class="cr-tab ${mobilePanel === 'activity' || !mobilePanel ? 'active' : ''}" data-mt="activity">فعالیت کلاسی</button>
          <button type="button" class="cr-tab ${mobilePanel === 'chat' ? 'active' : ''}" data-mt="chat">چت کلاس</button>
          <button type="button" class="cr-tab ${mobilePanel === 'people' ? 'active' : ''}" data-mt="people">شرکت‌کنندگان</button>
        </div><div id="cr-mob-body" style="min-height:280px;display:flex;flex-direction:column;gap:8px;padding-top:10px"></div>`,
        onOpen: (m) => {
          let cur = mobilePanel || 'activity';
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
    };
    const openLeave = () => {
      modal({
        title: 'خروج از کلاس',
        body: `<p class="small">آیا می‌خواهید از کلاس خارج شوید؟</p>`,
        actions: [
          { label: 'انصراف', cls: 'ghost', value: false },
          {
            label: 'خروج از کلاس',
            onClick: async () => {
              await post(`/api/classroom/rooms/${encodeURIComponent(roomInfo.roomKey)}/leave`).catch(() => {});
              cleanupFns.forEach((fn) => { try { fn(); } catch {} });
              location.hash = backHref;
              return true;
            },
          },
          ...(roomInfo.isTeacher ? [{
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
    $('#cr-btn-leave', rootCtrl).onclick = openLeave;
    $('#cr-leave-top', el).onclick = openLeave;
  };

  $('#cr-desk-tabs', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    desktopTab = b.dataset.tab;
    if (desktopTab === 'chat') { unreadChat = 0; $('#cr-chat-dot', el).style.display = 'none'; }
    el.querySelectorAll('#cr-desk-tabs .cr-tab').forEach((x) => x.classList.toggle('active', x === b));
    renderSidePanel($('#cr-aside-body', el), desktopTab);
  });

  // ---------- رویدادهای LiveKit ----------
  room.on(LK.RoomEvent.ConnectionStateChanged, (st) => {
    const badge = $('#cr-conn-badge', el);
    if (!badge) return;
    if (st === LK.ConnectionState.Connected) { badge.className = 'cr-chip ok'; badge.textContent = 'متصل'; }
    else if (st === LK.ConnectionState.Reconnecting) { badge.className = 'cr-chip warn'; badge.textContent = 'در حال اتصال دوباره…'; }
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
  room.on(LK.RoomEvent.ParticipantDisconnected, (p) => { delete hands[p.identity]; renderStage(); renderSidePanel($('#cr-aside-body', el), desktopTab); });
  room.on(LK.RoomEvent.ActiveSpeakersChanged, renderStage);
  room.on(LK.RoomEvent.TrackMuted, renderStage);
  room.on(LK.RoomEvent.TrackUnmuted, renderStage);
  room.on(LK.RoomEvent.ParticipantMetadataChanged, () => { updateDrawUi(); renderStage(); renderSidePanel($('#cr-aside-body', el), desktopTab); });

  room.on(LK.RoomEvent.DataReceived, (payload) => {
    let msg;
    try { msg = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
    if (msg.kind === 'wb' && msg.ev) {
      wbEvents.push(msg.ev);
      redrawBoard();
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
    } else if (msg.kind === 'chat' && msg.msg) {
      chatMsgs.push(msg.msg);
      if (desktopTab !== 'chat') { unreadChat++; $('#cr-chat-dot', el).style.display = 'block'; }
      else renderSidePanel($('#cr-aside-body', el), 'chat');
      renderControls();
    } else if (msg.kind === 'activities' && Array.isArray(msg.activities)) {
      activities = msg.activities;
      if (!roomInfo.isTeacher) {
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
    if (micOn) await room.localParticipant.setMicrophoneEnabled(true).catch(() => { micOn = false; });
    if (camOn) await room.localParticipant.setCameraEnabled(true).catch(() => { camOn = false; });
  } catch (e) {
    toast(e.message || 'اتصال به سرور کلاس برقرار نشد', 'err');
  }

  updateDrawUi();
  resizeCanvas();
  renderStage();
  renderControls();
  renderSidePanel($('#cr-aside-body', el), desktopTab);
}
