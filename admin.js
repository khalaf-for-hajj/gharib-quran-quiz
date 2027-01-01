// لوحة المشرف العام لمسابقة غريب القرآن — حملة الخلف
import { supabaseConfig } from './config.js?v=13';
import { makeBackend } from './backend.js?v=13';

const $ = id => document.getElementById(id);
const ar = n => String(n ?? '').replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mark = v => esc(v).replace(/\[\[(.+?)\]\]/g, '<mark>$1</mark>');
const fmt = v => ar(Math.round((v || 0) * 10) / 10).replace('.', '٫');
const toEn = s => String(s ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 3500); }
const fail = e => { console.error(e); toast(String(e && e.message || e).includes('not admin') ? 'انتهت الجلسة، ادخل بكلمة المرور من جديد' : 'تعذّر الاتصال، حاول مرة أخرى'); if (String(e && e.message).includes('not admin')) logout(); };
const dt = x => { try { return new Date(x).toLocaleString('ar-SA', { calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return x; } };
const day = d => { const z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };

let BE = null, pass = null, tab = 'status', st = { open: true, bus_open: true };
let rep = null, live = null, sets = null, edit = null, qf = null, arm = { k: null, t: 0 }, purgeDate = '';
const today = new Date();
let range = { from: day(new Date(today.getTime() - 6 * 864e5)), to: day(today) };
try { pass = sessionStorage.getItem('khalaf-admin'); } catch (e) { }

/* ---------- حسابات التقرير ---------- */
function roomInfo(r) {
  const m = r.meta || {}, s = r.summary || {}, ph = (r.state || {}).phase;
  const G = m.groups || [], sc = s.scores || G.map(() => 0);
  const top = Math.max(0, ...sc), win = top > 0 ? G.filter((g, k) => sc[k] === top) : [];
  const status = ph === 'end' ? 'انتهت' : ph === 'lobby' ? 'انتظار' : 'جارية';
  const players = (s.roster || []).map(([u, n, g]) => ({ uid: u, name: n, group: G[g] || '', st: (s.stats || {})[u] || { ok: 0, bad: 0, none: 0 } }));
  return { code: r.code, bus: m.bus || '', host: m.host || '', set: (m.set || {}).name || '', n: m.n || 0, shown: s.shown || 0, joined: r.players || 0, left: r.left || 0, status, ph, win: win.join(' و'), created: r.created_at, updated: r.updated_at, players, groups: G, scores: sc };
}
function summarize(rooms) {
  const R = rooms.map(roomInfo);
  const buses = {};
  R.forEach(r => { const b = r.bus || '—'; buses[b] = buses[b] || { bus: b, rooms: 0, players: 0, hosts: new Set() }; buses[b].rooms++; buses[b].players += r.joined; if (r.host) buses[b].hosts.add(r.host); });
  const all = [];
  R.forEach(r => r.players.forEach(p => all.push({ ...p, bus: r.bus, code: r.code, total: r.shown })));
  all.sort((a, b) => b.st.ok - a.st.ok || a.st.bad - b.st.bad || a.st.none - b.st.none);
  return { R, buses: Object.values(buses).sort((a, b) => (+a.bus || 1e9) - (+b.bus || 1e9)), all, players: R.reduce((n, r) => n + r.joined, 0) };
}

/* ---------- الشاشات ---------- */
function login() {
  return `<div class="card" style="max-width:460px;margin:20px auto">
    <h2>دخول المشرف العام</h2>
    <label for="pw">كلمة المرور</label>
    <input id="pw" type="password" autocomplete="current-password">
    <p class="err" id="pwErr"></p>
    <button class="main" data-act="login" style="width:100%">دخول</button>
  </div>`;
}
function statusTab() {
  const L = live ? summarize(live).R.filter(r => r.ph !== 'end' && Date.now() - new Date(r.updated) < 3 * 3600e3) : null;
  return `<div class="status ${st.open ? 'on' : 'off'}">
    <div><p class="big">${st.open ? 'المسابقة مفتوحة' : 'المسابقة مغلقة'}</p>
    <p class="muted" style="margin:0">${st.open ? 'يستطيع إداريو الباصات فتح غرف جديدة.' : 'لا يمكن فتح غرف جديدة. الغرف التي بدأت قبل الإغلاق تكمل حتى نهايتها.'}</p></div>
    ${armBtn('toggle', st.open ? 'إغلاق المسابقة' : 'فتح المسابقة', st.open ? 'danger' : 'main')}
  </div>
  <div class="status ${st.bus_open !== false ? 'on' : 'off'}">
    <div><p class="big">${st.bus_open !== false ? 'وضع الجهاز الواحد (للباص) مفتوح' : 'وضع الجهاز الواحد (للباص) مغلق'}</p>
    <p class="muted" style="margin:0">${st.bus_open !== false ? 'يظهر رابطه في الصفحة الرئيسية، ويعمل لمن يفتحه.' : 'اختفى رابطه من الصفحة الرئيسية، ومن يفتح رابطه مباشرة تظهر له رسالة أنه مغلق.'}</p></div>
    ${armBtn('toggleBus', st.bus_open !== false ? 'إغلاق وضع الباص' : 'فتح وضع الباص', st.bus_open !== false ? 'danger' : 'main')}
  </div>
  <div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">الغرف الشغّالة الآن</h2><button class="alt" data-act="refreshLive">تحديث</button></div>
  ${!L ? '<p class="muted">جارٍ التحميل…</p>' : !L.length ? '<p class="muted">لا توجد غرف شغّالة الآن.</p>' : `<div class="scroll"><table><thead><tr><th>الباص</th><th>الإداري</th><th>المرحلة</th><th>السؤال</th><th>المتسابقون</th><th>آخر تحديث</th></tr></thead><tbody>${L.map(r => `<tr><td>${esc(ar(r.bus))}</td><td>${esc(r.host)}</td><td><span class="chip live">${r.status}</span></td><td class="n">${ar(r.shown)} من ${ar(r.n)}</td><td class="n">${ar(r.joined - r.left)}</td><td>${dt(r.updated)}</td></tr>`).join('')}</tbody></table></div>`}
  <p class="muted">تُحدَّث هذه القائمة كل ٣٠ ثانية.</p></div>`;
}
function reportTab() {
  const S = rep ? summarize(rep) : null;
  return `<div class="card"><h2>فترة التقرير</h2>
    <div class="grid2"><div><label for="from">من تاريخ</label><input type="date" id="from" value="${range.from}"></div><div><label for="to">إلى تاريخ</label><input type="date" id="to" value="${range.to}"></div></div>
    <div class="row" style="margin-top:10px"><button class="main" data-act="loadRep">عرض التقرير</button><button class="alt" data-act="quick" data-d="0">اليوم</button><button class="alt" data-act="quick" data-d="6">آخر ٧ أيام</button><button class="alt" data-act="quick" data-d="29">آخر ٣٠ يوماً</button></div>
  </div>
  ${!S ? '<p class="muted ui">جارٍ التحميل…</p>' : `
  <div class="kpis">
    <div class="kpi"><b>${ar(S.buses.filter(b => b.bus !== '—').length)}</b><span>باصاً شاركت</span></div>
    <div class="kpi"><b>${ar(S.R.length)}</b><span>غرفة مسابقة</span></div>
    <div class="kpi"><b>${ar(S.players)}</b><span>متسابقاً دخلوا</span></div>
    <div class="kpi"><b>${ar(S.R.filter(r => r.ph === 'end').length)}</b><span>مسابقة اكتملت</span></div>
  </div>
  <div class="row" style="margin-bottom:14px"><button class="goldb" data-act="excel" ${S.R.length ? '' : 'disabled'}>تنزيل التقرير (Excel)</button><button class="alt" data-act="copySum" ${S.R.length ? '' : 'disabled'}>نسخ ملخص للواتساب</button></div>
  <div class="card"><h2>الباصات المشاركة</h2>${!S.buses.length ? '<p class="muted">لا توجد بيانات في هذه الفترة.</p>' : `<div class="scroll"><table><thead><tr><th>الباص</th><th>الإداري</th><th>عدد الغرف</th><th>المتسابقون</th></tr></thead><tbody>${S.buses.map(b => `<tr><td>${esc(ar(b.bus))}</td><td>${esc([...b.hosts].join('، '))}</td><td class="n">${ar(b.rooms)}</td><td class="n">${ar(b.players)}</td></tr>`).join('')}</tbody></table></div>`}</div>
  <div class="card"><h2>أفضل المتسابقين على مستوى الحملة</h2>${!S.all.length ? '<p class="muted">لا توجد نتائج بعد.</p>' : `<div class="scroll"><table><thead><tr><th>#</th><th>الاسم</th><th>الباص</th><th>المجموعة</th><th>صح</th><th>خطأ</th><th>لم يُجب</th></tr></thead><tbody>${S.all.slice(0, 20).map((p, i) => `<tr><td class="n">${ar(i + 1)}</td><td>${esc(p.name)}</td><td class="n">${esc(ar(p.bus))}</td><td>${esc(p.group)}</td><td class="n" style="color:var(--ok);font-weight:700">${ar(p.st.ok)}</td><td class="n">${ar(p.st.bad)}</td><td class="n">${ar(p.st.none)}</td></tr>`).join('')}</tbody></table></div><p class="muted">أول ٢٠ متسابقاً، مرتّبين بعدد الإجابات الصحيحة ثم الأقل خطأً. القائمة الكاملة في ملف Excel.</p>`}</div>
  <div class="card"><h2>الغرف بالتفصيل</h2>${!S.R.length ? '<p class="muted">لا توجد غرف في هذه الفترة.</p>' : `<div class="scroll"><table><thead><tr><th>التاريخ</th><th>الباص</th><th>الإداري</th><th>مجموعة الأسئلة</th><th>الأسئلة</th><th>المتسابقون</th><th>الحالة</th><th>الفائز</th><th>الرمز</th></tr></thead><tbody>${S.R.map(r => `<tr><td>${dt(r.created)}</td><td class="n">${esc(ar(r.bus))}</td><td>${esc(r.host)}</td><td>${esc(r.set)}</td><td class="n">${ar(r.shown)} من ${ar(r.n)}</td><td class="n">${ar(r.joined)}${r.left ? ` <span class="muted">(خرج ${ar(r.left)})</span>` : ''}</td><td><span class="chip ${r.ph === 'end' ? 'ok' : 'live'}">${r.status}</span></td><td>${esc(r.win)}</td><td class="n">${ar(r.code)}</td></tr>`).join('')}</tbody></table></div>`}</div>`}`;
}
function setsTab() {
  if (edit) return editTab();
  if (!sets) return '<p class="muted ui">جارٍ التحميل…</p>';
  return `<div class="row" style="justify-content:space-between;margin-bottom:12px"><h2 style="margin:0">مجموعات الأسئلة</h2><button class="main" data-act="newSet">إضافة مجموعة جديدة</button></div>
  <p class="muted">يختار إداري الباص واحدة من المجموعات المفعّلة عند فتح الغرفة. لا حدّ لعدد الأسئلة في المجموعة.</p>
  ${sets.map(x => `<div class="card row" style="justify-content:space-between">
    <div><h3 style="margin:0">${esc(x.name)}</h3><span class="muted">${ar(x.questions.length)} سؤالاً · ${x.active ? '<span class="chip ok">مفعّلة</span>' : '<span class="chip">موقوفة</span>'}</span></div>
    <div class="row"><button class="main" data-act="openSet" data-id="${x.id}">فتح وتعديل</button></div>
  </div>`).join('')}
  <div class="card"><h3>إضافة أسئلة كثيرة من Excel</h3><p class="muted" style="margin:0">افتح المجموعة أولاً، ثم استخدم «استيراد من Excel». نزّل النموذج لترى ترتيب الأعمدة.</p><button class="alt" data-act="template" style="margin-top:8px">تنزيل نموذج Excel</button></div>`;
}
function qForm() {
  const q = qf.q;
  const v = autoMark(q.v || '', q.w || '');
  const found = /\[\[.+?\]\]/.test(v);
  return `<div class="card" id="qform" style="border:2px solid var(--gold)"><h3>${qf.i === -1 ? 'سؤال جديد' : 'تعديل السؤال ' + ar(qf.i + 1)}</h3>
    <div class="grid2"><div><label for="f-w">الكلمة القرآنية</label><input id="f-w" value="${esc(q.w)}" placeholder="مثلاً: فُطُورٍ"></div>
    <div><label for="f-s">السورة</label><input id="f-s" value="${esc(q.s)}" placeholder="مثلاً: الملك"></div>
    <div><label for="f-a">رقم الآية</label><input id="f-a" inputmode="numeric" value="${esc(q.a)}"></div></div>
    <label for="f-v">نص الآية (أو الجزء الذي فيه الكلمة)</label><textarea id="f-v" style="font:18px/1.8 Amiri,serif">${esc(q.v)}</textarea>
    ${q.v ? `<div class="prev">﴿ ${mark(v)} ﴾</div>${found ? '' : '<p class="warn">لم أجد الكلمة داخل الآية، فلن تظهر مميّزة. اكتبها في الآية كما هي، أو ضعها بين [[ و ]].</p>'}` : ''}
    <label for="f-c">الجواب الصحيح (المعنى)</label><input id="f-c" value="${esc(q.c)}">
    <div class="grid2">${[0, 1, 2].map(k => `<div><label for="f-d${k}">خيار خاطئ ${ar(k + 1)}</label><input id="f-d${k}" value="${esc((q.d || [])[k])}"></div>`).join('')}</div>
    <label for="f-n">شرح يظهر بعد الإجابة (اختياري)</label><textarea id="f-n">${esc(q.n)}</textarea>
    <label for="f-ab">رواية عن أهل البيت (ع) (اختياري)</label><textarea id="f-ab">${esc(q.ab)}</textarea>
    <div class="row" style="margin-top:10px"><button class="main" data-act="qSave">حفظ السؤال</button><button class="alt" data-act="qCancel">إلغاء</button></div>
  </div>`;
}
function editTab() {
  const x = edit;
  return `<div class="row" style="margin-bottom:12px"><button class="alt" data-act="backSets">رجوع إلى المجموعات</button></div>
  <div class="card"><div class="grid2"><div><label for="setName">اسم المجموعة</label><input id="setName" value="${esc(x.name)}"></div>
  <div><label for="setSort">الترتيب في القائمة</label><input id="setSort" inputmode="numeric" value="${esc(x.sort ?? 0)}"></div></div>
  <label class="row" style="color:var(--ink);font-size:16px;min-height:44px"><input type="checkbox" id="setActive" style="width:22px;min-height:0" ${x.active ? 'checked' : ''}> مفعّلة (تظهر لإداريي الباصات)</label>
  <div class="row"><button class="goldb" data-act="saveSet">حفظ المجموعة${x.dirty ? ' (فيها تعديلات لم تُحفظ)' : ''}</button>${x.id != null ? armBtn('delSet', 'حذف المجموعة', 'linkbtn') : ''}</div></div>
  ${qf ? qForm() : `<div class="row" style="margin-bottom:12px"><button class="main" data-act="qNew">إضافة سؤال</button><label class="alt" style="display:inline-grid;place-items:center;min-height:44px;padding:8px 14px;border-radius:12px;margin:0;cursor:pointer;color:var(--ink);font-size:15px">استيراد من Excel<input type="file" id="xls" accept=".xlsx,.xls,.csv" hidden></label><button class="alt" data-act="template">تنزيل نموذج Excel</button></div>`}
  <div class="card"><h3>الأسئلة (${ar(x.questions.length)})</h3>
  ${!x.questions.length ? '<p class="muted">لا توجد أسئلة بعد.</p>' : x.questions.map((q, i) => `<div class="qrow"><span class="num">${ar(i + 1)}</span>
    <div><div class="w">﴿${esc(q.w)}﴾ <span class="muted" style="font-family:'Noto Kufi Arabic'">${esc(q.s)} ${ar(q.a)}</span></div><div class="v">${mark(q.v)}</div><div class="muted">الجواب: ${esc(q.c)}</div></div>
    <div class="acts"><button class="alt" data-act="qEdit" data-i="${i}">تعديل</button>${armBtn('qDel' + i, 'حذف', 'linkbtn', 'qDel', i)}</div></div>`).join('')}
  </div>`;
}
function settingsTab() {
  return `<div class="card" style="max-width:520px"><h2>تغيير كلمة المرور</h2>
    <label for="np1">كلمة المرور الجديدة (٦ أحرف على الأقل)</label><input id="np1" type="password" autocomplete="new-password">
    <label for="np2">أعد كتابتها</label><input id="np2" type="password" autocomplete="new-password">
    <button class="main" data-act="chPass" style="margin-top:10px">حفظ كلمة المرور</button></div>
  <div class="card" style="max-width:520px"><h2>حذف البيانات القديمة</h2>
    <p class="muted">يحذف كل الغرف ونتائجها التي أُنشئت قبل التاريخ المختار. نزّل التقرير أولاً إذا احتجته.</p>
    <label for="purgeDate">حذف ما قبل تاريخ</label><input type="date" id="purgeDate" value="${esc(purgeDate)}">
    <div style="margin-top:10px">${armBtn('purge', 'حذف البيانات القديمة', 'linkbtn')}</div></div>
  <button class="alt" data-act="logout">تسجيل الخروج</button>`;
}

/* ---------- الرسم ---------- */
function render() {
  const focus = document.activeElement && document.activeElement.id;
  $('nav').hidden = !pass;
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('app').innerHTML = !pass ? login() : tab === 'status' ? statusTab() : tab === 'report' ? reportTab() : tab === 'sets' ? setsTab() : settingsTab();
  if (focus && $(focus) && $(focus).type !== 'file') { const el = $(focus); el.focus(); }
}
function armBtn(k, label, cls = 'alt', act, i) {
  const on = arm.k === k && Date.now() - arm.t < 4000;
  return `<button class="${cls}${on ? ' armed' : ''}" data-act="${act || k}"${i !== undefined ? ` data-i="${i}"` : ''}>${on ? 'اضغط مرة أخرى للتأكيد' : label}</button>`;
}
function armed(k) {
  if (arm.k === k && Date.now() - arm.t < 4000) { arm = { k: null, t: 0 }; return true; }
  arm = { k, t: Date.now() }; render();
  setTimeout(() => { if (arm.k === k) { arm = { k: null, t: 0 }; render(); } }, 4100);
  return false;
}

/* ---------- الأسئلة ---------- */
// تمييز الكلمة داخل الآية تلقائياً، ولو اختلف التشكيل
function autoMark(v, w) {
  if (!v || /\[\[.+?\]\]/.test(v) || !w) return v;
  const i = v.indexOf(w);
  if (i >= 0) return v.slice(0, i) + '[[' + w + ']]' + v.slice(i + w.length);
  const H = '[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]*';
  const letters = [...w.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')].filter(c => c.trim());
  if (!letters.length) return v;
  const norm = c => ({ 'ا': '[اأإآٱ]', 'أ': '[اأإآٱ]', 'إ': '[اأإآٱ]', 'آ': '[اأإآٱ]', 'ٱ': '[اأإآٱ]', 'ى': '[ىي]', 'ي': '[ىي]', 'ة': '[ةه]', 'ه': '[ةه]' }[c] || c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(letters.map(norm).join(H) + H);
  const m = v.match(re);
  return m ? v.slice(0, m.index) + '[[' + m[0] + ']]' + v.slice(m.index + m[0].length) : v;
}
function readForm() {
  const g = id => ($(id) ? $(id).value.trim() : '');
  return { w: g('f-w'), s: g('f-s'), a: toEn(g('f-a')).replace(/\D/g, '') ? +toEn(g('f-a')).replace(/\D/g, '') : g('f-a'), v: g('f-v'), c: g('f-c'), d: [g('f-d0'), g('f-d1'), g('f-d2')], n: g('f-n'), ab: g('f-ab') };
}
function clean(q) {
  const o = { w: q.w, v: autoMark(q.v, q.w), s: q.s, a: q.a, c: q.c, d: q.d.slice(0, 3) };
  if (q.n) o.n = q.n; if (q.ab) o.ab = q.ab;
  return o;
}
const missing = q => !q.w ? 'الكلمة' : !q.v ? 'نص الآية' : !q.s ? 'السورة' : !q.c ? 'الجواب الصحيح' : q.d.filter(Boolean).length < 3 ? 'الخيارات الخاطئة الثلاثة' : '';
const HEAD = ['الكلمة', 'الآية', 'السورة', 'رقم الآية', 'الجواب الصحيح', 'خيار خاطئ 1', 'خيار خاطئ 2', 'خيار خاطئ 3', 'الشرح', 'رواية أهل البيت'];
function template() {
  if (!window.XLSX) return toast('تعذّر تحميل مكتبة Excel، تأكّد من الإنترنت');
  const ws = XLSX.utils.aoa_to_sheet([HEAD, ['فُطُورٍ', 'فَارْجِعِ الْبَصَرَ هَلْ تَرَى مِنْ فُطُورٍ', 'الملك', 3, 'شقوق وصدوع', 'أعمدة', 'نجوم', 'ظلمات', '', '']]);
  ws['!cols'] = HEAD.map((h, i) => ({ wch: i === 1 ? 50 : 18 }));
  const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; XLSX.utils.book_append_sheet(wb, ws, 'الأسئلة');
  XLSX.writeFile(wb, 'gharib-quran-questions-template.xlsx');
}
async function importXls(file) {
  if (!window.XLSX) return toast('تعذّر تحميل مكتبة Excel، تأكّد من الإنترنت');
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
    const head = rows[0].map(h => String(h).trim()), col = h => head.indexOf(h);
    const idx = HEAD.map(col);
    if (idx[0] < 0 || idx[1] < 0 || idx[4] < 0) return toast('أعمدة الملف غير مطابقة للنموذج. نزّل النموذج وانسخ الأسئلة فيه');
    let ok = 0; const bad = [];
    rows.slice(1).forEach((r, n) => {
      const g = k => idx[k] >= 0 ? String(r[idx[k]] ?? '').trim() : '';
      if (!r.some(c => String(c).trim())) return;
      const q = { w: g(0), v: g(1), s: g(2), a: toEn(g(3)).replace(/\D/g, '') ? +toEn(g(3)).replace(/\D/g, '') : g(3), c: g(4), d: [g(5), g(6), g(7)], n: g(8), ab: g(9) };
      if (missing(q)) bad.push(n + 2); else { edit.questions.push(clean(q)); ok++; }
    });
    edit.dirty = true; render();
    toast(`أُضيف ${ar(ok)} سؤالاً${bad.length ? '، ولم يُضف ' + ar(bad.length) + ' لنقص بيانات (الأسطر: ' + ar(bad.slice(0, 8).join('، ')) + ')' : ''}. اضغط «حفظ المجموعة»`);
  } catch (e) { console.error(e); toast('تعذّر قراءة الملف'); }
}

/* ---------- Excel وملخص الواتساب ---------- */
function excel() {
  if (!window.XLSX) return toast('تعذّر تحميل مكتبة Excel، تأكّد من الإنترنت');
  const S = summarize(rep), wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  const add = (name, aoa, w) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = aoa[0].map((_, i) => ({ wch: (w && w[i]) || 16 })); XLSX.utils.book_append_sheet(wb, ws, name); };
  add('الملخص', [['البند', 'القيمة'], ['الفترة', range.from + ' إلى ' + range.to], ['عدد الباصات المشاركة', S.buses.filter(b => b.bus !== '—').length], ['عدد الغرف', S.R.length], ['عدد المتسابقين', S.players], ['المسابقات المكتملة', S.R.filter(r => r.ph === 'end').length]], [26, 30]);
  add('الباصات', [['الباص', 'الإداري', 'عدد الغرف', 'المتسابقون'], ...S.buses.map(b => [b.bus, [...b.hosts].join('، '), b.rooms, b.players])]);
  add('الغرف', [['التاريخ', 'الباص', 'الإداري', 'مجموعة الأسئلة', 'الأسئلة المعروضة', 'عدد الأسئلة', 'المتسابقون', 'خرجوا', 'الحالة', 'الفائز', 'رمز الغرفة'],
    ...S.R.map(r => [dt(r.created), r.bus, r.host, r.set, r.shown, r.n, r.joined, r.left, r.status, r.win, r.code])], [22, 8, 18, 18, 10, 10, 10, 8, 10, 20, 10]);
  add('نتائج المجموعات', [['رمز الغرفة', 'الباص', 'المجموعة', 'النقاط'], ...S.R.flatMap(r => r.groups.map((g, k) => [r.code, r.bus, g, Math.round((r.scores[k] || 0) * 10) / 10]))]);
  add('المتسابقون', [['الترتيب', 'الاسم', 'الباص', 'المجموعة', 'صح', 'خطأ', 'لم يُجب', 'عدد الأسئلة', 'رمز الغرفة'], ...S.all.map((p, i) => [i + 1, p.name, p.bus, p.group, p.st.ok, p.st.bad, p.st.none, p.total, p.code])], [8, 22, 8, 16, 6, 6, 8, 10, 10]);
  XLSX.writeFile(wb, `gharib-quran-report-${range.from}-to-${range.to}.xlsx`);
}
function summaryText() {
  const S = summarize(rep);
  let t = `تقرير مسابقة غريب القرآن – حملة الخلف\nالفترة: ${ar(range.from)} إلى ${ar(range.to)}\n\n`;
  t += `عدد الباصات المشاركة: ${ar(S.buses.filter(b => b.bus !== '—').length)}\nعدد الغرف: ${ar(S.R.length)}\nعدد المتسابقين: ${ar(S.players)}\nالمسابقات المكتملة: ${ar(S.R.filter(r => r.ph === 'end').length)}\n`;
  if (S.buses.length) { t += '\nالباصات:\n'; S.buses.forEach(b => { t += `- باص ${ar(b.bus)}: ${ar(b.players)} متسابقاً (${[...b.hosts].join('، ')})\n`; }); }
  if (S.all.length) { t += '\nأفضل المتسابقين:\n'; S.all.slice(0, 10).forEach((p, i) => { t += `${ar(i + 1)}. ${p.name} (باص ${ar(p.bus)}): ${ar(p.st.ok)} صح\n`; }); }
  return t;
}

/* ---------- تحميل البيانات ---------- */
const iso = (d, plus) => { const x = new Date(d + 'T00:00:00'); if (plus) x.setDate(x.getDate() + 1); return x.toISOString(); };
async function loadRep() { rep = null; render(); try { rep = await BE.admin.report(pass, iso(range.from), iso(range.to, true)); } catch (e) { fail(e); rep = []; } render(); }
async function loadLive() { try { live = await BE.admin.report(pass, new Date(Date.now() - 24 * 3600e3).toISOString(), new Date(Date.now() + 3600e3).toISOString()); if (tab === 'status') render(); } catch (e) { fail(e); } }
async function loadSets() { sets = null; render(); try { sets = await BE.admin.sets(pass); } catch (e) { fail(e); sets = []; } render(); }
function go(t) { tab = t; edit = null; qf = null; render(); if (t === 'status') loadLive(); if (t === 'report') loadRep(); if (t === 'sets') loadSets(); }
function logout() { pass = null; try { sessionStorage.removeItem('khalaf-admin'); } catch (e) { } render(); }
setInterval(() => { if (pass && tab === 'status' && document.visibilityState === 'visible') loadLive(); }, 30000);

/* ---------- الأفعال ---------- */
const act = {
  async login() {
    const p = $('pw').value; if (!p) return;
    try { const r = await BE.admin.login(p); if (!r) { $('pwErr').textContent = 'كلمة المرور غير صحيحة'; return; } pass = p; st = r; try { sessionStorage.setItem('khalaf-admin', p); } catch (e) { } go('status'); }
    catch (e) { fail(e); }
  },
  logout,
  async toggleBus() { if (!armed('toggleBus')) return; try { st.bus_open = await BE.admin.setBus(pass, st.bus_open === false); toast(st.bus_open ? 'فُتح وضع الباص' : 'أُغلق وضع الباص'); render(); } catch (e) { fail(e); } },
  async toggle() { if (!armed('toggle')) return; try { st.open = await BE.admin.setOpen(pass, !st.open); toast(st.open ? 'فُتحت المسابقة' : 'أُغلقت المسابقة'); render(); } catch (e) { fail(e); } },
  refreshLive() { live = null; render(); loadLive(); },
  loadRep() { range = { from: $('from').value || range.from, to: $('to').value || range.to }; loadRep(); },
  quick(el) { const n = +el.dataset.d; range = { from: day(new Date(Date.now() - n * 864e5)), to: day(new Date()) }; loadRep(); },
  excel, template,
  copySum() { const t = summaryText(); navigator.clipboard?.writeText(t).then(() => toast('نُسخ الملخص، الصقه في واتساب'), () => toast('تعذّر النسخ')); },
  newSet() { edit = { id: null, name: 'مجموعة جديدة', active: true, sort: (sets || []).length + 1, questions: [], dirty: true }; qf = null; render(); },
  openSet(el) { const x = sets.find(y => y.id === +el.dataset.id); edit = JSON.parse(JSON.stringify(x)); qf = null; render(); },
  backSets() { if (edit && edit.dirty && !armed('back')) { toast('فيها تعديلات لم تُحفظ: اضغط «رجوع» مرة أخرى للخروج بدون حفظ'); return; } edit = null; qf = null; loadSets(); },
  async saveSet() {
    edit.name = $('setName').value.trim() || 'مجموعة'; edit.sort = +toEn($('setSort').value) || 0; edit.active = $('setActive').checked;
    try { const id = await BE.admin.saveSet(pass, edit); edit.id = id; edit.dirty = false; toast('حُفظت المجموعة'); render(); } catch (e) { fail(e); }
  },
  async delSet() { if (!armed('delSet')) return; try { await BE.admin.deleteSet(pass, edit.id); edit = null; toast('حُذفت المجموعة'); loadSets(); } catch (e) { fail(e); } },
  qNew() { qf = { i: -1, q: { w: '', v: '', s: '', a: '', c: '', d: ['', '', ''], n: '', ab: '' } }; render(); $('f-w').focus(); },
  qEdit(el) { const i = +el.dataset.i; qf = { i, q: JSON.parse(JSON.stringify({ n: '', ab: '', ...edit.questions[i] })) }; qf.q.v = String(qf.q.v).replace(/\[\[|\]\]/g, ''); render(); $('qform').scrollIntoView({ block: 'start' }); },
  qCancel() { qf = null; render(); },
  qSave() {
    const q = readForm(), m = missing(q);
    if (m) return toast('ناقص: ' + m);
    if (qf.i === -1) edit.questions.push(clean(q)); else edit.questions[qf.i] = clean(q);
    edit.dirty = true; qf = null; render(); toast('أُضيف السؤال. اضغط «حفظ المجموعة» لحفظ التغييرات');
  },
  qDel(el) { const i = +el.dataset.i; if (!armed('qDel' + i)) return; edit.questions.splice(i, 1); edit.dirty = true; render(); },
  async chPass() {
    const a = $('np1').value, b = $('np2').value;
    if (a.length < 6) return toast('كلمة المرور قصيرة، ٦ أحرف على الأقل');
    if (a !== b) return toast('الكلمتان غير متطابقتين');
    try { await BE.admin.changePassword(pass, a); pass = a; try { sessionStorage.setItem('khalaf-admin', a); } catch (e) { } toast('تغيّرت كلمة المرور'); render(); } catch (e) { fail(e); }
  },
  async purge() {
    const d = purgeDate || $('purgeDate').value; if (!d) return toast('اختر التاريخ أولاً');
    purgeDate = d;
    if (!armed('purge')) { toast('سيُحذف كل ما أُنشئ قبل ' + ar(d) + '. اضغط الزر مرة أخرى للتأكيد'); return; }
    try { const n = await BE.admin.purge(pass, iso(d)); purgeDate = ''; toast('حُذفت ' + ar(n) + ' غرفة'); render(); } catch (e) { fail(e); }
  }
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (t) { go(t.dataset.tab); return; }
  const el = e.target.closest('[data-act]'); if (!el || el.disabled || !act[el.dataset.act]) return;
  act[el.dataset.act](el);
});
document.addEventListener('input', e => {
  if (qf && /^f-/.test(e.target.id)) { qf.q = { ...readForm() }; if (e.target.id === 'f-v' || e.target.id === 'f-w') { const pos = e.target.selectionStart; render(); const el = $(e.target.id); if (el && pos != null) el.setSelectionRange(pos, pos); } }
  if (edit && /^set/.test(e.target.id)) edit.dirty = true;
  if (e.target.id === 'purgeDate') purgeDate = e.target.value;
});
document.addEventListener('change', e => {
  if (e.target.id === 'xls' && e.target.files[0]) importXls(e.target.files[0]);
  if (e.target.id === 'purgeDate') purgeDate = e.target.value;
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'pw') act.login(); });

/* ---------- البدء ---------- */
(async () => {
  try { BE = await makeBackend(supabaseConfig); } catch (e) { $('app').innerHTML = '<div class="card"><p class="big">تعذّر الاتصال</p></div>'; return; }
  $('demo').hidden = !BE.demo;
  if (pass) { try { const r = await BE.admin.login(pass); if (r) { st = r; go('status'); return; } } catch (e) { } pass = null; }
  render();
})();
