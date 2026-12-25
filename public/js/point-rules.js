// صفحهٔ مدیریت و ویرایش جدول امتیازهای مثبت، منفی و آزمون برپا (مشترک مدیر سامانه و مدیر کانون)
import { api, put, post, esc, fa, $, $$, toast, setHead, confirmBox, icon, jdate } from './core.js';

const GROUP_STYLE = {
  positive: { accent: '#0f766e', bg: '#f0fdfa', border: '#99f6e4', badge: 'مثبت (+)' },
  barpa: { accent: '#b45309', bg: '#fffbeb', border: '#fde68a', badge: 'آزمون برپا' },
  negative: { accent: '#b91c1c', bg: '#fef2f2', border: '#fecaca', badge: 'منفی (−)' },
  rewards: { accent: '#4338ca', bg: '#eef2ff', border: '#c7d2fe', badge: 'تبدیل امتیاز' },
};

export async function pointRulesView(el, { isAdmin = false } = {}) {
  const baseApi = isAdmin ? '/api/admin/point-rules' : '/api/manager/point-rules';
  let selectedCenterId = null;

  async function load() {
    const qs = isAdmin && selectedCenterId ? `?center_id=${selectedCenterId}` : '';
    const data = await api(`${baseApi}${qs}`);
    selectedCenterId = data.center_id;
    render(data);
  }

  function render(data) {
    const { rules, defaults, schema, updated_at, updated_by_name, barpa_stats: bs = {}, centers = [] } = data;
    const headSub = updated_at
      ? `آخرین ویرایش: ${jdate(updated_at)}${updated_by_name ? ` توسط ${updated_by_name}` : ''}`
      : 'تنظیم دستی امتیاز فعالیت‌ها، جریمه‌ها و پاداش رتبه‌های آزمون برپا';

    setHead(
      'تنظیمات امتیازها و برپا',
      headSub,
      `<div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn sm ghost" id="prResetBtn" type="button">بازگشت به پیش‌فرض</button>
        <button class="btn sm primary" id="prSaveTopBtn" type="button">${icon('check', { size: 15 })} ذخیرهٔ تغییرات</button>
      </div>`
    );

    const centerPicker = isAdmin && centers.length > 1
      ? `<div class="card" style="padding:12px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <b>انتخاب کانون:</b>
          <select class="input" id="prCenterSelect" style="max-width:300px">
            ${centers.map((c) => `<option value="${c.id}" ${c.id === selectedCenterId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>`
      : '';

    const barpaSummaryHtml = `
      <div style="margin-top:12px;padding:12px 14px;border-radius:12px;background:#fff;border:1px dashed #f59e0b;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between">
        <div style="font-size:13px;line-height:1.8;color:#78350f">
          <b>آمار کارنامه‌های برپای ثبت‌شده:</b>
          ${fa(bs.total_reports || 0)} کارنامه
          • تک‌رقمی کشوری (۱ تا ۹): <b>${fa(bs.country_1_9 || 0)}</b>
          • کشوری ۱۰ تا ۵۰: <b>${fa(bs.country_10_50 || 0)}</b>
          • کشوری ۵۱ تا ۱۰۰: <b>${fa(bs.country_51_100 || 0)}</b>
          • رتبه ۱ پایه کانون: <b>${fa(bs.center_1 || 0)}</b>
          • رتبه ۲ تا ۳ پایه کانون: <b>${fa(bs.center_2_3 || 0)}</b>
        </div>
        <button class="btn sm" id="prSyncBarpaBtn" type="button" style="background:#d97706;color:#fff;border:none">
          ${icon('trophy', { size: 15 })} ذخیره و اعمال امتیاز برپا روی کارنامه‌های موجود
        </button>
      </div>
      <div id="prBarpaResult" style="margin-top:10px"></div>
    `;

    const autoPenToggleHtml = `
      <label style="margin-top:12px;padding:12px 14px;border-radius:12px;background:#fff;border:1px solid #fecaca;display:flex;align-items:center;gap:10px;cursor:pointer">
        <input type="checkbox" id="prAutoPenalties" ${rules.auto_penalties_enabled ? 'checked' : ''} style="width:18px;height:18px;accent-color:#b91c1c">
        <div>
          <b style="color:#991b1b">فعال‌سازی جریمه‌های خودکار زمان‌بندی‌شده</b>
          <div style="font-size:12px;color:#64748b;margin-top:2px">در صورت فعال بودن، ۴ جریمهٔ خودکار (تکلیف دیرشده، مطالعه کم، برنامه مطالعه هفتگی و حق عضویت عقب‌افتاده) به‌صورت دوره‌ای اعمال می‌شوند.</div>
        </div>
      </label>
    `;

    const sectionsHtml = schema.map((sec) => {
      const st = GROUP_STYLE[sec.group] || GROUP_STYLE.positive;
      const rowsHtml = sec.items.map((it) => {
        const val = rules[it.key] ?? defaults[it.key] ?? 0;
        const unit = it.kind === 'mult' ? 'برابر' : 'امتیاز';
        const signHint = it.kind === 'neg' ? 'منفی (یا ۰)' : (it.kind === 'mult' ? 'ضریب' : 'مثبت');
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;background:#fff;border-radius:12px;border:1px solid #e2e8f0;flex-wrap:wrap">
            <div style="flex:1;min-width:220px">
              <div style="font-weight:700;font-size:14px;color:#0f172a">${esc(it.label)}</div>
              <div style="font-size:12px;color:#64748b;margin-top:2px">${esc(it.hint || '')}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <span style="font-size:11px;color:#64748b">${signHint}</span>
              <input
                type="number"
                class="input pr-input"
                data-key="${esc(it.key)}"
                data-kind="${esc(it.kind)}"
                min="${it.min}"
                max="${it.max}"
                step="1"
                value="${val}"
                style="width:96px;text-align:center;font-weight:800;direction:ltr"
              >
              <span style="font-size:12px;color:#475569;min-width:44px">${unit}</span>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="card" style="background:${st.bg};border:1px solid ${st.border};padding:16px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px">
            <div>
              <h3 style="margin:0;font-size:16px;color:${st.accent}">${esc(sec.title)}</h3>
              <div style="font-size:12.5px;color:#475569;margin-top:3px">${esc(sec.subtitle)}</div>
            </div>
            <span class="badge" style="background:${st.accent};color:#fff">${st.badge}</span>
          </div>
          <div class="stack" style="gap:8px">${rowsHtml}</div>
          ${sec.group === 'barpa' ? barpaSummaryHtml : ''}
          ${sec.group === 'negative' ? autoPenToggleHtml : ''}
        </div>
      `;
    }).join('');

    el.innerHTML = `
      <div class="stack" style="gap:14px">
        ${centerPicker}
        <div class="card" style="padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;font-size:13px;color:#334155;line-height:1.8">
          <b>راهنما:</b> هر تغییری که ذخیره کنید از همان لحظه برای فعالیت‌های جدید دانش‌آموزان اعمال می‌شود. برای <b>آزمون برپا</b> می‌توانید پس از ذخیره، دکمهٔ «اعمال امتیاز برپا روی کارنامه‌های موجود» را بزنید تا امتیاز تمام کارنامه‌های قبلی نیز فوراً به‌روزرسانی شود.
        </div>
        <form id="prForm" class="stack" style="gap:14px">
          ${sectionsHtml}
          <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap">
            <button class="btn primary" type="submit" id="prSaveBtn">${icon('check', { size: 16 })} ذخیرهٔ تنظیمات امتیازها</button>
          </div>
        </form>
      </div>
    `;

    const collectPayload = () => {
      const out = {};
      $$('.pr-input', el).forEach((inp) => {
        let v = Math.round(Number(inp.value || 0));
        if (inp.dataset.kind === 'neg') v = -Math.abs(v);
        out[inp.dataset.key] = v;
      });
      out.auto_penalties_enabled = Boolean($('#prAutoPenalties', el)?.checked);
      return out;
    };

    const doSave = async (silent = false) => {
      const rulesPayload = collectPayload();
      const body = isAdmin ? { center_id: selectedCenterId, rules: rulesPayload } : rulesPayload;
      const res = await put(baseApi, body);
      if (!silent) toast('تنظیمات امتیازها با موفقیت ذخیره شد', 'ok');
      render(res);
      return res;
    };

    $('#prForm', el).onsubmit = async (ev) => {
      ev.preventDefault();
      try { await doSave(false); } catch (e) { toast(e.message || 'خطا در ذخیره', 'err'); }
    };
    const topBtn = $('#prSaveTopBtn');
    if (topBtn) topBtn.onclick = () => $('#prForm', el)?.requestSubmit();

    const resetBtn = $('#prResetBtn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        $$('.pr-input', el).forEach((inp) => {
          const k = inp.dataset.key;
          if (defaults[k] !== undefined) inp.value = defaults[k];
        });
        const chk = $('#prAutoPenalties', el);
        if (chk) chk.checked = Boolean(defaults.auto_penalties_enabled);
        toast('مقادیر پیش‌فرض در فرم قرار گرفت؛ برای نهایی شدن «ذخیره» را بزنید', 'ok');
      };
    }

    const sel = $('#prCenterSelect', el);
    if (sel) {
      sel.onchange = () => {
        selectedCenterId = Number(sel.value);
        load().catch((e) => toast(e.message || 'خطا در بارگذاری', 'err'));
      };
    }

    const syncBtn = $('#prSyncBarpaBtn', el);
    if (syncBtn) {
      syncBtn.onclick = async () => {
        const ok = await confirmBox(
          'ابتدا تغییرات فعلی ذخیره شده و سپس امتیاز آزمون برپا برای تمام کارنامه‌های ثبت‌شده مطابق جدول جدید محاسبه و اعمال می‌شود. ادامه می‌دهید؟',
          'اعمال امتیاز آزمون برپا'
        );
        if (!ok) return;
        syncBtn.disabled = true;
        try {
          await doSave(true);
          const syncRes = await post(`${baseApi}/sync-barpa`, isAdmin ? { center_id: selectedCenterId } : {});
          toast(`امتیاز برپا برای ${fa(syncRes.awarded_count || 0)} کارنامه (مجموع ${fa(syncRes.total_points || 0)} امتیاز) اعمال شد`, 'ok');
          const box = $('#prBarpaResult', el);
          if (box && Array.isArray(syncRes.top_awards) && syncRes.top_awards.length) {
            box.innerHTML = `
              <div style="background:#fff;border:1px solid #fde68a;border-radius:12px;padding:12px">
                <div style="font-weight:700;color:#92400e;margin-bottom:8px">برترین امتیازهای اعمال‌شدهٔ برپا (${fa(syncRes.awarded_count)} کارنامه / مجموع ${fa(syncRes.total_points)} امتیاز):</div>
                <div class="stack" style="gap:6px">
                  ${syncRes.top_awards.map((t) => `
                    <div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:6px 8px;background:#fffbeb;border-radius:8px;flex-wrap:wrap">
                      <span><b>${esc(t.student_name)}</b> — ${esc(t.exam_title)} (کشوری: ${t.rank_all ? fa(t.rank_all) : '—'} | کانون: ${t.rank_center ? fa(t.rank_center) : '—'})</span>
                      <b style="color:#0f766e">+${fa(t.points)} امتیاز</b>
                    </div>
                  `).join('')}
                </div>
              </div>
            `;
          }
        } catch (e) {
          toast(e.message || 'خطا در اعمال امتیاز برپا', 'err');
        } finally {
          syncBtn.disabled = false;
        }
      };
    }
  }

  await load();
}
