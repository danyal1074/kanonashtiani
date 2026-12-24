import { api, toast } from './core.js';

const CAT_LABELS = {
  bug: 'خطای فنی / باگ',
  ui: 'مشکل ظاهری / نمایش',
  access: 'دسترسی و ورود',
  question: 'سؤال و راهنمایی',
  other: 'سایر موارد'
};

const STATUS_MAP = {
  open: { label: 'در انتظار بررسی', cls: 'background:#fef3c7;color:#92400e;border:1px solid #fde68a' },
  in_progress: { label: 'در حال پیگیری', cls: 'background:#dbeafe;color:#1e40af;border:1px solid #bfdbfe' },
  resolved: { label: 'حل‌شده', cls: 'background:#dcfce7;color:#166534;border:1px solid #bbf7d0' }
};

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectStyles() {
  if (document.getElementById('roshd-support-styles')) return;
  const st = document.createElement('style');
  st.id = 'roshd-support-styles';
  st.textContent = `
    #roshd-support-fab {
      position: fixed;
      right: 20px;
      bottom: 84px;
      width: 58px;
      height: 58px;
      border-radius: 9999px;
      border: 2px solid rgba(255, 255, 255, 0.85);
      background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 55%, #0ea5e9 100%);
      color: #fff;
      box-shadow: 0 10px 25px rgba(37, 99, 235, 0.4), 0 4px 10px rgba(0, 0, 0, 0.14);
      cursor: pointer;
      z-index: 9990;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.22s ease, box-shadow 0.22s ease;
      animation: rs-float 3.2s ease-in-out infinite;
    }
    #roshd-support-fab::before {
      content: '';
      position: absolute;
      inset: -4px;
      border-radius: 9999px;
      border: 2px solid rgba(37, 99, 235, 0.55);
      animation: rs-pulse-ring 2.2s cubic-bezier(0.22, 1, 0.36, 1) infinite;
      pointer-events: none;
    }
    #roshd-support-fab::after {
      content: '';
      position: absolute;
      top: 3px;
      right: 3px;
      width: 11px;
      height: 11px;
      border-radius: 9999px;
      background: #22c55e;
      border: 2px solid #fff;
      box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.35);
    }
    @keyframes rs-pulse-ring {
      0% { transform: scale(0.95); opacity: 0.85; }
      70% { transform: scale(1.38); opacity: 0; }
      100% { transform: scale(1.38); opacity: 0; }
    }
    @keyframes rs-float {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-5px); }
    }
    #roshd-support-fab:hover {
      transform: translateY(-2px) scale(1.04);
      box-shadow: 0 14px 30px rgba(37, 99, 235, 0.45);
    }
    #roshd-support-fab:active {
      transform: scale(0.96);
    }
    @media (min-width: 768px) {
      #roshd-support-fab {
        right: 24px;
        bottom: 24px;
      }
    }
    #roshd-support-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.52);
      backdrop-filter: blur(3px);
      z-index: 9995;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    #roshd-support-backdrop.open {
      display: flex;
    }
    #roshd-support-modal {
      width: 100%;
      max-width: 480px;
      max-height: 88vh;
      overflow-y: auto;
      background: #fff;
      color: #0f172a;
      border-radius: 18px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
      padding: 20px;
      direction: rtl;
      font-family: inherit;
    }
    .rs-tabs {
      display: flex;
      gap: 8px;
      margin: 12px 0 16px;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 10px;
    }
    .rs-tab {
      flex: 1;
      padding: 8px 12px;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      color: #475569;
      font-weight: 600;
      font-size: 13px;
      cursor: pointer;
    }
    .rs-tab.active {
      background: #eff6ff;
      color: #1d4ed8;
      border-color: #93c5fd;
    }
    .rs-field {
      margin-bottom: 12px;
    }
    .rs-field label {
      display: block;
      font-size: 12.5px;
      font-weight: 600;
      color: #334155;
      margin-bottom: 5px;
    }
    .rs-field input, .rs-field select, .rs-field textarea {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 9px 12px;
      font-size: 13.5px;
      font-family: inherit;
      background: #fff;
      color: #0f172a;
    }
    .rs-field textarea {
      min-height: 96px;
      resize: vertical;
    }
    .rs-btn-primary {
      width: 100%;
      padding: 10px 16px;
      border: none;
      border-radius: 10px;
      background: #2563eb;
      color: #fff;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }
    .rs-btn-primary:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .rs-ticket-card {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 10px;
      background: #f8fafc;
    }
  `;
  document.head.appendChild(st);
}

