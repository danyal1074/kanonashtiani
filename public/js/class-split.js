// تقسیم دانش‌آموزان بین دو کلاس هم‌پایه — مشترک بین پنل معلم و مدیر
// همهٔ کارکنان کانون (معلم/مدیر/ادمین) به این امکان دسترسی دارند.
import { api, post, esc, fa, gradeName, icon, empty, setHead, on, $, busy, confirmBox, toast } from './core.js';

export async function classSplitView(el) {
  const d = await api('/api/classes');
  const all = (d.classes || []).slice();
  const byGrade = new Map();
  const rebuild = () => {
    byGrade.clear();
    for (const c of all) {
      const g = Number(c.grade);
      if (!byGrade.has(g)) byGrade.set(g, []);
      byGrade.get(g).push(c);
    }
  };
  rebuild();
  const grades = [...byGrade.entries()].filter(([, list]) => list.length > 1).map(([g]) => g);
  setHead('تقسیم دانش‌آموزان', 'انتقال ساده بین دو کلاس هم‌پایه', '<a class="btn ghost sm" href="#/classes">→ کلاس‌های من</a>');
  if (!grades.length) {
    el.innerHTML = `<div class="card">${empty('users', 'برای تقسیم، باید دو کلاس در یک پایه داشته باشید.')}</div>`;
    return;
  }
  let grade = grades[0];
  let state = { fromId: byGrade.get(grade)[0].id, toId: byGrade.get(grade)[1].id, students: [], picked: new Set() };

  const render = () => {
    const list = byGrade.get(grade);
    const from = list.find((c) => c.id === state.fromId) || list[0];
    const to = list.find((c) => c.id === state.toId) || list[1];
    const picked = state.students.filter((s) => state.picked.has(s.id)).length;
    el.innerHTML = `<div class="stack" style="gap:14px">
      <div class="card"><div class="row wrap" style="gap:12px;align-items:flex-end">
        <div class="field" style="min-width:150px"><label>پایه</label><select class="input" id="csGrade">${grades.map((g) => `<option value="${g}" ${g === grade ? 'selected' : ''}>${gradeName(g)}</option>`).join('')}</select></div>
        <div class="field" style="min-width:220px"><label>از کلاس</label><select class="input" id="csFrom">${list.map((c) => `<option value="${c.id}" ${c.id === from.id ? 'selected' : ''}>${esc(c.name)} (${fa(c.students)} نفر)</option>`).join('')}</select></div>
        <div class="field" style="min-width:220px"><label>به کلاس</label><select class="input" id="csTo">${list.filter((c) => c.id !== from.id).map((c) => `<option value="${c.id}" ${c.id === to.id ? 'selected' : ''}>${esc(c.name)} (${fa(c.students)} نفر)</option>`).join('')}</select></div>
      </div></div>
      <div class="card"><div class="row between wrap" style="gap:8px;margin-bottom:8px">
        <div class="card-title" style="margin:0">${icon('users', { size: 18 })} دانش‌آموزان «${esc(from.name)}» (${fa(state.students.length)})</div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn sm ghost" type="button" data-pick="all">همه</button>
          <button class="btn sm ghost" type="button" data-pick="half">نصف</button>
          <button class="btn sm ghost" type="button" data-pick="odd">یکی در میان</button>
          <button class="btn sm ghost" type="button" data-pick="none">هیچ‌کدام</button>
        </div>
      </div>
      ${state.students.length ? `<div class="stack" style="gap:2px">${state.students.map((s, i) => `<label class="row" style="gap:8px;padding:7px 4px;border-bottom:1px solid var(--line);cursor:pointer">
        <input type="checkbox" data-ck="${s.id}" ${state.picked.has(s.id) ? 'checked' : ''}>
        <span class="grow">${esc(s.full_name)}</span><span class="tiny muted">${fa(i + 1)}</span></label>`).join('')}</div>`
          : `<p class="muted small" style="margin:0">دانش‌آموزی در این کلاس نیست.</p>`}
      </div>
      <div class="card"><div class="row between wrap" style="gap:10px">
        <div class="small">انتخاب‌شده: <b id="csCount">${fa(picked)}</b> نفر ← انتقال به <b>${esc(to.name)}</b></div>
        <button class="btn green" id="csMove" type="button" ${picked ? '' : 'disabled'}>${icon('send', { size: 16 })} انتقال</button>
      </div></div></div>`;
  };

  const load = async () => {
    const r = await api(`/api/teacher/classes/${state.fromId}/students`);
    state.students = r.students || [];
    state.picked = new Set([...state.picked].filter((id) => state.students.some((s) => s.id === id)));
    render();
  };

  render();
  await load();

  on(el, 'change', '#csGrade', async (e, t) => {
    grade = Number(t.value);
    const list = byGrade.get(grade);
    state = { fromId: list[0].id, toId: list[1].id, students: [], picked: new Set() };
    await load();
  });
  on(el, 'change', '#csFrom', async (e, t) => {
    state.fromId = Number(t.value);
    const list = byGrade.get(grade);
    state.toId = list.find((c) => c.id !== state.fromId)?.id;
    state.picked = new Set();
    await load();
  });
  on(el, 'change', '#csTo', (e, t) => { state.toId = Number(t.value); render(); });
  on(el, 'change', '[data-ck]', (e, t) => {
    const id = Number(t.dataset.ck);
    if (t.checked) state.picked.add(id); else state.picked.delete(id);
    const n = state.students.filter((s) => state.picked.has(s.id)).length;
    const cnt = $('#csCount', el); if (cnt) cnt.textContent = fa(n);
    const btn = $('#csMove', el); if (btn) btn.disabled = !n;
  });
  on(el, 'click', '[data-pick]', (e, b) => {
    const mode = b.dataset.pick;
    const ids = state.students.map((s) => s.id);
    if (mode === 'all') state.picked = new Set(ids);
    else if (mode === 'none') state.picked = new Set();
    else if (mode === 'half') state.picked = new Set(ids.slice(0, Math.ceil(ids.length / 2)));
    else if (mode === 'odd') state.picked = new Set(ids.filter((_, i) => i % 2 === 0));
    render();
  });
  on(el, 'click', '#csMove', async (e, btn) => {
    const list = byGrade.get(grade);
    const from = list.find((c) => c.id === state.fromId);
    const to = list.find((c) => c.id === state.toId);
    const ids = state.students.filter((s) => state.picked.has(s.id)).map((s) => s.id);
    if (!ids.length || !to) return;
    if (!(await confirmBox(`${fa(ids.length)} دانش‌آموز از «${from.name}» به «${to.name}» منتقل شوند؟`, 'انتقال', 'green'))) return;
    busy(btn, async () => {
      const r = await post(`/api/teacher/classes/${state.fromId}/move-students`, { to_class_id: state.toId, student_ids: ids });
      toast(`${fa(r.moved)} دانش‌آموز به «${to.name}» منتقل شد`, 'ok');
      state.picked = new Set();
      const nd = await api('/api/classes');
      all.length = 0;
      all.push(...(nd.classes || []));
      rebuild();
      await load();
    });
  });
}
