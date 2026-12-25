import {
  api, post, put, del, esc, fa, $, state, jdate, jtime, toDate, ymdOf,
  isProfilePhoto, gradeName, fileToData, toast, modal, confirmBox, setHead,
} from './core.js';

const ICONS = {
  plane: '<path d="m21.5 3.5-7.4 17.5-3.4-6.9-6.9-3.4L21.5 3.5Z"/><path d="m10.7 14.1 5.1-5.1"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  back: '<path d="m9 5 7 7-7 7M4 12h12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l4 4v-8l4-3v10"/><path d="M18 8a5 5 0 0 1 0 8"/><path d="M6 14 14 7v10L6 14Z"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  bellOff: '<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><path d="m2 2 20 20"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M9 9h.01M15 9h.01"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  dblCheck: '<path d="m2 12 4 4L16 6M11 15l2 2L23 7"/>',
  reply: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"/>',
};

const QUICK_REACTIONS = ['👍', '❤️', '👏', '🔥', '😂', '✅'];
const EMOJI_PALETTE = [
  '👍', '❤️', '👏', '🔥', '🎉', '😊', '😂', '🙏',
  '✅', '💯', '🤩', '📚', '✏️', '📝', '💡', '🌟',
  '🏆', '🎯', '💪', '🌷', '🌹', '☀️', '🌈', '✨',
  '😃', '😉', '🤔', '😎', '🥳', '😇', '🤝', '👌',
  '🎓', '📐', '🧪', '📖', '📌', '🔔', '⏰', '📅',
  '💙', '💚', '💛', '🧡', '👀', '🙌', '🚀', '💎',
];

const svg = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.plane}</svg>`;
const norm = (s) => String(s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim().toLowerCase();

const drafts = new Map();
let cleanup = () => {};
let activeLightbox = null;

function closeLightbox() {
  if (activeLightbox) {
    activeLightbox.remove();
    activeLightbox = null;
  }
}

export function leaveMessages() {
  cleanup();
  cleanup = () => {};
  closeLightbox();
  document.body.classList.remove('messenger-page', 'messenger-thread');
}

function hashTone(seed) {
  const s = String(seed || '0');
  let n = 0;
  for (const ch of s) n = (n * 31 + ch.charCodeAt(0)) % 7;
  return Math.abs(n) % 7;
}

function groupMonogram(g) {
  if (g.kind === 'class' && g.grade) {
    const cls = String(g.class_name || '').trim();
    const shortCls = cls.length <= 3 ? cls : cls.slice(0, 2);
    return fa(`${g.grade}${shortCls ? ' ' + shortCls : ''}`);
  }
  const words = String(g.title || 'گروه').replace(/^گروه\s+/u, '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}\u200c${words[1][0]}`;
  return (words[0] || 'گ').slice(0, 2);
}

function groupAvatarHtml(g, size = '') {
  const tone = Number.isInteger(g.avatar_tone) ? ((g.avatar_tone % 7) + 7) % 7 : hashTone(g.title);
  if (g.kind !== 'class' || !g.grade) {
    return `<span class="tg-avatar tg-tone-${tone} ${size}" aria-hidden="true">${svg('users')}</span>`;
  }
  return `<span class="tg-avatar tg-tone-${tone} ${size}" aria-hidden="true">${esc(groupMonogram(g))}</span>`;
}

function userAvatarHtml(name, avatar, size = 'sm') {
  const tone = hashTone(name);
  if (isProfilePhoto(avatar)) {
    return `<span class="tg-avatar tg-tone-${tone} ${size}" aria-hidden="true"><img src="${esc(avatar)}" alt="" loading="lazy"></span>`;
  }
  const parts = String(name || 'ک').trim().split(/\s+/).map((w) => w[0]).filter(Boolean);
  const initials = parts.length >= 2 ? `${parts[0]}\u200c${parts[1]}` : (parts[0] || 'ک');
  return `<span class="tg-avatar tg-tone-${tone} ${size}" aria-hidden="true">${esc(initials)}</span>`;
}

function roleBadge(role, isCounselor) {
  if (role === 'manager' || role === 'admin') return '<span class="tg-role-tag is-manager">مدیر</span>';
  if (role === 'counselor') return '<span class="tg-role-tag is-counselor">مشاور</span>';
  if (role === 'teacher') return `<span class="tg-role-tag">${isCounselor ? 'معلم و مشاور' : 'معلم'}</span>`;
  return '';
}

function formatFileSize(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '';
  if (b < 1024) return `${fa(b)} بایت`;
  if (b < 1024 * 1024) return `${fa(Math.round(b / 1024))} کیلوبایت`;
  return `${fa((b / (1024 * 1024)).toFixed(1))} مگابایت`;
}

function fileExtBadge(mime, name) {
  const ext = String(name || '').split('.').pop()?.toUpperCase();
  if (mime === 'application/pdf' || ext === 'PDF') return 'PDF';
  if (mime?.includes('word') || ext === 'DOC' || ext === 'DOCX') return 'DOC';
  if (mime?.includes('zip') || ext === 'ZIP') return 'ZIP';
  if (mime?.startsWith('video/') || ext === 'MP4') return 'MP4';
  if (mime === 'text/plain' || ext === 'TXT') return 'TXT';
  return (ext || 'FILE').slice(0, 4);
}

function formatListTime(ts) {
  if (!ts) return '';
  const d = ymdOf(toDate(ts));
  if (d === state.me.today) return jtime(ts);
  return jdate(ts, { year: false });
}

function msgPreviewText(m) {
  if (!m) return '';
  if (m.body) return m.body.replace(/\s+/g, ' ').trim();
  if (m.file_mime?.startsWith('image/')) return '🖼 تصویر';
  if (m.file_name) return `📎 ${m.file_name}`;
  return 'پیام';
}

function openLightbox(src, name) {
  closeLightbox();
  const box = document.createElement('div');
  box.className = 'tg-lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'نمایش تصویر');
  const dlHref = `${src}?dl=${encodeURIComponent(name || 'image')}`;
  box.innerHTML = `
    <div class="tg-lightbox-top">
      <span style="font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name || 'تصویر')}</span>
      <div class="tg-lightbox-actions">
        <a class="tg-lightbox-btn" href="${esc(dlHref)}" download="${esc(name || 'image')}">${svg('download')}<span>دانلود</span></a>
        <button type="button" class="tg-lightbox-btn" data-lb-close aria-label="بستن">${svg('close')}<span>بستن</span></button>
      </div>
    </div>
    <img src="${esc(src)}" alt="${esc(name || 'تصویر پیوست')}">
  `;
  box.addEventListener('click', (e) => {
    if (e.target === box || e.target.closest('[data-lb-close]')) closeLightbox();
  });
  document.body.append(box);
  activeLightbox = box;
}

function parseTarget(rawId) {
  const s = String(rawId || '').trim();
  if (!s) return { mode: null, id: null };
  const pm = /^pv-(\d+)$/i.exec(s);
  if (pm) return { mode: 'pv', id: Number(pm[1]) };
  const n = Number(s);
  if (Number.isSafeInteger(n) && n > 0) return { mode: 'group', id: n };
  return { mode: null, id: null };
}

