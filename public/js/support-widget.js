import { api, toast } from './core.js';

const CAT_LABELS = {
  bug: 'خطای فنی / باگ',
  ui: 'مشکل ظاهری',
  access: 'ورود و دسترسی',
  question: 'سؤال و راهنمایی',
  other: 'سایر موارد'
};

const ROUTE_NAMES = {
  '#/home': 'خانه / داشبورد',
  '#/assignments': 'تکالیف',
  '#/exams': 'آزمون‌ها',
  '#/messages': 'پیام‌رسان کانون',
  '#/online': 'کلاس آنلاین',
  '#/lessons': 'درس‌ها',
  '#/progress': 'مسیر پیشرفت',
  '#/study': 'مطالعه و پومودورو',
  '#/challenges': 'چالش‌ها',
  '#/games': 'بازی آموزشی',
  '#/profile': 'پروفایل من',
  '#/students': 'دانش‌آموزان',
  '#/staff': 'معلمان و کلاس‌ها',
  '#/more': 'موارد بیشتر',
  '#/exam-center': 'مرکز آزمون',
  '#/barpa': 'کارنامه برپا'
};

const STATUS_MAP = {
  open: { label: 'در انتظار پاسخ', bg: '#fef3c7', color: '#92400e', bd: '#fde68a' },
  in_progress: { label: 'در حال گفتگو', bg: '#dbeafe', color: '#1e40af', bd: '#bfdbfe' },
  resolved: { label: 'حل‌شده', bg: '#dcfce7', color: '#166534', bd: '#bbf7d0' }
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function persianPageName() {
  const base = String(location.hash || '').split('?')[0];
  const mapped = ROUTE_NAMES[base];
  const title = (document.title || '').split('|')[0].trim();
  return mapped || title || 'صفحه فعلی';
}

function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!file.type.startsWith('image/')) return reject(new Error('لطفاً فقط فایل تصویر (اسکرین‌شات) انتخاب کنید'));
    if (file.size > 7 * 1024 * 1024) return reject(new Error('حجم تصویر حداکثر ۷ مگابایت باشد'));
    const reader = new FileReader();
    reader.onload = () => resolve({ data: reader.result, name: file.name || 'screenshot.png' });
    reader.onerror = () => reject(new Error('خطا در خواندن تصویر'));
    reader.readAsDataURL(file);
  });
}

let html2canvasPromise = null;
function loadHtml2Canvas() {
  if (typeof window.html2canvas === 'function') return Promise.resolve(window.html2canvas);
  if (html2canvasPromise) return html2canvasPromise;
  html2canvasPromise = new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = '/vendor/html2canvas.min.js';
    sc.async = true;
    const timer = setTimeout(() => {
      html2canvasPromise = null;
      reject(new Error('بارگذاری ابزار اسکرین‌شات بیش از حد طول کشید'));
    }, 12000);
    sc.onload = () => {
      clearTimeout(timer);
      if (typeof window.html2canvas === 'function') resolve(window.html2canvas);
      else {
        html2canvasPromise = null;
        reject(new Error('ابزار اسکرین‌شات در دسترس نیست'));
      }
    };
    sc.onerror = () => {
      clearTimeout(timer);
      html2canvasPromise = null;
      reject(new Error('خطا در بارگذاری ابزار اسکرین‌شات'));
    };
    document.head.appendChild(sc);
  });
  return html2canvasPromise;
}

async function captureViewportViaDisplayMedia() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('مرورگر امکان اسکرین‌شات خودکار را ندارد');
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'browser' },
    preferCurrentTab: true,
    selfBrowserSurface: 'include'
  });
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const w = video.videoWidth || window.innerWidth;
    const h = video.videoHeight || window.innerHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

