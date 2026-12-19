import { setHead, icon } from './core.js';

export async function nazarSurveysView(el) {
  setHead('نظرسنجی‌ها و فرم‌ساز کانون', 'ساخت نظرسنجی پُرس‌لاینی، مشاهده لینک‌ها و داشبورد آمار');
  el.innerHTML = `
    <div class="stack" style="gap:12px">
      <div class="card" style="padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div class="row" style="gap:10px;align-items:center">
          <span class="ib">${icon('clipboard', { size: 18 })}</span>
          <div>
            <b class="small">سامانه نظرسنجی اختصاصی کانون</b>
            <div class="tiny muted" style="font-family:monospace;direction:ltr;text-align:right">nazar.kanonashtiani.ir</div>
          </div>
        </div>
        <div class="row wrap" style="gap:8px">
          <a class="btn ghost sm" href="https://nazar.kanonashtiani.ir" target="_blank" rel="noopener">صفحه عمومی</a>
          <a class="btn sm" href="https://nazar.kanonashtiani.ir/admin" target="_blank" rel="noopener">باز کردن تمام‌صفحه</a>
        </div>
      </div>
      <iframe
        src="https://nazar.kanonashtiani.ir/admin?embed=1"
        title="پنل مدیریت نظرسنجی‌ها"
        style="width:100%;height:calc(100dvh - 210px);min-height:640px;border:1px solid var(--line,#e2e8f0);border-radius:18px;background:#f4f7f6;display:block"
        loading="lazy"
      ></iframe>
    </div>
  `;
}