export async function messagesView(el, params = {}) {
  leaveMessages();
  setHead('پیام‌رسان کانون', 'گروه‌های کلاسی و گفت‌وگوی امن اعضای کانون');
  document.body.classList.add('messenger-page');

  const target = parseTarget(params.id);
  const activeMode = target.mode;      // 'group' | 'pv' | null
  const activeId = target.id;
  const uid = state.me.user.id;
  const myRole = state.me.user.role;
  const isStaff = ['manager', 'teacher', 'counselor', 'admin'].includes(myRole);
  const isStaffFull = ['manager', 'teacher', 'admin'].includes(myRole);

  let disposed = false;
  let timer = null;
  let groups = [];
  let pvPeers = [];
  let canCreateGroup = false;
  let studentOnlyClassmates = myRole === 'student';

  let activeTab = activeMode === 'pv' ? 'pv' : 'groups'; // 'groups' | 'staff' | 'pv' | 'unread'
  let filter = '';
  let infoOpen = false;
  let activeDetails = null;
  let memberFilter = '';

  let messages = [];
  let hasMore = false;
  let pinnedMessage = null;
  let pvPeerData = null;
  let pvMuted = false;
  let pvCanSend = true;
  let loaded = false;
  let sending = false;
  let refreshing = false;
  let msgSignature = '';
  let newArrivals = 0;

  let replyTo = null;
  let editingMsg = null;
  let stagedFile = null;
  let searchOpen = false;
  let searchQuery = '';
  let selectedMsgId = null;

  const draftKey = `${uid}:${activeMode || 'none'}:${activeId || 0}`;

  const resizeInput = (inp) => {
    if (!inp) return;
    inp.style.height = '38px';
    if (inp.value) inp.style.height = `${Math.max(38, Math.min(136, inp.scrollHeight))}px`;
  };
  const syncViewport = () => {
    const vh = Math.round(window.visualViewport?.height || innerHeight);
    el.style.setProperty('--ms-vh', `${vh}px`);
    el.style.setProperty('--ms-top', `${Math.round(window.visualViewport?.offsetTop || 0)}px`);
    const appNode = el.querySelector('#tgApp');
    if (appNode && !(innerWidth <= 780 && document.body.classList.contains('messenger-thread'))) {
      const top = Math.max(0, Math.round(appNode.getBoundingClientRect().top));
      const bnav = document.querySelector('.bottom-nav');
      const bottomPad = bnav && getComputedStyle(bnav).display !== 'none' ? Math.round(bnav.getBoundingClientRect().height) + 18 : 18;
      const avail = Math.max(360, vh - top - bottomPad);
      el.style.setProperty('--tg-h', `${avail}px`);
    }
    resizeInput(el.querySelector('#tgInput'));
  };
  syncViewport();

  const onKeyGlobal = (e) => {
    if (e.key === 'Escape') {
      if (activeLightbox) { closeLightbox(); return; }
      const emoPop = el.querySelector('#tgEmojiPop');
      if (emoPop && !emoPop.hidden) { emoPop.hidden = true; return; }
      if (replyTo || editingMsg) { clearComposeMode(); return; }
      if (searchOpen) { toggleInChatSearch(false); return; }
      if (infoOpen) { toggleInfo(false); return; }
      if (selectedMsgId) {
        selectedMsgId = null;
        el.querySelectorAll('.tg-msg-row.is-selected').forEach((n) => n.classList.remove('is-selected'));
      }
    }
  };

  window.addEventListener('resize', syncViewport);
  window.visualViewport?.addEventListener('resize', syncViewport);
  window.visualViewport?.addEventListener('scroll', syncViewport);
  document.addEventListener('keydown', onKeyGlobal);

  const saveDraft = () => {
    const inp = el.querySelector('#tgInput');
    if (inp && activeId && !editingMsg) {
      if (inp.value) drafts.set(draftKey, inp.value);
      else drafts.delete(draftKey);
    }
  };

  cleanup = () => {
    disposed = true;
    clearTimeout(timer);
    saveDraft();
    window.removeEventListener('resize', syncViewport);
    window.visualViewport?.removeEventListener('resize', syncViewport);
    window.visualViewport?.removeEventListener('scroll', syncViewport);
    document.removeEventListener('keydown', onKeyGlobal);
  };

  const alive = () => !disposed && el.isConnected;

  el.innerHTML = `
    <section class="tg-app ${activeId ? 'has-active' : ''}" id="tgApp" aria-label="پیام‌رسان کانون">
      <aside class="tg-sidebar" aria-label="فهرست گفت‌وگوها">
        <header class="tg-side-head">
          <div class="tg-side-top">
            <div class="tg-brand">
              <span class="tg-brand-badge">${svg('plane')}</span>
              <div>
                <h2>پیام‌رسان کانون</h2>
                <p id="tgSideSub">در حال همگام‌سازی…</p>
              </div>
            </div>
            <div class="tg-side-actions" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <button type="button" class="tg-new-btn" id="tgCreateBtn" hidden aria-label="ساخت گروه جدید">
                ${svg('plus')}<span>گروه جدید</span>
              </button>
              <button type="button" class="tg-back-panel-btn" id="tgBackToPanelBtn" aria-label="بازگشت به پنل">
                ${svg('back')}<span>بازگشت به پنل</span>
              </button>
            </div>
          </div>
          <label class="tg-search">
            ${svg('search')}
            <input id="tgGroupSearch" type="search" placeholder="جست‌وجو در گروه‌ها و پی‌وی…" aria-label="جست‌وجو در گفت‌وگوها" autocomplete="off">
          </label>
          <div class="tg-tabs" role="tablist" aria-label="بخش‌های پیام‌رسان">
            <button type="button" role="tab" data-tg-tab="groups" aria-pressed="${activeTab === 'groups'}">گروه‌ها <span class="tg-tab-count" id="tgGroupCount">۰</span></button>
            ${isStaff ? `<button type="button" role="tab" data-tg-tab="staff" aria-pressed="${activeTab === 'staff'}">همکاران <span class="tg-tab-count" id="tgStaffCount">۰</span></button>` : ''}
            <button type="button" role="tab" data-tg-tab="pv" aria-pressed="${activeTab === 'pv'}">پی‌وی <span class="tg-tab-count" id="tgPvCount">۰</span></button>
            <button type="button" role="tab" data-tg-tab="unread" aria-pressed="${activeTab === 'unread'}">خوانده‌نشده <span class="tg-tab-count" id="tgUnreadCount">۰</span></button>
          </div>
        </header>
        <div class="tg-group-list" id="tgGroupList" role="list" aria-label="فهرست گفت‌وگوها">
          <div class="tg-list-empty" role="status">در حال بارگذاری گفت‌وگوها…</div>
        </div>
        <footer class="tg-side-foot">${svg('lock')}${myRole === 'student' ? 'گروه‌های کلاسی و پی‌وی با معلمان، مشاور، مدیر و همکلاسی‌ها' : 'ارتباط داخلی کانون · بدون نمایش شماره تماس'}</footer>
      </aside>

      <section class="tg-main" id="tgMain" aria-label="پنجره گفت‌وگو"></section>
      <div class="tg-info-backdrop" id="tgInfoBack" hidden></div>
      <aside class="tg-info-panel" id="tgInfo" hidden aria-label="اطلاعات گفت‌وگو"></aside>
    </section>
  `;

  $('#tgBackToPanelBtn', el)?.addEventListener('click', () => { location.hash = '#/home'; });
  const appEl = $('#tgApp', el);
  const mainEl = $('#tgMain', el);
  const infoEl = $('#tgInfo', el);
  const infoBackEl = $('#tgInfoBack', el);
  const groupListEl = $('#tgGroupList', el);
  const createBtn = $('#tgCreateBtn', el);
  requestAnimationFrame(syncViewport);

  function renderWelcome(title, desc) {
    mainEl.innerHTML = `
      <div class="tg-welcome">
        <span class="tg-welcome-icon">${svg('plane')}</span>
        <h3>${esc(title)}</h3>
        <p>${esc(desc)}</p>
        <span class="tg-welcome-pill">${svg('users')}<span>${fa(groups.length)} گروه فعال${pvPeers.length ? ` · ${fa(pvPeers.length)} مخاطب پی‌وی` : ''}</span></span>
        ${activeId ? '<a href="#/messages" class="btn sm" style="margin-top:6px">بازگشت به فهرست گفت‌وگوها</a>' : ''}
      </div>
    `;
  }

  function renderGroupItemHtml(g) {
    const lm = g.last_message;
    const isActive = activeMode === 'group' && g.id === activeId;
    let previewHtml;
    if (lm) {
      const prefix = Number(lm.sender_id) === uid ? 'شما' : lm.sender_name;
      previewHtml = `<span class="tg-g-sender">${esc(prefix)}:</span> ${esc(msgPreviewText(lm))}`;
    } else {
      previewHtml = `گروه آماده گفت‌وگو · ${fa(g.member_count)} عضو`;
    }
    return `
      <button type="button" class="tg-group-item ${isActive ? 'is-active' : ''} ${g.unread ? 'has-unread' : ''}" data-tg-group="${g.id}" ${isActive ? 'aria-current="true"' : ''}>
        ${groupAvatarHtml(g)}
        <span class="tg-g-body">
          <span class="tg-g-top">
            <span class="tg-g-title-wrap">
              <span class="tg-g-title">${esc(g.title)}</span>
              ${g.admins_only ? `<span class="tg-g-flag" title="فقط ارسال ادمین‌ها">${svg('megaphone')}</span>` : ''}
              ${g.muted ? `<span class="tg-g-flag" title="اعلان بی‌صدا">${svg('bellOff')}</span>` : ''}
            </span>
            ${lm ? `<time class="tg-g-time">${formatListTime(lm.created_at)}</time>` : ''}
          </span>
          <span class="tg-g-bottom">
            <span class="tg-g-preview">${previewHtml}</span>
            ${g.unread ? `<span class="tg-unread-badge ${g.muted ? 'is-muted' : ''}" aria-label="${fa(g.unread)} پیام خوانده‌نشده">${fa(g.unread)}</span>` : ''}
          </span>
        </span>
      </button>
    `;
  }

  function renderPvItemHtml(p) {
    const lm = p.last_message;
    const isActive = activeMode === 'pv' && p.id === activeId;
    let previewHtml;
    if (lm) {
      const prefix = Number(lm.sender_id) === uid ? 'شما: ' : '';
      previewHtml = `${prefix ? `<span class="tg-g-sender">${prefix}</span>` : ''}${esc(msgPreviewText(lm))}`;
    } else {
      previewHtml = esc(p.role_label || 'شروع گفت‌وگوی خصوصی');
    }
    return `
      <button type="button" class="tg-group-item ${isActive ? 'is-active' : ''} ${p.unread ? 'has-unread' : ''}" data-tg-pv="${p.id}" ${isActive ? 'aria-current="true"' : ''}>
        ${userAvatarHtml(p.full_name, p.avatar, '')}
        <span class="tg-g-body">
          <span class="tg-g-top">
            <span class="tg-g-title-wrap">
              <span class="tg-g-title">${esc(p.full_name)}</span>
              ${p.muted ? `<span class="tg-g-flag" title="اعلان بی‌صدا">${svg('bellOff')}</span>` : ''}
            </span>
            ${lm ? `<time class="tg-g-time">${formatListTime(lm.created_at)}</time>` : ''}
          </span>
          <span class="tg-g-bottom">
            <span class="tg-g-preview">${previewHtml}</span>
            ${p.unread ? `<span class="tg-unread-badge ${p.muted ? 'is-muted' : ''}" aria-label="${fa(p.unread)} پیام خوانده‌نشده">${fa(p.unread)}</span>` : ''}
          </span>
        </span>
      </button>
    `;
  }

  function renderSidebar() {
    const isStaffPeer = (p) => p.role === 'manager' || p.role === 'teacher' || p.role === 'counselor';
    const staffPeers = isStaff ? pvPeers.filter(isStaffPeer) : [];
    const nonStaffPeers = isStaff ? pvPeers.filter((p) => !isStaffPeer(p)) : pvPeers;

    const groupUnread = groups.reduce((s, g) => s + (g.unread || 0), 0);
    const pvUnread = pvPeers.reduce((s, p) => s + (p.unread || 0), 0);
    const totalUnread = groupUnread + pvUnread;
    const activeStudentPvCount = nonStaffPeers.filter((p) => p.last_message || p.unread).length;

    $('#tgSideSub', el).textContent = `${fa(groups.length)} گروه فعال`;
    $('#tgGroupCount', el).textContent = fa(groups.length);
    if (isStaff && $('#tgStaffCount', el)) $('#tgStaffCount', el).textContent = fa(staffPeers.length);
    $('#tgPvCount', el).textContent = fa(studentOnlyClassmates ? pvPeers.length : (activeStudentPvCount || nonStaffPeers.length));
    $('#tgUnreadCount', el).textContent = fa(totalUnread);
    createBtn.hidden = !canCreateGroup;

    el.querySelectorAll('[data-tg-tab]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.tgTab === activeTab));
    });

    if (activeTab === 'groups') {
      const rows = groups.filter((g) => {
        if (!filter) return true;
        const hay = norm(`${g.title} ${g.class_name || ''} ${g.grade ? gradeName(g.grade) : ''} ${g.last_message?.body || ''} ${g.last_message?.sender_name || ''}`);
        return hay.includes(filter);
      });
      groupListEl.innerHTML = rows.length
        ? rows.map(renderGroupItemHtml).join('')
        : `<div class="tg-list-empty">${svg(filter ? 'search' : 'users')}<b>${filter ? 'گروهی با این نام پیدا نشد' : 'هنوز گروهی برای شما ثبت نشده است'}</b><small>${filter ? 'عبارت دیگری را جست‌وجو کنید' : 'برای هر کلاس در کانون به‌صورت خودکار یک گروه ساخته می‌شود.'}</small></div>`;
      return;
    }

    if (activeTab === 'staff' && isStaff) {
      const hint = `<div class="tg-pv-hint"><span>گفت‌وگوی مستقیم مدیر، معلمان و مشاوران کانون</span></div>`;
      const rows = staffPeers.filter((p) => {
        if (!filter) return true;
        const hay = norm(`${p.full_name} ${p.role_label || ''} ${p.last_message?.body || ''}`);
        return hay.includes(filter);
      });
      groupListEl.innerHTML = hint + (rows.length
        ? rows.map(renderPvItemHtml).join('')
        : `<div class="tg-list-empty">${svg(filter ? 'search' : 'users')}<b>${filter ? 'همکاری با این نام پیدا نشد' : 'هنوز همکار دیگری در این کانون ثبت نشده است'}</b></div>`);
      return;
    }

    if (activeTab === 'pv') {
      const hint = studentOnlyClassmates
        ? `<div class="tg-pv-hint"><span>گفت‌وگوی خصوصی با معلمان، مشاور، مدیر و همکلاسی‌ها</span></div>`
        : `<div class="tg-pv-hint"><span>پی‌وی با دانش‌آموزان کانون</span><button type="button" class="tg-new-btn" id="tgNewPvBtn" style="height:26px;padding:0 9px;font-size:11px!important">${svg('plus')}<span>پی‌وی جدید</span></button></div>`;

      let rows = (isStaff ? nonStaffPeers : pvPeers).filter((p) => {
        if (!filter) return true;
        const hay = norm(`${p.full_name} ${p.role_label || ''} ${p.class_name || ''} ${p.last_message?.body || ''}`);
        return hay.includes(filter);
      });
      // برای کادر در حالت بدون جست‌وجو: اول گفت‌وگوهای فعال، و اگر خالی بود همه دانش‌آموزان (تا ۶۰ نفر اول)
      if (!studentOnlyClassmates && !filter) {
        const started = rows.filter((p) => p.last_message || p.unread || (activeMode === 'pv' && p.id === activeId));
        if (started.length) rows = started;
        else rows = rows.slice(0, 60);
      }

      groupListEl.innerHTML = hint + (rows.length
        ? rows.map(renderPvItemHtml).join('')
        : `<div class="tg-list-empty">${svg(filter ? 'search' : 'chat')}<b>${filter ? 'کاربری پیدا نشد' : studentOnlyClassmates ? 'مخاطبی در دسترس نیست' : 'هنوز گفت‌وگوی خصوصی با دانش‌آموزان ندارید'}</b><small>${studentOnlyClassmates ? 'به‌محض ثبت کلاس، معلمان، مشاور، مدیر و همکلاسی‌های شما اینجا نمایش داده می‌شوند.' : 'روی «پی‌وی جدید» بزنید و دانش‌آموز موردنظر را انتخاب کنید.'}</small></div>`);
      return;
    }

    // تب خوانده‌نشده: گروه‌ها و پی‌وی‌های دارای پیام خوانده‌نشده
    const uGroups = groups.filter((g) => g.unread && (!filter || norm(g.title).includes(filter)));
    const uPvs = pvPeers.filter((p) => p.unread && (!filter || norm(p.full_name).includes(filter)));
    const combined = [...uGroups.map(renderGroupItemHtml), ...uPvs.map(renderPvItemHtml)];
    groupListEl.innerHTML = combined.length
      ? combined.join('')
      : `<div class="tg-list-empty">${svg('check')}<b>همه پیام‌ها خوانده شده‌اند</b><small>پیام خوانده‌نشده‌ای در گروه‌ها یا پی‌وی ندارید.</small></div>`;
  }

  // مودال شروع پی‌وی جدید (برای معلم، مدیر و مشاور)
  async function openNewPvModal() {
    const roleFa = { manager: 'مدیر کانون', teacher: 'معلم', counselor: 'مشاور', student: 'دانش‌آموز' };
    await modal({
      title: 'شروع گفت‌وگوی خصوصی جدید',
      wide: true,
      body: `
        <div class="tg-modal-form">
          <input type="search" class="input" id="tgPvPickSearch" placeholder="جست‌وجوی نام دانش‌آموز، معلم، مشاور یا کلاس…">
          <div class="tg-cand-list" id="tgPvPickList" style="max-height:min(320px,50dvh)">
            ${pvPeers.map((p) => `
              <button type="button" class="tg-member-row" data-pick-pv="${p.id}" data-pick-hay="${esc(norm(`${p.full_name} ${p.role_label} ${roleFa[p.role] || ''}`))}" style="width:100%;border:0;background:none;text-align:start;cursor:pointer">
                ${userAvatarHtml(p.full_name, p.avatar, 'sm')}
                <span class="tg-member-meta">
                  <b>${esc(p.full_name)}</b>
                  <small>${esc(p.role_label || roleFa[p.role] || '')}</small>
                </span>
              </button>
            `).join('') || '<div class="tg-list-empty">مخاطبی در دسترس نیست</div>'}
          </div>
        </div>
      `,
      onOpen(m, close) {
        m.querySelector('#tgPvPickSearch')?.addEventListener('input', (e) => {
          const q = norm(e.target.value);
          m.querySelectorAll('[data-pick-pv]').forEach((row) => {
            row.hidden = Boolean(q && !row.dataset.pickHay.includes(q));
          });
        });
        m.addEventListener('click', (e) => {
          const row = e.target.closest('[data-pick-pv]');
          if (!row) return;
          close(true);
          location.hash = `#/messages/pv-${row.dataset.pickPv}`;
        });
      },
      actions: [{ label: 'بستن', cls: 'ghost', value: false }],
    });
  }

  // ساخت گروه جدید اختصاصی (فقط معلمان و مدیر)
  async function openCreateGroupModal() {
    let candidates = [];
    try {
      candidates = await api('/api/groups/candidates');
    } catch (e) {
      toast(e.message, 'err');
      return;
    }
    let pickedTone = 0;
    const roleFa = { manager: 'مدیر', teacher: 'معلم', counselor: 'مشاور', student: 'دانش‌آموز' };
    await modal({
      title: 'ساخت گروه جدید',
      wide: true,
      body: `
        <div class="tg-modal-form" id="tgCreateForm">
          <label>عنوان گروه
            <input class="input" name="title" maxlength="80" placeholder="مثلاً: گروه رفع اشکال ریاضی یا گروه دبیران" required>
          </label>
          <label>توضیحات گروه (اختیاری)
            <textarea class="input" name="description" rows="2" maxlength="300" placeholder="توضیح کوتاه درباره هدف این گروه…"></textarea>
          </label>
          <div>
            <div style="font-size:12.5px;font-weight:700;margin-bottom:6px">رنگ آواتار گروه</div>
            <div class="tg-tone-picker">
              ${[0, 1, 2, 3, 4, 5, 6].map((t) => `<button type="button" class="tg-tone-dot tg-tone-${t} ${t === 0 ? 'is-picked' : ''}" data-tone="${t}" aria-label="رنگ ${fa(t + 1)}"></button>`).join('')}
            </div>
          </div>
          <label style="flex-direction:row;align-items:center;gap:8px;cursor:pointer">
            <input type="checkbox" name="admins_only">
            <span>فقط ادمین‌ها بتوانند پیام بفرستند (حالت اطلاع‌رسانی)</span>
          </label>
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap">
              <span style="font-size:12.5px;font-weight:700">اعضای گروه (<span id="tgPickCount">۰</span> نفر)</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn xs ghost" data-quick="teacher">همه معلمان</button>
                <button type="button" class="btn xs ghost" data-quick="counselor">همه مشاوران</button>
                <button type="button" class="btn xs ghost" data-quick="clear">پاک کردن</button>
              </div>
            </div>
            <input type="search" class="input" id="tgCandSearch" placeholder="جست‌وجوی نام عضو یا کلاس…" style="margin-bottom:6px">
            <div class="tg-cand-list" id="tgCandList">
              ${candidates.filter((c) => c.id !== uid).map((c) => `
                <label class="tg-cand-item" data-cand-role="${esc(c.role)}" data-cand-name="${esc(norm(`${c.full_name} ${c.grade ? gradeName(c.grade) : ''} ${c.class_name || ''}`))}">
                  <input type="checkbox" value="${c.id}">
                  <span><b>${esc(c.full_name)}</b> <small class="muted">· ${roleFa[c.role] || c.role}${c.grade ? ` پایه ${gradeName(c.grade)}${c.class_name ? ' ' + esc(c.class_name) : ''}` : ''}</small></span>
                </label>
              `).join('') || '<div class="muted" style="padding:12px;text-align:center">کاربر دیگری یافت نشد</div>'}
            </div>
          </div>
        </div>
      `,
      onOpen(m) {
        const updateCount = () => {
          m.querySelector('#tgPickCount').textContent = fa(m.querySelectorAll('#tgCandList input:checked').length);
        };
        m.addEventListener('click', (e) => {
          const dot = e.target.closest('[data-tone]');
          if (dot) {
            pickedTone = Number(dot.dataset.tone);
            m.querySelectorAll('[data-tone]').forEach((d) => d.classList.toggle('is-picked', d === dot));
            return;
          }
          const q = e.target.closest('[data-quick]');
          if (q) {
            const kind = q.dataset.quick;
            m.querySelectorAll('#tgCandList .tg-cand-item').forEach((row) => {
              const cb = row.querySelector('input');
              if (kind === 'clear') cb.checked = false;
              else if (row.dataset.candRole === kind) cb.checked = true;
            });
            updateCount();
          }
        });
        m.querySelector('#tgCandList').addEventListener('change', updateCount);
        m.querySelector('#tgCandSearch').addEventListener('input', (e) => {
          const q = norm(e.target.value);
          m.querySelectorAll('#tgCandList .tg-cand-item').forEach((row) => {
            row.hidden = Boolean(q && !row.dataset.candName.includes(q));
          });
        });
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'ساخت گروه',
          cls: 'primary',
          async onClick(m) {
            const title = m.querySelector('[name=title]').value.trim();
            const description = m.querySelector('[name=description]').value.trim();
            const admins_only = m.querySelector('[name=admins_only]').checked;
            const member_ids = [...m.querySelectorAll('#tgCandList input:checked')].map((x) => Number(x.value));
            if (title.length < 2) { toast('عنوان گروه باید حداقل ۲ حرف باشد', 'err'); return false; }
            const created = await post('/api/groups', { title, description, admins_only, avatar_tone: pickedTone, member_ids });
            toast('گروه جدید با موفقیت ساخته شد', 'ok');
            location.hash = `#/messages/${created.id}`;
            return true;
          },
        },
      ],
    });
  }

  // رویدادهای ستون کناری
  $('#tgGroupSearch', el).oninput = (e) => { filter = norm(e.target.value); renderSidebar(); };
  createBtn.onclick = openCreateGroupModal;
  infoBackEl.onclick = () => toggleInfo(false);
  el.addEventListener('click', (e) => {
    const gBtn = e.target.closest('[data-tg-group]');
    if (gBtn) { location.hash = `#/messages/${gBtn.dataset.tgGroup}`; return; }
    const pBtn = e.target.closest('[data-tg-pv]');
    if (pBtn) { location.hash = `#/messages/pv-${pBtn.dataset.tgPv}`; return; }
    if (e.target.closest('#tgNewPvBtn')) { openNewPvModal(); return; }
    const tab = e.target.closest('[data-tg-tab]');
    if (tab) {
      activeTab = tab.dataset.tgTab;
      renderSidebar();
    }
  });

  renderWelcome('پیام‌رسان کانون', 'در حال دریافت گروه‌های کلاسی و گفت‌وگوهای شما…');

  async function syncLists() {
    const [gRes, pRes] = await Promise.all([api('/api/groups'), api('/api/pv/peers')]);
    if (!alive()) return;
    groups = gRes.groups || [];
    canCreateGroup = Boolean(gRes.can_create_group);
    pvPeers = pRes.peers || [];
    studentOnlyClassmates = Boolean(pRes.student_only_classmates);
    renderSidebar();
  }

  try {
    await syncLists();
  } catch (e) {
    if (!alive()) return;
    groupListEl.innerHTML = `<div class="tg-list-empty"><b>دریافت گفت‌وگوها ممکن نشد</b><small>${esc(e.message)}</small></div>`;
    return;
  }
  if (!alive()) return;

  // اگر گفت‌وگویی انتخاب نشده
  if (!activeId) {
    renderWelcome(
      groups.length ? 'گفت‌وگوی خود را انتخاب کنید' : 'پیام‌رسان کانون آماده است',
      myRole === 'student'
        ? 'گروه کلاس شما در تب «گروه‌ها» قرار دارد و از تب «پی‌وی» می‌توانید به معلمان، مشاور، مدیر و همکلاسی‌هایتان پیام خصوصی بدهید.'
        : 'تمام کلاس‌های شما گروه اختصاصی دارند. از فهرست سمت راست یک گروه را باز کنید یا از تب «پی‌وی» گفت‌وگوی خصوصی شروع کنید.',
    );
    async function pollListsOnly() {
      if (!alive()) return;
      if (!document.hidden) {
        try { await syncLists(); } catch { /* ignore */ }
      }
      if (alive()) timer = setTimeout(pollListsOnly, 5000);
    }
    timer = setTimeout(pollListsOnly, 5000);
    return;
  }

  // بررسی اعتبار گروه یا پی‌وی انتخاب‌شده
  const isGroup = activeMode === 'group';
  const groupObj = isGroup ? groups.find((g) => g.id === activeId) : null;
  const pvObj = !isGroup ? pvPeers.find((p) => p.id === activeId) : null;

  if (isGroup && !groupObj) {
    renderWelcome('این گروه در دسترس نیست', 'ممکن است به این گروه دسترسی نداشته باشید یا گروه حذف شده باشد.');
    return;
  }
  if (!isGroup && !pvObj) {
    renderWelcome(
      myRole === 'student' ? 'امکان پی‌وی با این کاربر وجود ندارد' : 'این گفت‌وگو در دسترس نیست',
      myRole === 'student'
        ? 'دانش‌آموزان فقط مجاز به گفت‌وگوی خصوصی با معلمان، مشاور، مدیر و همکلاسی‌های کلاس خود هستند.'
        : 'کاربر موردنظر در فهرست مخاطبان مجاز کانون شما یافت نشد.',
    );
    return;
  }

  // ---------- پنجره فعال گفت‌وگو (مشترک برای گروه و پی‌وی) ----------
  document.body.classList.add('messenger-thread');
  if (!isGroup) {
    pvPeerData = pvObj;
    pvMuted = Boolean(pvObj.muted);
    pvCanSend = pvObj.can_send !== false;
    if (isStaff && (pvObj.role === 'manager' || pvObj.role === 'teacher' || pvObj.role === 'counselor')) {
      activeTab = 'staff';
      renderSidebar();
    }
  }

  const curGroup = () => groups.find((g) => g.id === activeId) || groupObj;
  const curPeer = () => pvPeers.find((p) => p.id === activeId) || pvPeerData || pvObj;

  const threadSubtitle = () => {
    if (isGroup) {
      const g = curGroup();
      const parts = [`${fa(g.member_count)} عضو`];
      if (g.grade) parts.push(`پایه ${gradeName(g.grade)}`);
      if (g.admins_only) parts.push('فقط ارسال ادمین‌ها');
      return parts.join(' · ');
    }
    const p = curPeer();
    return p.role_label || 'گفت‌وگوی خصوصی';
  };

  const threadTitle = () => (isGroup ? curGroup().title : curPeer().full_name);
  const threadAvatar = (size = 'md') => (isGroup ? groupAvatarHtml(curGroup(), size) : userAvatarHtml(curPeer().full_name, curPeer().avatar, size));
  const threadMuted = () => (isGroup ? Boolean(curGroup().muted) : pvMuted);
  const threadCanSend = () => (isGroup ? Boolean(curGroup().can_send) : pvCanSend);
  const threadCanModerate = () => (isGroup ? Boolean(curGroup().is_admin) : isStaffFull);

  mainEl.innerHTML = `
    <header class="tg-chat-head">
      <a class="tg-icon-btn tg-back-btn" href="#/messages" aria-label="بازگشت به فهرست گفت‌وگوها">${svg('back')}</a>
      <button type="button" class="tg-head-info" id="tgHeadInfoBtn" aria-label="${isGroup ? 'مشاهده اطلاعات گروه' : 'مشاهده اطلاعات مخاطب'}">
        <span id="tgHeadAvatar">${threadAvatar('md')}</span>
        <span class="tg-head-meta">
          <h3 id="tgHeadTitle">${esc(threadTitle())}</h3>
          <p id="tgHeadSub">${esc(threadSubtitle())}</p>
        </span>
      </button>
      <div class="tg-head-actions">
        <button type="button" class="tg-icon-btn" id="tgSearchToggle" title="جست‌وجو در پیام‌ها" aria-label="جست‌وجو در پیام‌ها">${svg('search')}</button>
        <button type="button" class="tg-icon-btn ${threadMuted() ? 'is-on' : ''}" id="tgMuteToggle" title="${threadMuted() ? 'باصدا کردن اعلان‌ها' : 'بی‌صدا کردن اعلان‌ها'}" aria-label="تغییر وضعیت اعلان">${svg(threadMuted() ? 'bellOff' : 'bell')}</button>
        <button type="button" class="tg-icon-btn" id="tgInfoToggle" title="${isGroup ? 'اطلاعات و اعضای گروه' : 'اطلاعات مخاطب'}" aria-label="اطلاعات">${svg('info')}</button>
      </div>
    </header>

    <div class="tg-pin-bar" id="tgPinBar" hidden>
      <button type="button" class="tg-pin-click" id="tgPinJump">
        <span class="tg-pin-accent"></span>
        <span class="tg-pin-text">
          <b>پیام سنجاق‌شده</b>
          <span id="tgPinPreview"></span>
        </span>
      </button>
      <button type="button" class="tg-icon-btn" id="tgUnpinBtn" hidden title="برداشتن سنجاق" aria-label="برداشتن سنجاق">${svg('close')}</button>
    </div>

    <div class="tg-inchat-search" id="tgSearchBar" hidden>
      ${svg('search')}
      <input id="tgSearchInput" type="search" placeholder="جست‌وجو در متن پیام‌ها یا فایل‌ها…" aria-label="جست‌وجو در پیام‌ها" autocomplete="off">
      <span class="tg-search-status" id="tgSearchStatus"></span>
      <button type="button" class="tg-icon-btn" id="tgSearchClose" aria-label="بستن جست‌وجو">${svg('close')}</button>
    </div>

    <div class="tg-stream-wrap">
      <div class="tg-stream" id="tgStream" tabindex="0" aria-label="تاریخچه پیام‌ها">
        <div class="tg-stream-inner" id="tgStreamInner">
          <div class="tg-empty-chat" role="status"><b>در حال دریافت پیام‌ها…</b></div>
        </div>
      </div>
      <button type="button" class="tg-jump" id="tgJump" hidden aria-label="رفتن به آخرین پیام‌ها">
        ${svg('down')}
        <span class="tg-jump-count" id="tgJumpCount" hidden>۰</span>
      </button>
    </div>

    <div class="tg-composer-area" id="tgComposerArea">
      <div class="tg-connection" id="tgConn" role="status" hidden></div>
      <div class="tg-readonly-bar" id="tgReadOnly" ${threadCanSend() ? 'hidden' : ''}>
        ${svg(isGroup ? 'megaphone' : 'lock')}
        <span>${isGroup
          ? 'در حال حاضر فقط مدیر، معلمان و مشاوران مجاز به ارسال پیام در این گروه هستند.'
          : 'امکان ارسال پیام خصوصی به این کاربر وجود ندارد.'}</span>
      </div>
      <form class="tg-compose-shell" id="tgComposeForm" ${threadCanSend() ? '' : 'hidden'}>
        <div class="tg-compose-card">
          <div class="tg-compose-banner" id="tgModeBanner" hidden>
            <span class="tg-compose-banner-bar"></span>
            <div class="tg-compose-banner-info">
              <b id="tgModeTitle"></b>
              <span id="tgModeSub"></span>
            </div>
            <button type="button" class="tg-icon-btn" id="tgModeCancel" aria-label="انصراف">${svg('close')}</button>
          </div>
          <div class="tg-attach-preview" id="tgAttachBar" hidden></div>
          <div class="tg-compose-row">
            <button type="button" class="tg-icon-btn" id="tgEmojiBtn" title="ایموجی" aria-label="انتخاب ایموجی" aria-expanded="false">${svg('smile')}</button>
            <textarea id="tgInput" rows="1" maxlength="4000" placeholder="پیام خود را بنویسید…" aria-label="متن پیام" dir="auto"></textarea>
            <button type="button" class="tg-icon-btn" id="tgAttachBtn" title="${isStaff ? 'پیوست هر نوع فایل یا تصویر بدون محدودیت' : 'پیوست تصویر یا فایل (حداکثر ۸ مگابایت)'}" aria-label="پیوست فایل">${svg('clip')}</button>
            <input type="file" id="tgFileInput" hidden ${isStaff ? '' : 'accept="image/jpeg,image/png,image/webp,application/pdf,.doc,.docx,.zip,.txt,video/mp4"'}>
          </div>
          <div class="tg-emoji-pop" id="tgEmojiPop" hidden aria-label="انتخاب ایموجی">
            <div class="tg-emoji-grid">
              ${EMOJI_PALETTE.map((em) => `<button type="button" data-pick-emoji="${em}">${em}</button>`).join('')}
            </div>
          </div>
        </div>
        <button type="submit" class="tg-send-fab" id="tgSendBtn" aria-label="ارسال پیام" disabled>${svg('plane')}</button>
      </form>
    </div>
    <span class="sr-only" id="tgLive" role="status" aria-live="polite"></span>
  `;

  const streamEl = $('#tgStream', el);
  const innerEl = $('#tgStreamInner', el);
  const jumpBtn = $('#tgJump', el);
  const jumpCountEl = $('#tgJumpCount', el);
  const pinBar = $('#tgPinBar', el);
  const pinPreviewEl = $('#tgPinPreview', el);
  const unpinBtn = $('#tgUnpinBtn', el);
  const searchBar = $('#tgSearchBar', el);
  const searchInput = $('#tgSearchInput', el);
  const searchStatus = $('#tgSearchStatus', el);
  const connEl = $('#tgConn', el);
  const readOnlyBar = $('#tgReadOnly', el);
  const composeForm = $('#tgComposeForm', el);
  const modeBanner = $('#tgModeBanner', el);
  const modeTitle = $('#tgModeTitle', el);
  const modeSub = $('#tgModeSub', el);
  const attachBar = $('#tgAttachBar', el);
  const inputEl = $('#tgInput', el);
  const fileInput = $('#tgFileInput', el);
  const emojiBtn = $('#tgEmojiBtn', el);
  const emojiPop = $('#tgEmojiPop', el);
  const sendBtn = $('#tgSendBtn', el);
  const muteToggleBtn = $('#tgMuteToggle', el);
  const infoToggleBtn = $('#tgInfoToggle', el);
  const searchToggleBtn = $('#tgSearchToggle', el);

  const apiBase = isGroup ? `/api/groups/${activeId}` : `/api/pv/${activeId}`;

  function updateHeaderUi() {
    $('#tgHeadAvatar', el).innerHTML = threadAvatar('md');
    $('#tgHeadTitle', el).textContent = threadTitle();
    $('#tgHeadSub', el).textContent = threadSubtitle();
    const m = threadMuted();
    muteToggleBtn.classList.toggle('is-on', m);
    muteToggleBtn.innerHTML = svg(m ? 'bellOff' : 'bell');
    muteToggleBtn.title = m ? 'باصدا کردن اعلان‌ها' : 'بی‌صدا کردن اعلان‌ها';
    const cs = threadCanSend();
    readOnlyBar.hidden = cs;
    composeForm.hidden = !cs;
  }

  function renderPinBar() {
    if (!isGroup || !pinnedMessage) {
      pinBar.hidden = true;
      return;
    }
    pinBar.hidden = false;
    pinPreviewEl.textContent = `${pinnedMessage.sender_name}: ${msgPreviewText(pinnedMessage)}`;
    unpinBtn.hidden = !curGroup().is_admin;
  }

  function updateComposerUi() {
    resizeInput(inputEl);
    const hasContent = Boolean(inputEl.value.trim() || stagedFile);
    sendBtn.disabled = sending || !hasContent;
    sendBtn.innerHTML = svg(editingMsg ? 'check' : 'plane');
    sendBtn.setAttribute('aria-label', editingMsg ? 'ذخیره ویرایش' : 'ارسال پیام');

    if (editingMsg) {
      modeBanner.hidden = false;
      modeTitle.textContent = 'در حال ویرایش پیام';
      modeSub.textContent = editingMsg.body;
    } else if (replyTo) {
      modeBanner.hidden = false;
      modeTitle.textContent = `پاسخ به ${replyTo.sender_name}`;
      modeSub.textContent = msgPreviewText(replyTo);
    } else {
      modeBanner.hidden = true;
    }

    if (stagedFile && !editingMsg) {
      attachBar.hidden = false;
      const thumbSrc = stagedFile.previewUrl || stagedFile.data || '';
      attachBar.innerHTML = `
        ${stagedFile.isImage && thumbSrc
          ? `<img class="tg-attach-thumb" src="${esc(thumbSrc)}" alt="">`
          : `<span class="tg-file-ic">${esc(fileExtBadge(stagedFile.mime, stagedFile.name))}</span>`}
        <div class="tg-file-meta">
          <b>${esc(stagedFile.name)}</b>
          <small id="tgAttachStatus">${formatFileSize(stagedFile.size)}</small>
        </div>
        <button type="button" class="tg-icon-btn" id="tgAttachClear" aria-label="حذف پیوست">${svg('close')}</button>
      `;
      attachBar.querySelector('#tgAttachClear').onclick = () => {
        if (stagedFile?.previewUrl) URL.revokeObjectURL(stagedFile.previewUrl);
        stagedFile = null;
        fileInput.value = '';
        updateComposerUi();
      };
    } else {
      attachBar.hidden = true;
      attachBar.innerHTML = '';
    }
    saveDraft();
  }

  function clearComposeMode() {
    replyTo = null;
    if (editingMsg) {
      editingMsg = null;
      inputEl.value = drafts.get(draftKey) || '';
    }
    updateComposerUi();
  }

  inputEl.value = drafts.get(draftKey) || '';
  updateComposerUi();

  function scrollToMessage(mid) {
    const row = innerEl.querySelector(`[data-msg-id="${mid}"]`);
    if (!row) {
      toast('این پیام در بخش فعلی تاریخچه نیست؛ پیام‌های قدیمی‌تر را بارگذاری کنید.', '');
      return;
    }
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.remove('is-flash');
    void row.offsetWidth;
    row.classList.add('is-flash');
    setTimeout(() => row.classList.remove('is-flash'), 1600);
  }

  function renderMessageRow(m, prev, next) {
    const isMe = Number(m.sender_id) === uid;
    const samePrev = prev && Number(prev.sender_id) === Number(m.sender_id)
      && ymdOf(toDate(prev.created_at)) === ymdOf(toDate(m.created_at))
      && Math.abs(toDate(m.created_at) - toDate(prev.created_at)) < 5 * 60_000;
    const sameNext = next && Number(next.sender_id) === Number(m.sender_id)
      && ymdOf(toDate(next.created_at)) === ymdOf(toDate(m.created_at))
      && Math.abs(toDate(next.created_at) - toDate(m.created_at)) < 5 * 60_000;

    const showSender = isGroup && !isMe && !samePrev;
    const showAvatar = isGroup && !isMe && !sameNext;
    const canDelete = isMe || threadCanModerate();
    const isPinned = isGroup && pinnedMessage && Number(pinnedMessage.id) === Number(m.id);

    const replyHtml = m.reply_to ? `
      <button type="button" class="tg-reply-box" data-jump-msg="${m.reply_to.id}">
        <b>${esc(m.reply_to.sender_name || 'پیام')}</b>
        <span>${m.reply_to.deleted ? 'پیام حذف‌شده' : esc(msgPreviewText(m.reply_to))}</span>
      </button>
    ` : '';

    let mediaHtml = '';
    if (m.file_path) {
      if (m.is_image) {
        mediaHtml = `
          <button type="button" class="tg-media-btn" data-open-img="${esc(m.file_path)}" data-img-name="${esc(m.file_name || 'تصویر')}">
            <img class="tg-media-img" src="${esc(m.file_path)}" alt="${esc(m.file_name || 'تصویر پیوست')}" loading="lazy">
          </button>
        `;
      } else {
        const dl = `${m.file_path}?dl=${encodeURIComponent(m.file_name || 'file')}`;
        mediaHtml = `
          <a class="tg-file-card" href="${esc(dl)}" download="${esc(m.file_name || 'file')}">
            <span class="tg-file-ic">${esc(fileExtBadge(m.file_mime, m.file_name))}</span>
            <span class="tg-file-meta">
              <b>${esc(m.file_name || 'فایل پیوست')}</b>
              <small>${formatFileSize(m.file_size)}${m.file_size ? ' · ' : ''}دانلود فایل</small>
            </span>
          </a>
        `;
      }
    }

    const reactionsHtml = m.reactions?.length ? `
      <div class="tg-reactions">
        ${m.reactions.map((rc) => `
          <button type="button" class="tg-react-pill ${rc.me ? 'is-mine' : ''}" data-react-msg="${m.id}" data-react-emoji="${esc(rc.emoji)}" title="${esc((rc.names || []).join('، '))}">
            <span>${rc.emoji}</span><span>${fa(rc.count)}</span>
          </button>
        `).join('')}
      </div>
    ` : '';

    const checkTitle = isGroup
      ? (m.seen_count > 0 ? `خوانده‌شده توسط ${fa(m.seen_count)} عضو` : 'ارسال‌شده در گروه')
      : (m.seen_count > 0 ? 'خوانده‌شده' : 'ارسال‌شده');
    const checkIcon = m.seen_count > 0 ? 'dblCheck' : 'check';

    return `
      <article class="tg-msg-row ${isMe ? 'is-me' : 'is-them'} ${samePrev ? 'is-grouped' : ''} ${selectedMsgId === m.id ? 'is-selected' : ''}" data-msg-id="${m.id}">
        ${isGroup && !isMe ? `<div class="tg-row-avatar">${showAvatar ? userAvatarHtml(m.sender_name, m.sender_avatar, 'sm') : ''}</div>` : ''}
        <div class="tg-bubble-wrap">
          <div class="tg-msg-tools" role="toolbar" aria-label="عملیات روی پیام">
            ${QUICK_REACTIONS.map((em) => `<button type="button" class="tg-tool-btn" data-react-msg="${m.id}" data-react-emoji="${em}" title="واکنش ${em}">${em}</button>`).join('')}
            <span class="tg-tool-sep"></span>
            ${threadCanSend() ? `<button type="button" class="tg-tool-btn" data-act-reply="${m.id}" title="پاسخ">${svg('reply')}</button>` : ''}
            ${m.body ? `<button type="button" class="tg-tool-btn" data-act-copy="${m.id}" title="کپی متن">${svg('copy')}</button>` : ''}
            ${isGroup && curGroup().is_admin ? `<button type="button" class="tg-tool-btn" data-act-pin="${m.id}" title="${isPinned ? 'برداشتن سنجاق' : 'سنجاق در گروه'}">${svg('pin')}</button>` : ''}
            ${isMe && m.body && threadCanSend() ? `<button type="button" class="tg-tool-btn" data-act-edit="${m.id}" title="ویرایش">${svg('edit')}</button>` : ''}
            ${canDelete ? `<button type="button" class="tg-tool-btn is-danger" data-act-del="${m.id}" title="حذف پیام">${svg('trash')}</button>` : ''}
          </div>
          <div class="tg-bubble">
            ${showSender ? `<div class="tg-sender-line"><span class="tg-sender-name tg-sc-${hashTone(m.sender_id)}">${esc(m.sender_name)}</span>${roleBadge(m.sender_role, m.sender_is_counselor)}</div>` : ''}
            ${replyHtml}
            ${mediaHtml}
            ${m.body ? `<div class="tg-msg-text" dir="auto">${esc(m.body)}</div>` : ''}
            ${reactionsHtml}
            <footer class="tg-msg-meta">
              ${m.edited_at ? '<span class="tg-edited">ویرایش‌شده</span>' : ''}
              <time datetime="${esc(m.created_at)}">${jtime(m.created_at)}</time>
              ${isMe ? `<span class="tg-check" title="${checkTitle}" aria-label="${checkTitle}">${svg(checkIcon)}</span>` : ''}
            </footer>
          </div>
        </div>
      </article>
    `;
  }

  function renderMessages(nextList, { forceBottom = false, preserveHeight = false } = {}) {
    const sig = JSON.stringify({
      ids: nextList.map((m) => [m.id, m.body, m.edited_at, m.seen_count, m.reactions]),
      hasMore,
      pinId: pinnedMessage?.id || null,
      searchQuery,
      canSend: threadCanSend(),
      canMod: threadCanModerate(),
    });
    if (sig === msgSignature && !forceBottom) return;
    msgSignature = sig;

    const prevHeight = streamEl.scrollHeight;
    const prevTop = streamEl.scrollTop;
    const nearBottom = !loaded || forceBottom || (streamEl.scrollHeight - streamEl.scrollTop - streamEl.clientHeight < 90);
    const addedIncoming = loaded && !preserveHeight
      ? nextList.filter((m) => !messages.some((old) => old.id === m.id) && Number(m.sender_id) !== uid).length
      : 0;

    messages = nextList;

    if (!messages.length) {
      innerEl.innerHTML = searchQuery
        ? `<div class="tg-empty-chat"><b>نتیجه‌ای برای «${esc(searchQuery)}» یافت نشد</b><p>عبارت دیگری را جست‌وجو کنید.</p></div>`
        : `<div class="tg-empty-chat"><b>گفت‌وگو با ${esc(threadTitle())}</b><p>هنوز پیامی ارسال نشده است. اولین پیام را بنویسید!</p></div>`;
    } else {
      let lastDay = '';
      const chunks = [];
      if (hasMore && !searchQuery) {
        chunks.push('<button type="button" class="tg-load-more" id="tgLoadMore">بارگذاری پیام‌های قدیمی‌تر</button>');
      }
      for (let i = 0; i < messages.length; i++) {
        const m = messages[i];
        const day = ymdOf(toDate(m.created_at));
        if (day !== lastDay) {
          lastDay = day;
          chunks.push(`<div class="tg-day"><span>${day === state.me.today ? 'امروز' : jdate(m.created_at)}</span></div>`);
        }
        chunks.push(renderMessageRow(m, messages[i - 1], messages[i + 1]));
      }
      innerEl.innerHTML = chunks.join('');
    }

    if (preserveHeight) {
      streamEl.scrollTop = prevTop + (streamEl.scrollHeight - prevHeight);
    } else if (nearBottom) {
      streamEl.scrollTop = streamEl.scrollHeight;
      jumpBtn.hidden = true;
      newArrivals = 0;
      jumpCountEl.hidden = true;
    } else {
      streamEl.scrollTop = prevTop;
      if (addedIncoming) {
        newArrivals += addedIncoming;
        jumpBtn.hidden = false;
        jumpCountEl.hidden = false;
        jumpCountEl.textContent = fa(newArrivals);
      }
    }

    if (addedIncoming) $('#tgLive', el).textContent = `${fa(addedIncoming)} پیام جدید دریافت شد`;
    loaded = true;
  }

  // ---------- پنل اطلاعات گروه / مخاطب ----------
  async function loadInfoPanel() {
    if (!isGroup) {
      renderPeerInfoPanel();
      return;
    }
    infoEl.innerHTML = `
      <div class="tg-info-head"><h4>اطلاعات گروه</h4><button type="button" class="tg-icon-btn" id="tgInfoClose" aria-label="بستن">${svg('close')}</button></div>
      <div class="tg-list-empty" role="status">در حال دریافت اطلاعات اعضا…</div>
    `;
    try {
      activeDetails = await api(`/api/groups/${activeId}`);
      if (!alive() || !infoOpen) return;
      renderGroupInfoPanel();
    } catch (e) {
      if (alive()) infoEl.innerHTML = `<div class="tg-info-head"><h4>اطلاعات گروه</h4><button type="button" class="tg-icon-btn" id="tgInfoClose">${svg('close')}</button></div><div class="tg-list-empty">${esc(e.message)}</div>`;
    }
  }

  function renderPeerInfoPanel() {
    const p = curPeer();
    const imgCount = messages.filter((m) => m.is_image).length;
    const fileCount = messages.filter((m) => m.file_path && !m.is_image).length;
    infoEl.innerHTML = `
      <div class="tg-info-head">
        <h4>اطلاعات مخاطب</h4>
        <button type="button" class="tg-icon-btn" id="tgInfoClose" aria-label="بستن">${svg('close')}</button>
      </div>
      <div class="tg-info-scroll">
        <div class="tg-info-hero">
          ${userAvatarHtml(p.full_name, p.avatar, 'lg')}
          <h3>${esc(p.full_name)}</h3>
          <div class="tg-info-sub">${esc(p.role_label || '')}</div>
          <div class="tg-info-stats">
            <span class="tg-info-stat">${fa(imgCount)} تصویر</span>
            <span class="tg-info-stat">${fa(fileCount)} فایل</span>
          </div>
        </div>
        <div class="tg-info-section">
          <button type="button" class="tg-toggle-row" id="tgInfoMute">
            <span class="tg-toggle-label">${svg(pvMuted ? 'bellOff' : 'bell')}<span>بی‌صدا کردن اعلان‌ها</span></span>
            <span class="tg-switch ${pvMuted ? 'is-on' : ''}"></span>
          </button>
        </div>
        <div class="tg-list-empty" style="padding:20px 16px">
          ${svg('lock')}
          <small>گفت‌وگوی امن داخلی کانون بدون نمایش شماره تماس</small>
        </div>
      </div>
    `;
  }

  function renderGroupInfoPanel() {
    const d = activeDetails || curGroup();
    const members = d.members || [];
    const shownMembers = memberFilter
      ? members.filter((m) => norm(`${m.full_name} ${m.role_label}`).includes(memberFilter))
      : members;

    infoEl.innerHTML = `
      <div class="tg-info-head">
        <h4>اطلاعات گروه</h4>
        <button type="button" class="tg-icon-btn" id="tgInfoClose" aria-label="بستن اطلاعات گروه">${svg('close')}</button>
      </div>
      <div class="tg-info-scroll">
        <div class="tg-info-hero">
          ${groupAvatarHtml(d, 'lg')}
          <h3>${esc(d.title)}</h3>
          <div class="tg-info-sub">${fa(d.member_count)} عضو${d.grade ? ` · پایه ${gradeName(d.grade)}` : ''}${d.kind === 'class' ? ' · گروه رسمی کلاس' : d.kind === 'teachers' ? ' · گروه رسمی معلمان' : d.kind === 'counselors' ? ' · گروه رسمی مشاوران' : ' · گروه اختصاصی'}</div>
          ${d.description ? `<p class="tg-info-desc">${esc(d.description)}</p>` : ''}
          <div class="tg-info-stats">
            <span class="tg-info-stat">${fa(d.photos_count || 0)} تصویر</span>
            <span class="tg-info-stat">${fa(d.files_count || 0)} فایل</span>
          </div>
        </div>

        <div class="tg-info-section">
          <button type="button" class="tg-toggle-row" id="tgInfoMute">
            <span class="tg-toggle-label">${svg(d.muted ? 'bellOff' : 'bell')}<span>بی‌صدا کردن اعلان‌ها</span></span>
            <span class="tg-switch ${d.muted ? 'is-on' : ''}"></span>
          </button>
          ${d.is_admin ? `
            <button type="button" class="tg-toggle-row" id="tgInfoAdminsOnly">
              <span class="tg-toggle-label">${svg('megaphone')}<span>فقط ارسال توسط ادمین‌ها</span></span>
              <span class="tg-switch ${d.admins_only ? 'is-on' : ''}"></span>
            </button>
            <button type="button" class="tg-toggle-row" id="tgInfoEdit">
              <span class="tg-toggle-label">${svg('edit')}<span>ویرایش نام و توضیحات گروه</span></span>
            </button>
          ` : ''}
          ${d.kind === 'custom' && d.is_admin && canCreateGroup ? `
            <button type="button" class="tg-toggle-row" id="tgInfoMembersEdit">
              <span class="tg-toggle-label">${svg('users')}<span>مدیریت اعضای گروه</span></span>
            </button>
          ` : ''}
          ${d.can_delete ? `
            <button type="button" class="tg-toggle-row" id="tgInfoDelete" style="color:var(--tg-danger)">
              <span class="tg-toggle-label" style="color:var(--tg-danger)">${svg('trash')}<span>حذف این گروه</span></span>
            </button>
          ` : ''}
        </div>

        <div class="tg-members-box">
          <div class="tg-members-head">
            <b>اعضای گروه (${fa(members.length)})</b>
          </div>
          ${members.length > 8 ? `<input type="search" class="tg-member-search" id="tgMemberSearch" value="${esc(memberFilter)}" placeholder="جست‌وجو در اعضا…">` : ''}
          <div id="tgMembersList">
            ${shownMembers.map((m) => `
              <div class="tg-member-row">
                ${userAvatarHtml(m.full_name, m.avatar, 'sm')}
                <div class="tg-member-meta">
                  <b>${esc(m.full_name)}${m.id === uid ? ' (شما)' : ''}</b>
                  <small>${esc(m.role_label)}</small>
                </div>
                ${m.is_admin ? '<span class="tg-admin-pill">ادمین</span>' : ''}
                ${m.can_pv ? `<button type="button" class="tg-pv-go" data-open-pv="${m.id}" title="ارسال پیام خصوصی به ${esc(m.full_name)}" aria-label="پیام خصوصی به ${esc(m.full_name)}">${svg('chat')}</button>` : ''}
              </div>
            `).join('') || '<div class="tg-list-empty">عضوی پیدا نشد</div>'}
          </div>
        </div>
      </div>
    `;
  }

  function toggleInfo(force) {
    infoOpen = force !== undefined ? force : !infoOpen;
    infoEl.hidden = !infoOpen;
    infoBackEl.hidden = !infoOpen;
    appEl.classList.toggle('has-info', infoOpen);
    infoToggleBtn.classList.toggle('is-on', infoOpen);
    if (infoOpen) loadInfoPanel();
  }

  function toggleInChatSearch(force) {
    searchOpen = force !== undefined ? force : !searchOpen;
    searchBar.hidden = !searchOpen;
    searchToggleBtn.classList.toggle('is-on', searchOpen);
    if (searchOpen) {
      searchInput.focus();
    } else if (searchQuery) {
      searchQuery = '';
      searchInput.value = '';
      searchStatus.textContent = '';
      loadThread(true);
    }
  }

  async function toggleMute() {
    try {
      const res = await put(`${apiBase}/mute`, {});
      if (isGroup) {
        const g = curGroup();
        g.muted = res.muted;
        if (activeDetails) activeDetails.muted = res.muted;
      } else {
        pvMuted = res.muted;
        const p = curPeer();
        if (p) p.muted = res.muted;
      }
      updateHeaderUi();
      renderSidebar();
      if (infoOpen) (isGroup ? renderGroupInfoPanel() : renderPeerInfoPanel());
      toast(res.muted ? 'اعلان این گفت‌وگو بی‌صدا شد' : 'اعلان این گفت‌وگو فعال شد', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }

  async function toggleAdminsOnly() {
    if (!isGroup) return;
    const g = curGroup();
    try {
      const updated = await put(`/api/groups/${activeId}`, { admins_only: !g.admins_only });
      Object.assign(g, updated);
      if (activeDetails) Object.assign(activeDetails, updated);
      updateHeaderUi();
      renderSidebar();
      if (infoOpen) renderGroupInfoPanel();
      toast(updated.admins_only ? 'حالت ارسال فقط برای ادمین‌ها فعال شد' : 'همه اعضای گروه می‌توانند پیام بفرستند', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  }

  async function openEditGroupModal() {
    const g = curGroup();
    let pickedTone = Number(g.avatar_tone || 0);
    await modal({
      title: 'ویرایش مشخصات گروه',
      body: `
        <div class="tg-modal-form">
          <label>عنوان گروه
            <input class="input" name="title" maxlength="80" value="${esc(g.title)}" required>
          </label>
          <label>توضیحات گروه
            <textarea class="input" name="description" rows="3" maxlength="300">${esc(g.description || '')}</textarea>
          </label>
          <div>
            <div style="font-size:12.5px;font-weight:700;margin-bottom:6px">رنگ آواتار</div>
            <div class="tg-tone-picker">
              ${[0, 1, 2, 3, 4, 5, 6].map((t) => `<button type="button" class="tg-tone-dot tg-tone-${t} ${t === pickedTone ? 'is-picked' : ''}" data-tone="${t}"></button>`).join('')}
            </div>
          </div>
        </div>
      `,
      onOpen(m) {
        m.addEventListener('click', (e) => {
          const dot = e.target.closest('[data-tone]');
          if (!dot) return;
          pickedTone = Number(dot.dataset.tone);
          m.querySelectorAll('[data-tone]').forEach((d) => d.classList.toggle('is-picked', d === dot));
        });
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'ذخیره تغییرات',
          cls: 'primary',
          async onClick(m) {
            const title = m.querySelector('[name=title]').value.trim();
            const description = m.querySelector('[name=description]').value.trim();
            if (title.length < 2) { toast('عنوان گروه باید حداقل ۲ حرف باشد', 'err'); return false; }
            const updated = await put(`/api/groups/${activeId}`, { title, description, avatar_tone: pickedTone });
            Object.assign(g, updated);
            if (activeDetails) Object.assign(activeDetails, updated);
            updateHeaderUi();
            renderSidebar();
            if (infoOpen) renderGroupInfoPanel();
            toast('تغییرات گروه ذخیره شد', 'ok');
            return true;
          },
        },
      ],
    });
  }

  async function openEditMembersModal() {
    const d = activeDetails || curGroup();
    let candidates = [];
    try { candidates = await api('/api/groups/candidates'); } catch (e) { toast(e.message, 'err'); return; }
    const existingIds = new Set((d.members || []).map((m) => Number(m.id)));
    const roleFa = { manager: 'مدیر', teacher: 'معلم', counselor: 'مشاور', student: 'دانش‌آموز' };
    await modal({
      title: `مدیریت اعضای «${esc(d.title)}»`,
      wide: true,
      body: `
        <div class="tg-modal-form">
          <input type="search" class="input" id="tgEdCandSearch" placeholder="جست‌وجوی نام عضو یا کلاس…">
          <div class="tg-cand-list" id="tgEdCandList" style="max-height:min(300px,46dvh)">
            ${candidates.filter((c) => c.id !== uid).map((c) => `
              <label class="tg-cand-item" data-cand-name="${esc(norm(`${c.full_name} ${c.grade ? gradeName(c.grade) : ''} ${c.class_name || ''}`))}">
                <input type="checkbox" value="${c.id}" ${existingIds.has(Number(c.id)) ? 'checked' : ''}>
                <span><b>${esc(c.full_name)}</b> <small class="muted">· ${roleFa[c.role] || c.role}${c.grade ? ` پایه ${gradeName(c.grade)}${c.class_name ? ' ' + esc(c.class_name) : ''}` : ''}</small></span>
              </label>
            `).join('')}
          </div>
        </div>
      `,
      onOpen(m) {
        m.querySelector('#tgEdCandSearch')?.addEventListener('input', (e) => {
          const q = norm(e.target.value);
          m.querySelectorAll('#tgEdCandList .tg-cand-item').forEach((row) => {
            row.hidden = Boolean(q && !row.dataset.candName.includes(q));
          });
        });
      },
      actions: [
        { label: 'انصراف', cls: 'ghost', value: false },
        {
          label: 'ذخیره اعضا',
          cls: 'primary',
          async onClick(m) {
            const member_ids = [...m.querySelectorAll('#tgEdCandList input:checked')].map((x) => Number(x.value));
            const updated = await put(`/api/groups/${activeId}`, { member_ids });
            Object.assign(curGroup(), updated);
            await loadInfoPanel();
            updateHeaderUi();
            renderSidebar();
            toast('اعضای گروه به‌روزرسانی شد', 'ok');
            return true;
          },
        },
      ],
    });
  }

  // ---------- دریافت، ارسال و عملیات پیام ----------
  let sendRevision = 0;

  async function loadThread(forceBottom = false) {
    const rev = sendRevision;
    const qs = searchQuery ? `?q=${encodeURIComponent(searchQuery)}` : '';
    const res = await api(`${apiBase}/messages${qs}`);
    if (!alive() || rev !== sendRevision) return;

    hasMore = Boolean(res.has_more);
    if (isGroup) {
      pinnedMessage = res.pinned_message || null;
      const g = curGroup();
      g.admins_only = Boolean(res.admins_only);
      g.is_admin = Boolean(res.is_admin);
      g.can_send = Boolean(res.can_send);
      g.member_count = res.member_count ?? g.member_count;
      if (!searchQuery && g.unread) { g.unread = 0; renderSidebar(); }
    } else {
      if (res.peer) pvPeerData = res.peer;
      pvMuted = Boolean(res.muted);
      pvCanSend = Boolean(res.can_send);
      const p = curPeer();
      if (!searchQuery && p?.unread) { p.unread = 0; renderSidebar(); }
    }

    if (searchQuery) searchStatus.textContent = `${fa(res.messages.length)} نتیجه`;
    updateHeaderUi();
    renderPinBar();
    renderMessages(res.messages || [], { forceBottom });
    connEl.hidden = true;
  }

  async function loadOlderMessages() {
    if (!messages.length || !hasMore) return;
    const oldestId = messages[0].id;
    const btn = $('#tgLoadMore', el);
    if (btn) { btn.disabled = true; btn.textContent = 'در حال دریافت…'; }
    try {
      const res = await api(`${apiBase}/messages?before=${oldestId}&limit=80`);
      if (!alive()) return;
      hasMore = Boolean(res.has_more);
      const older = (res.messages || []).filter((m) => !messages.some((x) => x.id === m.id));
      renderMessages([...older, ...messages], { preserveHeight: true });
    } catch (e) {
      toast(e.message, 'err');
      if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'بارگذاری پیام‌های قدیمی‌تر'; }
    }
  }

  async function handleFileSelect(file) {
    if (!file) return;
    try {
      const isImg = /^image\/(jpeg|png|webp)$/i.test(file.type);
      if (isStaff) {
        if (stagedFile?.previewUrl) URL.revokeObjectURL(stagedFile.previewUrl);
        stagedFile = {
          file,
          name: file.name,
          size: file.size,
          mime: file.type || 'application/octet-stream',
          isImage: isImg,
          previewUrl: isImg ? URL.createObjectURL(file) : null,
        };
      } else {
        const dataObj = await fileToData(file, 8);
        stagedFile = {
          name: dataObj.name,
          data: dataObj.data,
          size: file.size,
          mime: file.type,
          isImage: isImg,
        };
      }
      updateComposerUi();
      inputEl.focus();
    } catch (e) { toast(e.message, 'err'); }
  }

  function uploadRawFileWithProgress(file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/messenger/upload');
      xhr.withCredentials = true;
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'file'));
      xhr.setRequestHeader('X-File-Mime', file.type || 'application/octet-stream');
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) onProgress(Math.round((ev.loaded / ev.total) * 100));
      };
      xhr.onload = () => {
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch { /* */ }
        if (xhr.status >= 200 && xhr.status < 300 && data?.upload_token) resolve(data);
        else reject(new Error(data?.error || 'بارگذاری فایل انجام نشد'));
      };
      xhr.onerror = () => reject(new Error('ارتباط هنگام ارسال فایل قطع شد'));
      xhr.onabort = () => reject(new Error('ارسال فایل لغو شد'));
      xhr.send(file);
    });
  }

  async function sendOrEdit() {
    const raw = inputEl.value;
    const body = raw.trim();
    if (sending) return;

    if (editingMsg) {
      if (!body) return;
      sending = true;
      sendRevision++;
      updateComposerUi();
      try {
        const updated = await put(`${apiBase}/messages/${editingMsg.id}`, { body });
        if (!alive()) return;
        editingMsg = null;
        inputEl.value = drafts.get(draftKey) || '';
        const nextList = messages.map((m) => (m.id === updated.id ? updated : m));
        if (isGroup && pinnedMessage && pinnedMessage.id === updated.id) {
          pinnedMessage = { ...pinnedMessage, body: updated.body };
          renderPinBar();
        }
        renderMessages(nextList);
        toast('پیام ویرایش شد', 'ok');
      } catch (e) {
        if (alive()) { connEl.textContent = `ویرایش انجام نشد: ${e.message}`; connEl.hidden = false; }
      } finally {
        sending = false;
        if (alive()) updateComposerUi();
      }
      return;
    }

    if (!body && !stagedFile) return;
    sending = true;
    sendRevision++;
    updateComposerUi();

    try {
      const payload = { body };
      if (replyTo) payload.reply_to_id = replyTo.id;
      if (stagedFile) {
        if (stagedFile.file) {
          const stEl = attachBar.querySelector('#tgAttachStatus');
          const up = await uploadRawFileWithProgress(stagedFile.file, (pct) => {
            if (stEl) stEl.textContent = `در حال بارگذاری… ${fa(pct)}٪`;
          });
          payload.upload_token = up.upload_token;
        } else {
          payload.file = { name: stagedFile.name, data: stagedFile.data };
        }
      }

      const sent = await post(`${apiBase}/messages`, payload);
      if (!alive()) {
        if (drafts.get(draftKey) === raw) drafts.delete(draftKey);
        return;
      }

      if (inputEl.value === raw) {
        inputEl.value = '';
        drafts.delete(draftKey);
      }
      if (stagedFile?.previewUrl) URL.revokeObjectURL(stagedFile.previewUrl);
      replyTo = null;
      stagedFile = null;
      fileInput.value = '';

      if (searchQuery) {
        searchQuery = '';
        searchOpen = false;
        searchBar.hidden = true;
        searchToggleBtn.classList.remove('is-on');
      }

      renderMessages([...messages.filter((m) => m.id !== sent.id), sent], { forceBottom: true });

      const lmSummary = {
        id: sent.id,
        sender_id: sent.sender_id,
        sender_name: sent.sender_name,
        body: sent.body,
        file_name: sent.file_name,
        file_mime: sent.file_mime,
        created_at: sent.created_at,
      };
      if (isGroup) {
        const g = curGroup();
        g.last_message = lmSummary;
        groups = [g, ...groups.filter((x) => x.id !== g.id)];
      } else {
        const p = curPeer();
        p.last_message = lmSummary;
        pvPeers = [p, ...pvPeers.filter((x) => x.id !== p.id)];
      }
      renderSidebar();
      connEl.hidden = true;
      $('#tgLive', el).textContent = 'پیام ارسال شد';
    } catch (e) {
      if (alive()) {
        connEl.textContent = `پیام ارسال نشد؛ متن شما حفظ شده است. ${e.message}`;
        connEl.hidden = false;
      }
    } finally {
      sending = false;
      if (alive()) updateComposerUi();
    }
  }

  // ---------- رویدادهای پنجره گفت‌وگو ----------
  $('#tgHeadInfoBtn', el).onclick = () => toggleInfo();
  infoToggleBtn.onclick = () => toggleInfo();
  muteToggleBtn.onclick = toggleMute;
  searchToggleBtn.onclick = () => toggleInChatSearch();
  $('#tgSearchClose', el).onclick = () => toggleInChatSearch(false);

  let searchDebounce;
  searchInput.oninput = (e) => {
    clearTimeout(searchDebounce);
    const val = e.target.value.trim();
    searchDebounce = setTimeout(() => {
      searchQuery = val;
      if (!val) searchStatus.textContent = '';
      loadThread(true).catch(() => {});
    }, 260);
  };

  $('#tgPinJump', el).onclick = () => { if (pinnedMessage) scrollToMessage(pinnedMessage.id); };
  unpinBtn.onclick = async () => {
    try {
      await post(`/api/groups/${activeId}/pin`, { message_id: null });
      pinnedMessage = null;
      renderPinBar();
      toast('سنجاق پیام برداشته شد', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };

  jumpBtn.onclick = () => {
    streamEl.scrollTo({ top: streamEl.scrollHeight, behavior: 'smooth' });
    jumpBtn.hidden = true;
    newArrivals = 0;
    jumpCountEl.hidden = true;
  };

  streamEl.onscroll = () => {
    const dist = streamEl.scrollHeight - streamEl.scrollTop - streamEl.clientHeight;
    if (dist < 85) {
      jumpBtn.hidden = true;
      newArrivals = 0;
      jumpCountEl.hidden = true;
    } else if (dist > 340) {
      jumpBtn.hidden = false;
    }
  };

  inputEl.oninput = updateComposerUi;
  inputEl.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && !matchMedia('(pointer: coarse)').matches) {
      e.preventDefault();
      sendOrEdit();
    }
  };
  inputEl.addEventListener('paste', (e) => {
    const item = [...(e.clipboardData?.items || [])].find((it) => it.type.startsWith('image/'));
    if (item) {
      const f = item.getAsFile();
      if (f) { e.preventDefault(); handleFileSelect(f); }
    }
  });

  $('#tgAttachBtn', el).onclick = () => fileInput.click();
  fileInput.onchange = () => { if (fileInput.files?.[0]) handleFileSelect(fileInput.files[0]); };
  $('#tgModeCancel', el).onclick = clearComposeMode;

  emojiBtn.onclick = (e) => {
    e.stopPropagation();
    emojiPop.hidden = !emojiPop.hidden;
    emojiBtn.setAttribute('aria-expanded', String(!emojiPop.hidden));
  };

  composeForm.onsubmit = (e) => { e.preventDefault(); sendOrEdit(); };

  el.addEventListener('click', async (e) => {
    if (!emojiPop.hidden && !e.target.closest('#tgEmojiPop') && !e.target.closest('#tgEmojiBtn')) {
      emojiPop.hidden = true;
      emojiBtn.setAttribute('aria-expanded', 'false');
    }

    const pickEm = e.target.closest('[data-pick-emoji]');
    if (pickEm) {
      const em = pickEm.dataset.pickEmoji;
      inputEl.setRangeText(em, inputEl.selectionStart, inputEl.selectionEnd, 'end');
      inputEl.value = inputEl.value.slice(0, 4000);
      updateComposerUi();
      inputEl.focus();
      return;
    }

    if (e.target.closest('#tgLoadMore')) { loadOlderMessages(); return; }
    if (e.target.closest('#tgInfoClose')) { toggleInfo(false); return; }
    if (e.target.closest('#tgInfoMute')) { toggleMute(); return; }
    if (e.target.closest('#tgInfoAdminsOnly')) { toggleAdminsOnly(); return; }
    if (e.target.closest('#tgInfoEdit')) { openEditGroupModal(); return; }
    if (e.target.closest('#tgInfoMembersEdit')) { openEditMembersModal(); return; }
    if (e.target.closest('#tgInfoDelete')) {
      const ok = await confirmBox('آیا از حذف کامل این گروه و تمام پیام‌های آن مطمئن هستید؟', 'حذف گروه');
      if (ok) {
        try {
          await del(`/api/groups/${activeId}`);
          toast('گروه حذف شد', 'ok');
          location.hash = '#/messages';
        } catch (err) { toast(err.message, 'err'); }
      }
      return;
    }

    const openPv = e.target.closest('[data-open-pv]');
    if (openPv) { location.hash = `#/messages/pv-${openPv.dataset.openPv}`; return; }

    const imgBtn = e.target.closest('[data-open-img]');
    if (imgBtn) { openLightbox(imgBtn.dataset.openImg, imgBtn.dataset.imgName); return; }

    const jumpTarget = e.target.closest('[data-jump-msg]');
    if (jumpTarget) { scrollToMessage(Number(jumpTarget.dataset.jumpMsg)); return; }

    const reactBtn = e.target.closest('[data-react-msg]');
    if (reactBtn) {
      const mid = Number(reactBtn.dataset.reactMsg);
      const emoji = reactBtn.dataset.reactEmoji;
      try {
        const res = await post(`${apiBase}/messages/${mid}/react`, { emoji });
        if (!alive()) return;
        renderMessages(messages.map((m) => (m.id === mid ? { ...m, reactions: res.reactions } : m)));
      } catch (err) { toast(err.message, 'err'); }
      return;
    }

    const repBtn = e.target.closest('[data-act-reply]');
    if (repBtn) {
      const t = messages.find((m) => m.id === Number(repBtn.dataset.actReply));
      if (t) {
        editingMsg = null;
        replyTo = { id: t.id, sender_name: t.sender_name, body: t.body, file_name: t.file_name, file_mime: t.file_mime };
        updateComposerUi();
        inputEl.focus();
      }
      return;
    }

    const cpBtn = e.target.closest('[data-act-copy]');
    if (cpBtn) {
      const t = messages.find((m) => m.id === Number(cpBtn.dataset.actCopy));
      if (t?.body) {
        try { await navigator.clipboard.writeText(t.body); toast('متن پیام کپی شد', 'ok'); }
        catch { toast('کپی متن در این مرورگر مجاز نیست', 'err'); }
      }
      return;
    }

    const pinBtn = e.target.closest('[data-act-pin]');
    if (pinBtn && isGroup) {
      const mid = Number(pinBtn.dataset.actPin);
      const unpin = pinnedMessage && Number(pinnedMessage.id) === mid;
      try {
        const res = await post(`/api/groups/${activeId}/pin`, { message_id: unpin ? null : mid });
        pinnedMessage = res.pinned_message || null;
        renderPinBar();
        toast(unpin ? 'سنجاق پیام برداشته شد' : 'پیام در بالای گروه سنجاق شد', 'ok');
      } catch (err) { toast(err.message, 'err'); }
      return;
    }

    const edBtn = e.target.closest('[data-act-edit]');
    if (edBtn) {
      const t = messages.find((m) => m.id === Number(edBtn.dataset.actEdit));
      if (t) {
        replyTo = null;
        editingMsg = { id: t.id, body: t.body };
        inputEl.value = t.body;
        updateComposerUi();
        inputEl.focus();
        inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
      }
      return;
    }

    const delBtn = e.target.closest('[data-act-del]');
    if (delBtn) {
      const mid = Number(delBtn.dataset.actDel);
      const ok = await confirmBox('این پیام برای همه حذف شود؟', 'حذف پیام');
      if (!ok) return;
      try {
        const res = await del(`${apiBase}/messages/${mid}`);
        if (!alive()) return;
        if (res.unpinned) { pinnedMessage = null; renderPinBar(); }
        renderMessages(messages.filter((m) => m.id !== mid));
        toast('پیام حذف شد', 'ok');
      } catch (err) { toast(err.message, 'err'); }
      return;
    }

    if (e.target.closest('a')) return;
    const bubble = e.target.closest('.tg-bubble');
    if (bubble) {
      const row = bubble.closest('.tg-msg-row');
      const mid = Number(row?.dataset.msgId);
      if (mid) {
        selectedMsgId = selectedMsgId === mid ? null : mid;
        innerEl.querySelectorAll('.tg-msg-row.is-selected').forEach((n) => n.classList.remove('is-selected'));
        if (selectedMsgId) row.classList.add('is-selected');
      }
    }
  });

  infoEl.addEventListener('input', (e) => {
    if (e.target.id === 'tgMemberSearch') {
      memberFilter = norm(e.target.value);
      const pos = e.target.selectionStart;
      renderGroupInfoPanel();
      const nextInp = $('#tgMemberSearch', infoEl);
      if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
    }
  });

  try {
    await loadThread(true);
  } catch (e) {
    if (alive()) {
      connEl.textContent = 'دریافت پیام‌ها ممکن نشد؛ اتصال دوباره بررسی می‌شود.';
      connEl.hidden = false;
    }
  }
  if (!alive()) return;

  async function refresh() {
    if (!alive()) return;
    if (!document.hidden && !sending && !refreshing && !searchQuery) {
      refreshing = true;
      try {
        await loadThread(false);
        await syncLists();
        if (alive()) updateHeaderUi();
      } catch {
        if (alive()) {
          connEl.textContent = 'ارتباط با سرور قطع شده است؛ در حال تلاش مجدد…';
          connEl.hidden = false;
        }
      } finally {
        refreshing = false;
      }
    }
    if (alive()) timer = setTimeout(refresh, 4500);
  }
  timer = setTimeout(refresh, 4500);
}