export function initSupportWidget() {
  injectStyles();
  if (document.getElementById('roshd-support-fab')) return;

  const fab = document.createElement('button');
  fab.id = 'roshd-support-fab';
  fab.type = 'button';
  fab.title = 'پشتیبانی آنلاین';
  fab.setAttribute('aria-label', 'پشتیبانی آنلاین');
  fab.innerHTML = `
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 18v-6a9 9 0 0 1 18 0v6"/>
      <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>
    </svg>
  `;

  const backdrop = document.createElement('div');
  backdrop.id = 'roshd-support-backdrop';
  backdrop.innerHTML = `
    <div id="roshd-support-modal" role="dialog" aria-modal="true" aria-label="پشتیبانی آنلاین">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div>
          <div style="font-size:16px;font-weight:800;color:#0f172a;">پشتیبانی آنلاین سامانه</div>
          <div style="font-size:12px;color:#64748b;margin-top:2px;">در هر بخش مشکلی دیدید، همین‌جا اطلاع دهید</div>
        </div>
        <button type="button" id="rs-close-btn" style="border:none;background:#f1f5f9;color:#475569;width:32px;height:32px;border-radius:8px;cursor:pointer;font-size:16px;">✕</button>
      </div>
      <div class="rs-tabs">
        <button type="button" class="rs-tab active" data-tab="new">ثبت مشکل جدید</button>
        <button type="button" class="rs-tab" data-tab="list">پیگیری پیام‌های من</button>
      </div>
      <div id="rs-pane-new">
        <div class="rs-field">
          <label>بخش فعلی (ثبت خودکار)</label>
          <input type="text" id="rs-page-ctx" readonly style="background:#f1f5f9;color:#475569;font-size:12px;">
        </div>
        <div class="rs-field">
          <label>دسته‌بندی</label>
          <select id="rs-cat">
            <option value="bug">خطای فنی / باگ</option>
            <option value="ui">مشکل ظاهری / نمایش</option>
            <option value="access">دسترسی و ورود</option>
            <option value="question">سؤال و راهنمایی</option>
            <option value="other">سایر موارد</option>
          </select>
        </div>
        <div class="rs-field">
          <label>عنوان مشکل *</label>
          <input type="text" id="rs-title" maxlength="160" placeholder="مثلاً: دکمه ارسال تکلیف کار نمی‌کند">
        </div>
        <div class="rs-field">
          <label>توضیحات کامل *</label>
          <textarea id="rs-desc" maxlength="2000" placeholder="لطفاً توضیح دهید چه اتفاقی افتاد و چه خطایی دیدید..."></textarea>
        </div>
        <button type="button" class="rs-btn-primary" id="rs-submit-btn">ارسال به پشتیبانی</button>
      </div>
      <div id="rs-pane-list" style="display:none;">
        <div id="rs-tickets-box" style="font-size:13px;color:#64748b;">در حال بارگذاری...</div>
      </div>
    </div>
  `;

  document.body.appendChild(fab);
  document.body.appendChild(backdrop);

  const closeModal = () => backdrop.classList.remove('open');
  const openModal = () => {
    const ctxInput = document.getElementById('rs-page-ctx');
    if (ctxInput) ctxInput.value = `${document.title || 'پنل'} (${location.hash || '#/'})`;
    backdrop.classList.add('open');
  };

  fab.addEventListener('click', openModal);
  document.getElementById('rs-close-btn').addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  const tabs = backdrop.querySelectorAll('.rs-tab');
  const paneNew = document.getElementById('rs-pane-new');
  const paneList = document.getElementById('rs-pane-list');

  async function loadMyTickets() {
    const box = document.getElementById('rs-tickets-box');
    box.innerHTML = 'در حال بارگذاری...';
    try {
      const data = await api('/api/support/my-tickets');
      const items = data.items || [];
      if (!items.length) {
        box.innerHTML = '<div style="text-align:center;padding:24px 0;color:#64748b;">هنوز پیامی ثبت نکرده‌اید.</div>';
        return;
      }
      box.innerHTML = items.map((t) => {
        const st = STATUS_MAP[t.status] || STATUS_MAP.open;
        return `
          <div class="rs-ticket-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
              <strong style="font-size:13.5px;color:#0f172a;">#${t.id} — ${esc(t.title)}</strong>
              <span style="font-size:11px;padding:2px 8px;border-radius:999px;white-space:nowrap;${st.cls}">${st.label}</span>
            </div>
            <div style="font-size:12.5px;color:#334155;white-space:pre-wrap;margin-bottom:6px;">${esc(t.description)}</div>
            <div style="font-size:11px;color:#64748b;">${esc(CAT_LABELS[t.category] || t.category)}${t.page_title || t.page_url ? ` • از صفحه: ${esc(t.page_title || '')} ${t.page_url ? `(${esc(t.page_url)})` : ''}` : ''}</div>
            ${t.admin_note ? `<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe;font-size:12px;color:#1e3a8a;"><strong>پاسخ پشتیبانی:</strong> ${esc(t.admin_note)}</div>` : ''}
          </div>
        `;
      }).join('');
    } catch (e) {
      box.innerHTML = `<div style="color:#dc2626;">خطا در دریافت لیست: ${esc(e.message)}</div>`;
    }
  }

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabs.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      paneNew.style.display = tab === 'new' ? 'block' : 'none';
      paneList.style.display = tab === 'list' ? 'block' : 'none';
      if (tab === 'list') loadMyTickets();
    });
  });

  document.getElementById('rs-submit-btn').addEventListener('click', async () => {
    const btn = document.getElementById('rs-submit-btn');
    const title = document.getElementById('rs-title').value.trim();
    const description = document.getElementById('rs-desc').value.trim();
    const category = document.getElementById('rs-cat').value;
    if (title.length < 3) return toast('عنوان مشکل را حداقل با ۳ کاراکتر وارد کنید', 'error');
    if (description.length < 5) return toast('توضیحات مشکل را حداقل با ۵ کاراکتر وارد کنید', 'error');
    btn.disabled = true;
    try {
      await api('/api/support/tickets', {
        method: 'POST',
        body: {
          title,
          description,
          category,
          page_url: location.hash || location.pathname,
          page_title: document.title || ''
        }
      });
      toast('پیام شما با موفقیت به پشتیبانی ارسال شد', 'success');
      document.getElementById('rs-title').value = '';
      document.getElementById('rs-desc').value = '';
      tabs[1].click();
    } catch (e) {
      toast(e.message || 'خطا در ارسال پیام', 'error');
    } finally {
      btn.disabled = false;
    }
  });
}