async function captureAutoScreenshot(panel, fab) {
  const prevPanelDisplay = panel.style.display;
  const prevFabDisplay = fab.style.display;
  panel.style.display = 'none';
  fab.style.display = 'none';
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  try {
    let dataUrl = null;
    try {
      const h2c = await loadHtml2Canvas();
      const canvas = await h2c(document.body, {
        useCORS: true,
        allowTaint: false,
        logging: false,
        scale: Math.min(window.devicePixelRatio || 1, 1.5),
        x: window.scrollX,
        y: window.scrollY,
        width: window.innerWidth,
        height: window.innerHeight,
        windowWidth: document.documentElement.clientWidth,
        windowHeight: document.documentElement.clientHeight,
        ignoreElements: (el) => el?.id === 'roshd-support-panel' || el?.id === 'roshd-support-fab'
      });
      dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    } catch {
      dataUrl = await captureViewportViaDisplayMedia();
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    return { data: dataUrl, name: `roshd-screenshot-${stamp}.jpg` };
  } finally {
    panel.style.display = prevPanelDisplay;
    fab.style.display = prevFabDisplay;
  }
}

function injectStyles() {
  if (document.getElementById('roshd-support-styles')) return;
  const st = document.createElement('style');
  st.id = 'roshd-support-styles';
  st.textContent = `
    #roshd-support-fab {
      position: fixed;
      right: 14px;
      left: auto;
      bottom: calc(96px + env(safe-area-inset-bottom, 0px));
      width: 46px;
      height: 46px;
      border-radius: 9999px;
      border: 2px solid rgba(255, 255, 255, 0.92);
      background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 55%, #0ea5e9 100%);
      color: #fff;
      box-shadow: 0 8px 20px rgba(37, 99, 235, 0.34), 0 2px 8px rgba(0, 0, 0, 0.12);
      cursor: pointer;
      z-index: 75;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0.9;
      transition: transform 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease;
    }
    #roshd-support-fab svg {
      width: 22px;
      height: 22px;
    }
    #roshd-support-fab::after {
      content: '';
      position: absolute;
      top: 2px;
      right: 2px;
      width: 9px;
      height: 9px;
      border-radius: 9999px;
      background: #22c55e;
      border: 1.5px solid #fff;
    }
    #roshd-support-fab:hover,
    #roshd-support-fab:focus-visible {
      opacity: 1;
      transform: translateY(-2px) scale(1.05);
      box-shadow: 0 12px 26px rgba(37, 99, 235, 0.44);
    }
    @media (min-width: 768px) {
      #roshd-support-fab {
        right: 20px;
        left: auto;
        bottom: 20px;
        width: 50px;
        height: 50px;
      }
      #roshd-support-fab svg {
        width: 24px;
        height: 24px;
      }
    }
    @media (max-width: 1199px) {
      body.teacher-ui #roshd-support-fab,
      body.manager-ui #roshd-support-fab {
        bottom: calc(86px + env(safe-area-inset-bottom, 0px));
      }
    }
    #roshd-support-panel {
      position: fixed;
      right: 10px;
      left: 10px;
      bottom: 10px;
      width: auto;
      max-width: 410px;
      height: min(600px, calc(100dvh - 20px));
      margin-right: 0;
      margin-left: auto;
      background: #ffffff;
      color: #0f172a;
      border-radius: 22px;
      box-shadow: 0 24px 64px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(15, 23, 42, 0.06);
      z-index: 9996;
      display: none;
      flex-direction: column;
      overflow: hidden;
      direction: rtl;
      font-family: inherit;
    }
    #roshd-support-panel.open {
      display: flex;
      animation: rs-pop 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes rs-pop {
      from { opacity: 0; transform: translateY(14px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @media (min-width: 768px) {
      #roshd-support-panel {
        right: 20px;
        left: auto;
        bottom: 82px;
      }
    }
    .rs-header {
      background: linear-gradient(135deg, #1d4ed8 0%, #2563eb 55%, #0284c7 100%);
      color: #fff;
      padding: 14px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-shrink: 0;
    }
    .rs-head-left {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .rs-avatar {
      width: 38px;
      height: 38px;
      border-radius: 12px;
      background: rgba(255, 255, 255, 0.18);
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      flex-shrink: 0;
    }
    .rs-avatar-dot {
      position: absolute;
      bottom: -2px;
      left: -2px;
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: #4ade80;
      border: 2px solid #1d4ed8;
    }
    .rs-icon-btn {
      border: none;
      background: rgba(255, 255, 255, 0.16);
      color: #fff;
      width: 32px;
      height: 32px;
      border-radius: 10px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      transition: background 0.15s;
    }
    .rs-icon-btn:hover { background: rgba(255, 255, 255, 0.28); }
    .rs-tabs {
      display: flex;
      gap: 6px;
      padding: 10px 14px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
      flex-shrink: 0;
    }
    .rs-tab {
      flex: 1;
      padding: 8px 10px;
      border-radius: 11px;
      border: 1px solid transparent;
      background: transparent;
      color: #64748b;
      font-weight: 700;
      font-size: 12.5px;
      cursor: pointer;
      transition: all 0.15s;
    }
    .rs-tab.active {
      background: #fff;
      color: #1d4ed8;
      border-color: #dbeafe;
      box-shadow: 0 2px 6px rgba(37, 99, 235, 0.1);
    }
    .rs-body {
      flex: 1;
      overflow-y: auto;
      padding: 14px;
      background: #f8fafc;
    }
    .rs-tip {
      background: linear-gradient(135deg, #eff6ff 0%, #f0f9ff 100%);
      border: 1px solid #bfdbfe;
      border-radius: 14px;
      padding: 10px 12px;
      font-size: 12px;
      line-height: 1.65;
      color: #1e3a8a;
      margin-bottom: 12px;
    }
    .rs-field { margin-bottom: 10px; }
    .rs-field label {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 4px;
    }
    .rs-field input, .rs-field textarea {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 9px 12px;
      font-size: 13px;
      font-family: inherit;
      background: #fff;
      color: #0f172a;
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    .rs-field input:focus, .rs-field textarea:focus {
      border-color: #2563eb;
      box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
    }
    .rs-field textarea { min-height: 82px; resize: vertical; }
    .rs-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .rs-chip {
      padding: 5px 10px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #fff;
      color: #475569;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .rs-chip.active {
      background: #2563eb;
      color: #fff;
      border-color: #2563eb;
    }
    .rs-shot-btn {
      width: 100%;
      padding: 10px 12px;
      margin-bottom: 8px;
      border: 1.5px solid #2563eb;
      border-radius: 12px;
      background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
      color: #1d4ed8;
      font-weight: 800;
      font-size: 12.5px;
      font-family: inherit;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      transition: background 0.15s, transform 0.15s;
    }
    .rs-shot-btn:hover { background: #dbeafe; transform: translateY(-1px); }
    .rs-shot-btn:disabled { opacity: 0.65; cursor: wait; transform: none; }
    .rs-upload-box {
      border: 1.5px dashed #93c5fd;
      background: #fff;
      border-radius: 13px;
      padding: 10px 12px;
      text-align: center;
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s;
    }
    .rs-upload-box:hover {
      background: #eff6ff;
      border-color: #2563eb;
    }
    .rs-preview-wrap {
      position: relative;
      display: inline-block;
      margin-top: 8px;
    }
    .rs-preview-wrap img {
      max-height: 110px;
      max-width: 100%;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      display: block;
    }
    .rs-preview-del {
      position: absolute;
      top: -6px;
      left: -6px;
      width: 22px;
      height: 22px;
      border-radius: 999px;
      border: none;
      background: #ef4444;
      color: #fff;
      font-size: 12px;
      cursor: pointer;
    }
    .rs-btn-primary {
      width: 100%;
      padding: 11px 16px;
      border: none;
      border-radius: 13px;
      background: linear-gradient(135deg, #2563eb, #1d4ed8);
      color: #fff;
      font-weight: 800;
      font-size: 13.5px;
      cursor: pointer;
      box-shadow: 0 6px 16px rgba(37, 99, 235, 0.25);
    }
    .rs-btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
    .rs-ticket-item {
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 12px;
      margin-bottom: 9px;
      cursor: pointer;
      transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
    }
    .rs-ticket-item:hover {
      border-color: #93c5fd;
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.08);
      transform: translateY(-1px);
    }
    .rs-chat-wrap {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .rs-chat-msgs {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 9px;
      background: #f1f5f9;
    }
    .rs-bubble {
      max-width: 84%;
      padding: 9px 12px;
      border-radius: 15px;
      font-size: 12.8px;
      line-height: 1.6;
      word-break: break-word;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
    }
    .rs-bubble.me {
      align-self: flex-start;
      background: #2563eb;
      color: #fff;
      border-bottom-right-radius: 4px;
    }
    .rs-bubble.staff {
      align-self: flex-end;
      background: #fff;
      color: #0f172a;
      border: 1px solid #e2e8f0;
      border-bottom-left-radius: 4px;
    }
    .rs-bubble img {
      max-width: 100%;
      max-height: 180px;
      border-radius: 10px;
      margin-top: 6px;
      display: block;
      cursor: zoom-in;
      border: 1px solid rgba(255,255,255,0.25);
    }
    .rs-composer {
      padding: 10px 12px;
      background: #fff;
      border-top: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex-shrink: 0;
    }
    .rs-composer-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .rs-composer input[type="text"] {
      flex: 1;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 9px 12px;
      font-size: 13px;
      font-family: inherit;
      outline: none;
    }
    .rs-composer input[type="text"]:focus { border-color: #2563eb; }
    .rs-attach-btn {
      width: 38px;
      height: 38px;
      border-radius: 11px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .rs-attach-btn:hover { background: #eff6ff; border-color: #93c5fd; color: #1d4ed8; }
    .rs-send-btn {
      height: 38px;
      padding: 0 14px;
      border-radius: 11px;
      border: none;
      background: #2563eb;
      color: #fff;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .rs-send-btn:disabled { opacity: 0.6; }
  `;
  document.head.appendChild(st);
}

export function initSupportWidget() {
  injectStyles();
  if (document.getElementById('roshd-support-fab')) return;

  const fab = document.createElement('button');
  fab.id = 'roshd-support-fab';
  fab.type = 'button';
  fab.title = 'پشتیبانی آنلاین و ارسال اسکرین‌شات';
  fab.setAttribute('aria-label', 'پشتیبانی آنلاین');
  fab.innerHTML = `
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 18v-6a9 9 0 0 1 18 0v6"/>
      <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>
    </svg>
  `;

  const panel = document.createElement('div');
  panel.id = 'roshd-support-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'پشتیبانی آنلاین');
  panel.innerHTML = `
    <div class="rs-header">
      <div class="rs-head-left">
        <button type="button" class="rs-icon-btn" id="rs-back-btn" style="display:none;" title="بازگشت">→</button>
        <div class="rs-avatar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
          <span class="rs-avatar-dot"></span>
        </div>
        <div>
          <div id="rs-head-title" style="font-size:14.5px;font-weight:800;">پشتیبانی آنلاین رشد نخبه</div>
          <div id="rs-head-sub" style="font-size:11.5px;opacity:0.9;">چت مستقیم و ارسال اسکرین‌شات از مشکل</div>
        </div>
      </div>
      <button type="button" class="rs-icon-btn" id="rs-close-btn" title="بستن">✕</button>
    </div>
    <div class="rs-tabs" id="rs-tabs-bar">
      <button type="button" class="rs-tab active" data-tab="new">گفتگوی جدید</button>
      <button type="button" class="rs-tab" data-tab="list">گفتگوهای من</button>
    </div>
    <div class="rs-body" id="rs-pane-new">
      <div class="rs-tip">
        📸 <strong>نکته مهم:</strong> لطفاً تا جای ممکن از صفحه‌ای که مشکل دارد <strong>اسکرین‌شات (عکس)</strong> بگیرید و همین‌جا پیوست کنید (یا با Ctrl+V بچسبانید) تا تیم پشتیبانی خیلی سریع‌تر مشکل شما را برطرف کند.
      </div>
      <div style="font-size:11.5px;color:#475569;margin-bottom:10px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:7px 10px;">
        📍 صفحه فعلی (ثبت خودکار): <strong id="rs-page-badge"></strong>
      </div>
      <div class="rs-field">
        <label>موضوع مشکل</label>
        <div class="rs-chips" id="rs-cat-chips">
          <button type="button" class="rs-chip active" data-cat="bug">خطای فنی / باگ</button>
          <button type="button" class="rs-chip" data-cat="ui">مشکل ظاهری</button>
          <button type="button" class="rs-chip" data-cat="access">ورود و دسترسی</button>
          <button type="button" class="rs-chip" data-cat="question">سؤال</button>
          <button type="button" class="rs-chip" data-cat="other">سایر</button>
        </div>
      </div>
      <div class="rs-field">
        <label>عنوان کوتاه مشکل *</label>
        <input type="text" id="rs-title" maxlength="160" placeholder="مثلاً: عکس سوالات آزمون باز نمی‌شود">
      </div>
      <div class="rs-field">
        <label>توضیحات شما *</label>
        <textarea id="rs-desc" maxlength="2000" placeholder="توضیح دهید چه اتفاقی افتاد..."></textarea>
      </div>
      <div class="rs-field">
        <label>اسکرین‌شات از مشکل (پیشنهادی)</label>
        <button type="button" class="rs-shot-btn" id="rs-auto-shot-btn">
          📸 گرفتن اسکرین‌شات خودکار از همین صفحه
        </button>
        <input type="file" id="rs-new-file" accept="image/*" style="display:none;">
        <div class="rs-upload-box" id="rs-upload-trigger">
          <div style="font-size:12px;font-weight:700;color:#334155;">یا انتخاب تصویر از دستگاه / چسباندن (Ctrl+V)</div>
          <div style="font-size:11px;color:#64748b;margin-top:2px;">فرمت PNG / JPG (حداکثر ۷ مگابایت)</div>
        </div>
        <div id="rs-new-preview"></div>
      </div>
      <button type="button" class="rs-btn-primary" id="rs-submit-btn">شروع گفتگو و ارسال به پشتیبانی</button>
    </div>
    <div class="rs-body" id="rs-pane-list" style="display:none;">
      <div id="rs-tickets-box" style="font-size:13px;color:#64748b;">در حال بارگذاری...</div>
    </div>
    <div class="rs-chat-wrap" id="rs-pane-chat" style="display:none;flex:1;min-height:0;">
      <div class="rs-chat-msgs" id="rs-chat-msgs"></div>
      <div class="rs-composer">
        <div id="rs-chat-preview"></div>
        <div class="rs-composer-row">
          <input type="file" id="rs-chat-file" accept="image/*" style="display:none;">
          <button type="button" class="rs-attach-btn" id="rs-chat-shot-btn" title="اسکرین‌شات خودکار از صفحه">📸</button>
          <button type="button" class="rs-attach-btn" id="rs-chat-attach-btn" title="انتخاب تصویر از دستگاه">📎</button>
          <input type="text" id="rs-chat-input" placeholder="پیام خود را بنویسید یا اسکرین‌شات بفرستید...">
          <button type="button" class="rs-send-btn" id="rs-chat-send-btn">ارسال</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(panel);

  let selectedCat = 'bug';
  let newFileObj = null;
  let chatFileObj = null;
  let activeTicketId = null;
  let pollTimer = null;

  const tabsBar = document.getElementById('rs-tabs-bar');
  const backBtn = document.getElementById('rs-back-btn');
  const headTitle = document.getElementById('rs-head-title');
  const headSub = document.getElementById('rs-head-sub');
  const paneNew = document.getElementById('rs-pane-new');
  const paneList = document.getElementById('rs-pane-list');
  const paneChat = document.getElementById('rs-pane-chat');

  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function showMode(mode) {
    stopPoll();
    if (mode === 'chat') {
      tabsBar.style.display = 'none';
      backBtn.style.display = 'inline-flex';
      paneNew.style.display = 'none';
      paneList.style.display = 'none';
      paneChat.style.display = 'flex';
    } else {
      activeTicketId = null;
      tabsBar.style.display = 'flex';
      backBtn.style.display = 'none';
      headTitle.textContent = 'پشتیبانی آنلاین رشد نخبه';
      headSub.textContent = 'چت مستقیم و ارسال اسکرین‌شات از مشکل';
      paneChat.style.display = 'none';
      paneNew.style.display = mode === 'new' ? 'block' : 'none';
      paneList.style.display = mode === 'list' ? 'block' : 'none';
      tabsBar.querySelectorAll('.rs-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === mode));
      if (mode === 'list') loadMyTickets();
    }
  }

  function renderPreview(containerId, fileObj, onRemove) {
    const box = document.getElementById(containerId);
    if (!fileObj) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="rs-preview-wrap"><img src="${fileObj.data}" alt="پیش‌نمایش اسکرین‌شات"><button type="button" class="rs-preview-del" title="حذف">✕</button></div>`;
    box.querySelector('.rs-preview-del').addEventListener('click', onRemove);
  }

  fab.addEventListener('click', () => {
    const isOpen = panel.classList.toggle('open');
    if (isOpen) {
      document.getElementById('rs-page-badge').textContent = `${persianPageName()} (${location.hash || '#/'})`;
    } else {
      stopPoll();
    }
  });

  document.getElementById('rs-close-btn').addEventListener('click', () => {
    panel.classList.remove('open');
    stopPoll();
  });

  backBtn.addEventListener('click', () => showMode('list'));

  tabsBar.querySelectorAll('.rs-tab').forEach((btn) => {
    btn.addEventListener('click', () => showMode(btn.dataset.tab));
  });

  document.getElementById('rs-cat-chips').querySelectorAll('.rs-chip').forEach((c) => {
    c.addEventListener('click', () => {
      selectedCat = c.dataset.cat;
      document.getElementById('rs-cat-chips').querySelectorAll('.rs-chip').forEach((x) => x.classList.toggle('active', x === c));
    });
  });

  const newFileInput = document.getElementById('rs-new-file');
  document.getElementById('rs-upload-trigger').addEventListener('click', () => newFileInput.click());
  newFileInput.addEventListener('change', async () => {
    try {
      newFileObj = await readImageAsDataUrl(newFileInput.files[0]);
      renderPreview('rs-new-preview', newFileObj, () => { newFileObj = null; newFileInput.value = ''; renderPreview('rs-new-preview', null); });
    } catch (e) { toast(e.message, 'error'); }
  });

  const autoShotBtn = document.getElementById('rs-auto-shot-btn');
  autoShotBtn.addEventListener('click', async () => {
    autoShotBtn.disabled = true;
    const origText = autoShotBtn.textContent;
    autoShotBtn.textContent = '⏳ در حال گرفتن اسکرین‌شات...';
    try {
      newFileObj = await captureAutoScreenshot(panel, fab);
      renderPreview('rs-new-preview', newFileObj, () => { newFileObj = null; newFileInput.value = ''; renderPreview('rs-new-preview', null); });
      toast('اسکرین‌شات صفحه با موفقیت گرفته و پیوست شد', 'success');
    } catch (e) {
      toast(e.message || 'خطا در گرفتن اسکرین‌شات خودکار', 'error');
    } finally {
      autoShotBtn.disabled = false;
      autoShotBtn.textContent = origText;
    }
  });

  const chatFileInput = document.getElementById('rs-chat-file');
  document.getElementById('rs-chat-attach-btn').addEventListener('click', () => chatFileInput.click());
  chatFileInput.addEventListener('change', async () => {
    try {
      chatFileObj = await readImageAsDataUrl(chatFileInput.files[0]);
      renderPreview('rs-chat-preview', chatFileObj, () => { chatFileObj = null; chatFileInput.value = ''; renderPreview('rs-chat-preview', null); });
    } catch (e) { toast(e.message, 'error'); }
  });

  const chatShotBtn = document.getElementById('rs-chat-shot-btn');
  chatShotBtn.addEventListener('click', async () => {
    chatShotBtn.disabled = true;
    try {
      chatFileObj = await captureAutoScreenshot(panel, fab);
      renderPreview('rs-chat-preview', chatFileObj, () => { chatFileObj = null; chatFileInput.value = ''; renderPreview('rs-chat-preview', null); });
      toast('اسکرین‌شات صفحه پیوست شد', 'success');
    } catch (e) {
      toast(e.message || 'خطا در گرفتن اسکرین‌شات خودکار', 'error');
    } finally {
      chatShotBtn.disabled = false;
    }
  });

  // پشتیبانی از Paste مستقیم اسکرین‌شات (Ctrl+V) داخل پنجره پشتیبانی
  panel.addEventListener('paste', async (e) => {
    const items = e.clipboardData?.items || [];
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (!f) continue;
        try {
          const obj = await readImageAsDataUrl(f);
          if (activeTicketId) {
            chatFileObj = obj;
            renderPreview('rs-chat-preview', chatFileObj, () => { chatFileObj = null; renderPreview('rs-chat-preview', null); });
          } else {
            newFileObj = obj;
            renderPreview('rs-new-preview', newFileObj, () => { newFileObj = null; renderPreview('rs-new-preview', null); });
          }
          toast('اسکرین‌شات پیوست شد', 'success');
        } catch (err) { toast(err.message, 'error'); }
        break;
      }
    }
  });

  async function loadMyTickets() {
    const box = document.getElementById('rs-tickets-box');
    box.innerHTML = '<div style="text-align:center;padding:24px;color:#64748b;">در حال بارگذاری گفتگوها...</div>';
    try {
      const data = await api('/api/support/my-tickets');
      const items = data.items || [];
      if (!items.length) {
        box.innerHTML = '<div style="text-align:center;padding:30px 10px;color:#64748b;">هنوز گفتگویی با پشتیبانی شروع نکرده‌اید.<br><span style="font-size:11.5px;">از تب «گفتگوی جدید» مشکل خود را ثبت کنید.</span></div>';
        return;
      }
      box.innerHTML = items.map((t) => {
        const st = STATUS_MAP[t.status] || STATUS_MAP.open;
        const preview = t.last_message || t.description || '';
        return `
          <div class="rs-ticket-item" data-tid="${t.id}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:5px;">
              <strong style="font-size:13px;color:#0f172a;">#${t.id} — ${esc(t.title)}</strong>
              <span style="font-size:10.5px;padding:2px 8px;border-radius:999px;background:${st.bg};color:${st.color};border:1px solid ${st.bd};white-space:nowrap;">${st.label}</span>
            </div>
            <div style="font-size:12px;color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:5px;">
              ${t.last_sender_is_staff ? '<strong style="color:#1d4ed8;">پشتیبانی:</strong> ' : ''}${esc(preview)}
            </div>
            <div style="display:flex;justify-content:space-between;font-size:11px;color:#64748b;">
              <span>${esc(CAT_LABELS[t.category] || t.category)}</span>
              <span>💬 ${t.messages_count || 1} پیام • باز کردن چت ←</span>
            </div>
          </div>
        `;
      }).join('');
      box.querySelectorAll('.rs-ticket-item').forEach((el) => {
        el.addEventListener('click', () => openChat(Number(el.dataset.tid)));
      });
    } catch (e) {
      box.innerHTML = `<div style="color:#dc2626;padding:12px;">خطا در دریافت گفتگوها: ${esc(e.message)}</div>`;
    }
  }

  async function renderChatMessages(ticketId, scrollToBottom = true) {
    const msgsBox = document.getElementById('rs-chat-msgs');
    const data = await api(`/api/support/tickets/${ticketId}/messages`);
    const t = data.ticket;
    const msgs = data.messages || [];
    const st = STATUS_MAP[t.status] || STATUS_MAP.open;
    headTitle.textContent = `#${t.id} — ${t.title}`;
    headSub.textContent = `وضعیت: ${st.label}`;

    const wasAtBottom = msgsBox.scrollHeight - msgsBox.scrollTop - msgsBox.clientHeight < 60;
    msgsBox.innerHTML = msgs.map((m) => `
      <div class="rs-bubble ${m.is_staff ? 'staff' : 'me'}">
        <div style="font-size:10.5px;opacity:0.8;margin-bottom:3px;font-weight:700;">${esc(m.is_staff ? (m.sender_name || 'پشتیبانی سامانه') : 'شما')}</div>
        ${m.body ? `<div style="white-space:pre-wrap;">${esc(m.body)}</div>` : ''}
        ${m.attachment_url ? `<a href="${esc(m.attachment_url)}" target="_blank" rel="noopener"><img src="${esc(m.attachment_url)}" alt="${esc(m.attachment_name || 'اسکرین‌شات')}"></a>` : ''}
      </div>
    `).join('');
    if (scrollToBottom || wasAtBottom) msgsBox.scrollTop = msgsBox.scrollHeight;
  }

  async function openChat(ticketId) {
    activeTicketId = ticketId;
    showMode('chat');
    const msgsBox = document.getElementById('rs-chat-msgs');
    msgsBox.innerHTML = '<div style="text-align:center;padding:24px;color:#64748b;font-size:12.5px;">در حال بارگذاری پیام‌ها...</div>';
    try {
      await renderChatMessages(ticketId, true);
      pollTimer = setInterval(() => {
        if (activeTicketId === ticketId && panel.classList.contains('open')) {
          renderChatMessages(ticketId, false).catch(() => {});
        }
      }, 6000);
    } catch (e) {
      msgsBox.innerHTML = `<div style="color:#dc2626;padding:12px;">${esc(e.message)}</div>`;
    }
  }

  document.getElementById('rs-submit-btn').addEventListener('click', async () => {
    const btn = document.getElementById('rs-submit-btn');
    const title = document.getElementById('rs-title').value.trim();
    const description = document.getElementById('rs-desc').value.trim();
    if (title.length < 3) return toast('عنوان مشکل را حداقل با ۳ کاراکتر وارد کنید', 'error');
    if (description.length < 3) return toast('توضیحات مشکل را بنویسید', 'error');
    btn.disabled = true;
    try {
      const res = await api('/api/support/tickets', {
        method: 'POST',
        body: {
          title,
          description,
          category: selectedCat,
          page_url: location.hash || location.pathname,
          page_title: persianPageName(),
          file: newFileObj
        }
      });
      toast('گفتگو با پشتیبانی شروع شد', 'success');
      document.getElementById('rs-title').value = '';
      document.getElementById('rs-desc').value = '';
      newFileObj = null;
      newFileInput.value = '';
      renderPreview('rs-new-preview', null);
      if (res?.ticket?.id) openChat(res.ticket.id);
      else showMode('list');
    } catch (e) {
      toast(e.message || 'خطا در ارسال پیام', 'error');
    } finally {
      btn.disabled = false;
    }
  });

  async function sendChatReply() {
    if (!activeTicketId) return;
    const input = document.getElementById('rs-chat-input');
    const btn = document.getElementById('rs-chat-send-btn');
    const body = input.value.trim();
    if (!body && !chatFileObj) return;
    btn.disabled = true;
    try {
      await api(`/api/support/tickets/${activeTicketId}/messages`, {
        method: 'POST',
        body: { body, file: chatFileObj }
      });
      input.value = '';
      chatFileObj = null;
      chatFileInput.value = '';
      renderPreview('rs-chat-preview', null);
      await renderChatMessages(activeTicketId, true);
    } catch (e) {
      toast(e.message || 'خطا در ارسال پیام', 'error');
    } finally {
      btn.disabled = false;
    }
  }

  document.getElementById('rs-chat-send-btn').addEventListener('click', sendChatReply);
  document.getElementById('rs-chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatReply(); }
  });
}

