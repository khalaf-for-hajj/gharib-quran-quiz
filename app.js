// مسابقة غريب القرآن — النسخة الجماعية المباشرة (مقدّم + لاعبون) على Supabase
//
// طريقة التزامن (حتى تبقى ضمن حدود الخطة المجانية):
//  - اللاعب يسمع صفّاً واحداً فقط: حالة الغرفة + ملخّص النتائج الذي يرسله المقدّم.
//  - المقدّم وحده يسمع دخول اللاعبين وإجاباتهم، ويحسب النقاط، ثم يرسل الملخّص
//    مرة واحدة عند كل تغيير (بداية السؤال، إظهار الجواب، دخول لاعبين جدد).
import { supabaseConfig } from './config.js?v=12';
import { makeBackend } from './backend.js?v=12';

const L = ['أ', 'ب', 'ج', 'د'];
const $ = id => document.getElementById(id);
const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mark = v => v.replace(/\[\[(.+?)\]\]/g, '<mark>$1</mark>');
// أسئلة الغرفة: تُختار من مجموعة أسئلة عند فتح الغرفة، وتُخلط خياراتها مرة واحدة، فيراها الجميع بالترتيب نفسه
function buildQs(list) {
  return list.map(q => { const o = (q.d || []).slice(0, 3); const p = Math.floor(Math.random() * 4); o.splice(p, 0, q.c); return { w: q.w, v: q.v, s: q.s, a: q.a, c: q.c, o, p, n: q.n || '', ab: q.ab || '' }; });
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const randKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

/* ---------- الحالة ---------- */
const DEMO = !(supabaseConfig.url && supabaseConfig.key);
// في الوضع التجريبي تُحفظ الجلسة لكل نافذة على حدة، حتى يكون المقدّم واللاعب في نافذتين مختلفتين
function store() { try { return DEMO ? sessionStorage : localStorage; } catch (e) { return null; } }
function load(k, d) { try { return JSON.parse(store().getItem(k)) || d; } catch (e) { return d; } }
function keep(k, v) { try { store().setItem(k, JSON.stringify(v)); } catch (e) { } }

let BE = null, room;            // room: undefined = جارٍ التحميل، null = لا توجد غرفة
let ses = load('khalaf-session2', { role: null }); // { role, code, key (للمقدّم), me {name,g}, ans {pos:k} }
const ident = load('khalaf-ident', null) || { uid: 'p' + randKey().slice(0, 20), key: randKey() };
keep('khalaf-ident', ident);
let draft = { groups: ['المجموعة الأولى', 'المجموعة الثانية'], count: 'all', shuffle: true, timer: 30, bus: '', hname: '', setId: null, ...load('khalaf-draft', {}) };
let info = null;      // حالة المسابقة ومجموعات الأسئلة (لشاشة الإعداد)
let busOpen = (() => { try { return localStorage.getItem('khalaf-bus-open') !== '0'; } catch (e) { return true; } })(); // هل وضع الباص مفتوح من الإدارة
let stopBox = null, stopVal = ''; // نافذة إيقاف المسابقة برقم الغرفة
let join = { g: null, name: '' };
let homeCode = new URLSearchParams(location.search).get('r') || '';
const isHost = () => ses.role === 'host';
function setSes(s) { ses = s; keep('khalaf-session2', s); }
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 3500); }
const fail = e => { console.error(e); toast('تعذّر الإرسال، تأكّد من الاتصال بالإنترنت وحاول مرة أخرى'); };

/* ---------- الاتصال بالغرفة ---------- */
let listening = false, online = true, token = 0, retryT = null, lastSync = 0;
async function fetchRoom(code) {
  const r = await BE.room(code);
  if (!r) { room = null; render(); return; }
  const nr = { meta: r.meta, state: r.state, summary: r.summary || {}, qs: room && room.code === code ? room.qs : null, code };
  if (!nr.qs) nr.qs = (await BE.roomQ(code)) || [];
  if (isHost()) {
    const [pl, an] = await Promise.all([BE.players(code), BE.answers(code)]);
    nr.players = {}; pl.forEach((p, idx) => { if (!p.left_at) nr.players[p.uid] = { name: p.name, g: p.g, t: idx }; });
    nr.answers = {}; an.forEach(a => { (nr.answers[a.pos] = nr.answers[a.pos] || {})[a.uid] = a.k; });
  }
  room = nr; lastSync = Date.now(); online = true; render();
}
function watch(code, keepView) {
  if (!keepView) room = undefined;
  const my = ++token;
  listening = true; clearTimeout(retryT);
  BE.listen(code, isHost(), {
    room: row => { if (my !== token || !room) return; room.meta = row.meta; room.state = row.state; room.summary = row.summary || {}; lastSync = Date.now(); render(); },
    player: p => { // دخول أو انتقال أو خروج
      if (my !== token || !room || !room.players) return;
      if (p.left_at) delete room.players[p.uid];
      else if (room.players[p.uid]) Object.assign(room.players[p.uid], { name: p.name, g: p.g });
      else room.players[p.uid] = { name: p.name, g: p.g, t: Date.now() };
      render(); rosterSoon();
    },
    answer: a => {
      if (my !== token || !room || !room.answers) return;
      (room.answers[a.pos] = room.answers[a.pos] || {})[a.uid] = a.k; render();
      if (room.state.phase === 'reveal' && a.pos === room.state.i) rosterSoon(); // إجابة وصلت متأخرة ثوانٍ: نعيد حساب السؤال
    },
    status: s => {
      if (my !== token) return;
      if (s === 'SUBSCRIBED') { online = true; connBar(); fetchRoom(code).catch(() => { online = false; connBar(); }); }
      else if (listening && (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED')) {
        online = false; connBar();
        retryT = setTimeout(() => { if (my === token && listening) watch(code, true); }, 3000);
      }
    }
  });
  render();
}
function unwatch() { token++; listening = false; clearTimeout(retryT); try { BE.stop(); } catch (e) { } connBar(); }
function connBar() { const el = $('conn'); if (el) el.hidden = online || !listening || !ses.code; }

// فحص دوري: إذا مات الاتصال بصمت (شائع في الباص)، نقرأ حالة الغرفة مباشرة ونعيد الاتصال
const active = () => BE && ses.code && (ses.role === 'host' || ses.role === 'player');
let checking = false;
async function check() {
  if (!active() || checking || !listening) return;
  if (room && room.state && room.state.phase === 'end') return;
  checking = true;
  try {
    const r = await BE.room(ses.code);
    online = true; connBar();
    const a = room && room.state, b = r && r.state;
    const stale = !room || !r || a.phase !== b.phase || a.i !== b.i || (room.summary || {}).v !== (r.summary || {}).v;
    if (stale) watch(ses.code, true);
  } catch (e) { online = false; connBar(); }
  checking = false;
}
setInterval(() => { if (document.visibilityState === 'visible') check(); }, 12000);
// إذا بقيت الصفحة في الخلفية أكثر من ٤٥ ثانية نغلق الاتصال لنوفّر مكاناً لغيرنا، ونعيده عند الرجوع
let hideT = null;
document.addEventListener('visibilitychange', () => {
  clearTimeout(hideT);
  if (document.visibilityState === 'visible') {
    if (active() && !(room && room.state && room.state.phase === 'end')) { BE.sync().catch(() => { }); watch(ses.code, true); }
  } else hideT = setTimeout(() => { if (document.visibilityState === 'hidden' && listening) unwatch(); }, 45000);
});
addEventListener('online', () => { if (active()) watch(ses.code, true); });
addEventListener('offline', () => { online = false; connBar(); });

/* ---------- حسابات (المقدّم يحسب من الإجابات، واللاعب يقرأ الملخّص) ---------- */
const QS = () => (room && room.qs) || [];
const qAt = pos => QS()[pos] || { w: '', v: '', s: '', a: '', c: '', o: ['', '', '', ''], p: 0 };
const nQ = () => QS().length;
const MAX = 4; // الحد الأقصى لأفراد كل مجموعة
const cap = () => +(room && room.meta && room.meta.max) || MAX;
const groups = () => room.meta.groups || [];
const S = () => (room && room.summary) || {};
function players() {
  if (isHost()) return room.players || {};
  const P = {};
  (S().roster || []).forEach(([u, n, g], t) => (P[u] = { name: n, g, t }));
  if (ses.me && ses.code) P[ident.uid] = { name: ses.me.name, g: ses.me.g, t: P[ident.uid] ? P[ident.uid].t : 1e9 };
  return P;
}
function members(k) { const P = players(); return Object.keys(P).filter(u => P[u].g === k).length; }
// سؤال لم يظهر جوابه (أُنهيت المسابقة أثناءه) لا يُحسب
function counted(pos) { const st = room.state; return pos < st.i || (pos === st.i && st.phase !== 'question' && !st.skip); }
// نقاط سؤال واحد: كل إجابة صحيحة نقطة، والمجموعة الناقصة تُحسب على أساس ٤
// (صحيح × ٤ ÷ عدد أفرادها)، فمجموعة من ٣ أجاب كلهم صح تأخذ ٤ مثل المجموعة الكاملة
// نقاط الأسئلة السابقة تُثبَّت عند إظهار جوابها (perQ)، فلا تتغيّر إذا خرج متسابق لاحقاً
function points(pos, live) {
  if (!isHost()) return S().gain || groups().map(() => 0);
  const fz = (S().perQ || [])[pos];
  if (!live && fz) return fz;
  const G = groups(), P = players(), ans = (room.answers || {})[pos] || {}, cp = qAt(pos).p;
  const right = G.map(() => 0);
  for (const u in ans) if (ans[u] === cp && P[u]) right[P[u].g]++;
  return right.map((c, k) => { const n = members(k); return n ? c * cap() / n : 0; });
}
// مجموع النقاط لكل مجموعة عن الأسئلة التي قبل upto (أو كل ما ظهر جوابه)
function scores(upto) {
  if (!isHost()) return (upto === undefined ? S().scores : S().prev) || groups().map(() => 0);
  const s = groups().map(() => 0), A = room.answers || {};
  for (const pos in A) {
    if (!A[pos] || (upto === undefined ? !counted(+pos) : +pos >= upto)) continue;
    points(+pos).forEach((v, k) => (s[k] += v));
  }
  return s.map(v => Math.round(v * 10) / 10);
}
const rankOf = (arr, k) => 1 + arr.filter(v => v > arr[k]).length;
// نتيجة لاعب في سؤال: صح / خطأ / لم يُجب
function res(pos, u) {
  if (!isHost()) { const r = (S().res || {})[u]; return r === 'ok' || r === 'bad' ? r : 'none'; }
  const a = ((room.answers || {})[pos] || {})[u];
  if (a === undefined || a === null) return 'none';
  return a === qAt(pos).p ? 'ok' : 'bad';
}
const RES = { ok: 'صح', bad: 'خطأ', none: 'لم يُجب' };
// أفراد مجموعة بترتيب دخولهم
function team(k) { const P = players(); return Object.keys(P).filter(u => P[u].g === k).sort((a, b) => (P[a].t || 0) - (P[b].t || 0)).map(u => ({ u, name: P[u].name })); }
// عدد الأسئلة التي ظهر جوابها
function shown() { if (!isHost()) return S().shown || 0; let n = 0; for (let i = 0; i < nQ(); i++) if (counted(i)) n++; return n; }
// إحصائية لاعب على كل الأسئلة التي ظهر جوابها
function stat(u) {
  if (!isHost()) return (S().stats || {})[u] || { ok: 0, bad: 0, none: 0 };
  const t = { ok: 0, bad: 0, none: 0 }; for (let i = 0, n = shown(); i < n; i++) t[res(i, u)]++; return t;
}
const fmt = v => ar(Math.round(v * 10) / 10).replace('.', '٫');
function myAns(pos) { const a = (ses.ans || {})[pos]; return a === undefined ? null : a; }
function thisQ() {
  const st = room.state, q = qAt(st.i);
  let ans;
  if (isHost()) ans = (room.answers || {})[st.i] || {};
  else { ans = {}; if (myAns(st.i) !== null) ans[ident.uid] = myAns(st.i); }
  return { st, q, o: { a: q.o, p: q.p }, ans };
}
function gain() { return points(room.state.i); } // نقاط السؤال الحالي لكل مجموعة

// الملخّص الذي يرسله المقدّم للاعبين
const r2 = a => a.map(v => Math.round(v * 100) / 100);
function makeSummary(st) {
  const was = room.state, wasS = room.summary;
  const perQ = (S().perQ || []).slice();
  room.state = st;
  if (st.phase === 'reveal') perQ[st.i] = r2(points(st.i, true));
  else if (st.phase === 'end' && !st.skip && perQ[st.i] == null) perQ[st.i] = r2(points(st.i, true));
  room.summary = { ...wasS, perQ };
  try {
    const P = room.players || {};
    const roster = Object.keys(P).sort((a, b) => P[a].t - P[b].t).map(u => [u, P[u].name, P[u].g]);
    const s = { v: Date.now(), roster, shown: shown(), perQ };
    if (st.phase !== 'lobby') {
      s.scores = scores(); s.prev = scores(st.i); s.gain = points(st.i);
      if (st.phase !== 'question') { s.res = {}; const A = (room.answers || {})[st.i] || {}; for (const u in A) s.res[u] = res(st.i, u); }
      s.stats = {}; for (const u in P) s.stats[u] = stat(u);
    }
    return s;
  } finally { room.state = was; room.summary = wasS; }
}
let busy = false;
async function publish(st) { // st: الحالة الجديدة، أو null لإرسال الملخّص فقط
  const target = st || room.state, s = makeSummary(target);
  busy = true;
  try {
    const ns = await BE.hostUpdate(ses.code, ses.key, st, s);
    room.state = ns || target; room.summary = s; render();
  } finally { busy = false; }
}
let rosterT = null; // دخول لاعبين جدد: نرسل القائمة بعد لحظة، مرة واحدة لكل دفعة
function rosterSoon() { clearTimeout(rosterT); rosterT = setTimeout(() => { if (isHost() && room) publish(null).catch(() => { }); }, 1500); }

/* ---------- المؤقت ---------- */
const TIMES = [0, 15, 20, 30, 45, 60];
const limit = () => +(room && room.meta && room.meta.timer) || 0;
function left() { // الثواني المتبقية، أو null إذا لا يوجد مؤقت
  const st = room && room.state, T = limit();
  if (!T || !st || st.phase !== 'question' || typeof st.t0 !== 'number') return null;
  return Math.max(0, T - (BE.now() - st.t0) / 1000);
}
const timeUp = () => left() === 0;
let beepCtx = null;
function beep() {
  try {
    beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = beepCtx.createOscillator(), g = beepCtx.createGain();
    o.frequency.value = 660; g.gain.value = 0.15; o.connect(g); g.connect(beepCtx.destination);
    o.start(); o.stop(beepCtx.currentTime + 0.35);
  } catch (e) { }
}
let doneFor = null, autoFor = null;
function tick() {
  const r = left(), el = $('timer');
  if (el && r !== null) {
    $('tnum').textContent = ar(Math.ceil(r));
    $('tbar').style.width = (r / limit() * 100) + '%';
    el.classList.toggle('warn', r <= 5);
  }
  if (r === 0 && doneFor !== room.state.i) {      // انتهى الوقت: مرة واحدة لكل سؤال
    doneFor = room.state.i; beep();
    if (isHost()) act.reveal(); else render();
  }
}
setInterval(() => { if (BE && room && room.state && room.state.phase === 'question') tick(); }, 250);

/* ---------- قطع الواجهة ---------- */
function qHead() {
  const { st, q } = thisQ(), n = nQ();
  return `<div class="top ui"><span>السؤال ${ar(st.i + 1)} من ${ar(n)}</span><span>${esc(room.meta.title || (room.meta.bus ? 'باص ' + ar(room.meta.bus) : ''))}</span></div>
  <div class="prog"><i style="width:${(st.i + 1) / n * 100}%"></i></div>
  <p class="ask">ما معنى <span class="w">﴿${q.w}﴾</span> في قوله تعالى:</p>
  <div class="verse"><p>﴿ ${mark(q.v)} ﴾</p><div class="ref ui">سورة ${q.s} – الآية ${ar(q.a)}</div></div>
  ${st.phase === 'question' && limit() ? `<div class="timer ui" id="timer"><div class="tb"><i id="tbar"></i></div><span id="tnum">${ar(limit())}</span></div>` : ''}`;
}
function explain(q, o) {
  let h = `<div class="exp"><p><strong>الجواب:</strong> ${L[o.p]}) ${q.c}</p>`;
  if (q.n) h += `<p>${q.n}</p>`;
  if (q.ab) h += `<p class="ab"><span>من روايات أهل البيت (ع)</span>${q.ab}</p>`;
  return h + '</div>';
}
function board(myG, withGain, host) {
  const s = scores(), G = groups(), g = withGain ? gain() : null;
  const i = room.state.i, before = withGain ? scores(i) : null;
  const max = Math.max(1, ...s);
  const rows = G.map((name, k) => ({ name, k, v: s[k] || 0 })).sort((a, b) => b.v - a.v);
  return `<div class="sb">${rows.map(r => {
    const rk = rankOf(s, r.k);
    let mv = '';
    if (before && i > 0) { const d = rankOf(before, r.k) - rk; if (d > 0) mv = `<span class="up">↑${ar(d)}</span>`; else if (d < 0) mv = `<span class="down">↓${ar(-d)}</span>`; }
    let sub = '';
    if (host && withGain) { const t = team(r.k), ok = t.filter(m => res(i, m.u) === 'ok').length; sub = `<div class="sub">صح ${ar(ok)} من ${ar(t.length)}</div>`; }
    return `<div class="r${r.k === myG ? ' me' : ''}">
    <span class="n">${ar(rk)}</span>
    <div><div class="nm">${esc(r.name)}${r.k === myG ? ' (مجموعتك)' : ''} ${g && g[r.k] ? `<span class="plus">+${fmt(g[r.k])}</span>` : ''} ${mv}</div><div class="bar"><i style="width:${r.v / max * 100}%"></i></div>${sub}</div>
    <span class="s">${fmt(r.v)}</span></div>`;
  }).join('')}</div>`;
}
// سطر حماسي للمقدّم: من في الصدارة وبكم
function lead() {
  const s = scores(), G = groups();
  if (G.length < 2) return '';
  const idx = G.map((_, k) => k).sort((a, b) => s[b] - s[a]);
  const a = idx[0], b = idx[1], gap = Math.round((s[a] - s[b]) * 10) / 10;
  const top = idx.filter(k => s[k] === s[a]);
  if (s[a] === 0) return '';
  if (top.length > 1) return `<p class="lead">تعادل في الصدارة: ${top.map(k => esc(G[k])).join(' و')}</p>`;
  return `<p class="lead">المتصدّر: <b>${esc(G[a])}</b> بفارق ${fmt(gap)} ${gap === 1 ? 'نقطة' : 'نقاط'} عن ${esc(G[b])}</p>`;
}
// أفراد مجموعة ونتيجة كل واحد في السؤال الحالي
function teamNow(k, mine) {
  const i = room.state.i, t = team(k);
  return `<div class="mem">${t.map(m => { const r = res(i, m.u); return `<div class="mr"><span>${esc(m.name)}${m.u === mine ? ' (أنت)' : ''}</span><span class="chip ${r}">${RES[r]}</span></div>`; }).join('')}</div>`;
}
// جدول أفراد مجموعة بمجموع إجاباتهم حتى الآن
function teamTotals(k, mine) {
  const t = team(k).map(m => ({ ...m, st: stat(m.u) })).sort((a, b) => b.st.ok - a.st.ok);
  return `<div class="scroll"><table class="tt"><thead><tr><th>الاسم</th><th>صح</th><th>خطأ</th><th>لم يُجب</th></tr></thead><tbody>${t.map(m => `<tr${m.u === mine ? ' class="me"' : ''}><td>${esc(m.name)}${m.u === mine ? ' (أنت)' : ''}</td><td class="c ok">${ar(m.st.ok)}</td><td class="c bad">${ar(m.st.bad)}</td><td class="c">${ar(m.st.none)}</td></tr>`).join('')}</tbody></table></div>`;
}
// التقرير الكامل نصاً، للنسخ إلى واتساب
function reportText() {
  const s = scores(), G = groups(), n = shown();
  const idx = G.map((_, k) => k).sort((a, b) => s[b] - s[a]);
  let t = 'تقرير مسابقة غريب القرآن' + (room.meta.title ? ' – ' + room.meta.title : '') + '\nعدد الأسئلة: ' + ar(n) + '\n\nترتيب المجموعات:\n';
  idx.forEach(k => { t += ar(rankOf(s, k)) + '. ' + G[k] + ': ' + fmt(s[k]) + '\n'; });
  idx.forEach(k => {
    t += '\n' + G[k] + ' (' + fmt(s[k]) + '):\n';
    team(k).map(m => ({ ...m, st: stat(m.u) })).sort((a, b) => b.st.ok - a.st.ok)
      .forEach(m => { t += '- ' + m.name + ': صح ' + ar(m.st.ok) + '، خطأ ' + ar(m.st.bad) + '، لم يُجب ' + ar(m.st.none) + '\n'; });
  });
  return t;
}
const joinURL = code => location.origin + location.pathname.replace(/[^/]*$/, '') + '?r=' + code;

/* ---------- الشاشات ---------- */
function home() {
  return `<div class="card stack">
    <h2>الانضمام إلى مسابقة</h2>
    <p class="muted">اكتب رمز الغرفة الذي يعرضه المقدّم.</p>
    <input id="code" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="رمز من ٤ أرقام" value="${esc(homeCode)}" dir="ltr" class="codein">
    <button class="main" data-act="goJoin">دخول</button>
  </div>
  <div class="card stack">
    <h2>إنشاء مسابقة جديدة</h2>
    <p class="muted">للمقدّم: تفتح غرفة، وتكتب أسماء المجموعات، ويدخل الجميع من جوالاتهم.</p>
    <button class="goldb" data-act="setup">أنا المقدّم</button>
  </div>
  ${busOpen ? '<p class="muted" style="text-align:center"><a href="bus.html" style="color:inherit">وضع الجهاز الواحد (للباص)</a></p>' : ''}`;
}
function setup() {
  if (!info) return '<p class="muted ui">جارٍ تحميل مجموعات الأسئلة…</p>';
  if (!info.open) return `<div class="card"><p class="big">المسابقة مغلقة حالياً</p><p class="muted" style="text-align:center">أغلقتها إدارة الحملة، فلا يمكن فتح غرف جديدة الآن.</p><button class="main" data-act="leave">رجوع</button></div>`;
  if (!info.sets.length) return `<div class="card"><p class="big">لا توجد مجموعات أسئلة متاحة</p><button class="main" data-act="leave">رجوع</button></div>`;
  if (!info.sets.some(x => x.id === draft.setId)) draft.setId = info.sets[0].id;
  const set = info.sets.find(x => x.id === draft.setId);
  const counts = [10, 15, 20, 30].filter(n => n < set.count);
  return `<h2>إعداد المسابقة</h2>
  <div class="card stack">
    <label class="ui" for="bus">رقم الباص</label>
    <input id="bus" inputmode="numeric" maxlength="6" placeholder="مثلاً: 11" value="${esc(draft.bus)}">
    <label class="ui" for="hname">اسم إداري الباص</label>
    <input id="hname" maxlength="40" autocomplete="name" placeholder="اسمك" value="${esc(draft.hname)}">
    <label class="ui" for="title">اسم المسابقة (اختياري)</label>
    <input id="title" maxlength="40" placeholder="مثلاً: مسابقة حملة الخلف" value="${esc(draft.title || '')}">
  </div>
  <div class="card stack">
    <label class="ui" for="setSel">مجموعة الأسئلة</label>
    <select id="setSel">${info.sets.map(x => `<option value="${x.id}" ${x.id === draft.setId ? 'selected' : ''}>${esc(x.name)} (${ar(x.count)} سؤالاً)</option>`).join('')}</select>
    <label class="ui" for="count">عدد الأسئلة</label>
    <select id="count">${counts.map(n => `<option value="${n}" ${String(draft.count) === String(n) ? 'selected' : ''}>${ar(n)} سؤالاً</option>`).join('')}<option value="all" ${counts.includes(+draft.count) ? '' : 'selected'}>كل أسئلة المجموعة (${ar(set.count)})</option></select>
    <label class="ui" for="timerSel">الوقت لكل سؤال</label>
    <select id="timerSel">${TIMES.map(t => `<option value="${t}" ${+draft.timer === t ? 'selected' : ''}>${t ? ar(t) + ' ثانية' : 'بدون وقت (المقدّم يُظهر الجواب)'}</option>`).join('')}</select>
    <label class="chk"><input type="checkbox" id="shuffle" ${draft.shuffle ? 'checked' : ''}> ترتيب عشوائي للأسئلة</label>
  </div>
  <div class="card stack">
    <h3 class="ui" style="margin:0">المجموعات</h3>
    ${draft.groups.map((g, k) => `<div class="ginp"><input id="g${k}" data-g="${k}" maxlength="24" value="${esc(g)}" aria-label="اسم المجموعة ${ar(k + 1)}"><button data-act="delG" data-k="${k}" aria-label="حذف المجموعة" ${draft.groups.length <= 2 ? 'disabled' : ''}>×</button></div>`).join('')}
    <button class="alt" data-act="addG" ${draft.groups.length >= 10 ? 'disabled' : ''}>إضافة مجموعة</button>
  </div>
  <button class="main" data-act="create">فتح الغرفة</button>
  <p style="text-align:center"><button class="linkbtn" data-act="leave">رجوع</button></p>`;
}
// إيقاف المسابقة أو إلغاء الغرفة: يُطلب كتابة رقم الغرفة للتأكيد
function stopUI(kind, label) {
  if (stopBox !== kind) return `<p style="text-align:center"><button class="linkbtn" data-act="stopAsk" data-k="${kind}">${label}</button></p>`;
  return `<div class="card stack stopbox"><p style="margin:0">للتأكيد اكتب رقم الغرفة <b dir="ltr">${ar(ses.code)}</b></p>
    <input id="stopCode" inputmode="numeric" maxlength="4" dir="ltr" class="codein" autocomplete="off" value="${esc(stopVal)}" aria-label="رقم الغرفة">
    <div class="row"><button class="danger" data-act="stopGo">${kind === 'close' ? 'تأكيد إلغاء الغرفة' : 'تأكيد إيقاف المسابقة'}</button><button class="alt" data-act="stopCancel">تراجع</button></div></div>`;
}
const lonely = () => groups().map((g, k) => k).filter(k => members(k) === 1);
function hostLobby() {
  const G = groups(), P = players(), code = ses.code, url = joinURL(code);
  const by = G.map(() => []); for (const u in P) if (by[P[u].g]) by[P[u].g].push(P[u].name);
  const total = Object.keys(P).length;
  const lone = lonely();
  return `<div class="card" style="text-align:center">
    <p class="muted" style="margin:0">باص رقم ${esc(ar(room.meta.bus || ''))} · رمز الغرفة</p>
    <div class="code">${ar(code)}</div>
    <div class="qr" id="qr"></div>
    <p class="link">${esc(url)}</p>
    <div class="row"><button class="alt" data-act="copy">نسخ الرابط</button><a class="alt" style="display:grid;place-items:center;border-radius:12px;min-height:48px;text-decoration:none;color:inherit;font-family:'Noto Kufi Arabic',sans-serif" href="https://wa.me/?text=${encodeURIComponent('شاركونا مسابقة غريب القرآن 🌙\nرمز الغرفة: ' + code + '\n' + url)}" target="_blank" rel="noopener">إرسال في واتساب</a></div>
  </div>
  <h2>اللاعبون (${ar(total)})</h2>
  <div class="groups" style="margin-bottom:16px">${G.map((g, k) => `<div class="gcol"><h3><span>${esc(g)}</span><span>${ar(by[k].length)} من ${ar(cap())}</span></h3>${by[k].length ? `<ul>${by[k].map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">لا أحد بعد</p>'}</div>`).join('')}</div>
  ${G.some((g, k) => members(k) && members(k) < cap()) ? `<p class="muted" style="text-align:center">مجموعة ناقصة؟ لا بأس: تُحسب نقاطها على أساس ${ar(cap())}، فإذا أجاب كل أفرادها صحاً تأخذ ${ar(cap())} نقاط مثل المجموعة الكاملة.</p>` : ''}
  ${lone.length ? `<p class="warnbox">${lone.map(k => '«' + esc(G[k]) + '»').join(' و')} ${lone.length > 1 ? 'فيها' : 'فيها'} متسابق واحد فقط. لا تبدأ المسابقة حتى ينتقل إليها متسابق آخر، أو ينتقل صاحبها إلى مجموعة أخرى. يستطيع المتسابقون الانتقال من جوالاتهم.</p>` : ''}
  <button class="main" data-act="start" ${total && !lone.length ? '' : 'disabled'}>ابدأ المسابقة</button>
  ${total ? '' : '<p class="muted" style="text-align:center">يظهر زر البدء بعد دخول أول لاعب.</p>'}
  ${stopUI('close', 'إلغاء الغرفة')}`;
}
function hostQuestion() {
  const { o, ans } = thisQ(), P = players(), total = Object.keys(P).length;
  const n = Object.keys(ans).filter(u => P[u]).length;
  if (limit() && total && n >= total && autoFor !== room.state.i) { // أجاب الجميع: أظهر الجواب بعد لحظة
    const i = autoFor = room.state.i;
    setTimeout(() => { if (room.state.phase === 'question' && room.state.i === i) act.reveal(); }, 1500);
  }
  return qHead() + `<div class="opts">${o.a.map((t, k) => `<div class="opt"><b>${L[k]}</b><span>${t}</span></div>`).join('')}</div>
  <p class="big">أجاب ${ar(n)} من ${ar(total)}</p>
  <button class="goldb" data-act="reveal">إظهار الإجابة${limit() ? ' الآن' : ''}</button>
  ${limit() ? '<p class="muted" style="text-align:center">يظهر الجواب تلقائياً عند انتهاء الوقت أو بعد إجابة الجميع.</p>' : ''}
  ${stopUI('end', 'إيقاف المسابقة')}`;
}
function hostReveal() {
  const { st, q, o, ans } = thisQ(), P = players();
  const cnt = [0, 0, 0, 0]; for (const u in ans) if (P[u]) cnt[ans[u]]++;
  const tot = Math.max(1, cnt.reduce((a, b) => a + b, 0));
  const last = st.i >= nQ() - 1;
  return qHead() + `<div class="opts">${o.a.map((t, k) => `<div class="opt${k === o.p ? ' ok' : ''}"><i class="fill" style="width:${cnt[k] / tot * 100}%"></i><b>${L[k]}</b><span>${t}</span><em>${ar(cnt[k])}</em></div>`).join('')}</div>
  ${explain(q, o)}
  <h2>النتيجة</h2>${lead()}${board(null, true, true)}
  <div style="margin-top:16px"><button class="main" data-act="next">${last ? 'عرض النتيجة النهائية' : 'السؤال التالي'}</button></div>
  ${stopUI('end', 'إيقاف المسابقة')}`;
}
function final(myG) {
  const s = scores(), G = groups();
  const top = Math.max(...s), win = G.filter((g, k) => s[k] === top);
  return `<div class="card" style="text-align:center"><p class="muted" style="margin:0">انتهت المسابقة</p>
    <p class="big">${top > 0 ? (win.length > 1 ? 'تعادل: ' : 'الفائز: ') + win.map(esc).join(' و') : 'لا توجد نقاط'}</p></div>
    ${board(myG, false)}`;
}
function hostEnd() {
  const s = scores(), G = groups(), n = shown();
  const idx = G.map((_, k) => k).sort((a, b) => s[b] - s[a]);
  const perQ = Array.from({ length: n }, (_, i) => ({ i, w: qAt(i).w, p: points(i) }));
  return final(null) + `<h2 style="margin-top:22px">التقرير الكامل · باص ${esc(ar(room.meta.bus || ''))}</h2>
  <p class="muted">${ar(n)} سؤالاً. مجموع إجابات كل فرد في كل مجموعة:</p>
  ${idx.map(k => `<div class="card"><h3 class="ui" style="margin:0 0 8px;display:flex;justify-content:space-between;gap:8px"><span>${ar(rankOf(s, k))}. ${esc(G[k])}</span><span>${fmt(s[k])}</span></h3>${teamTotals(k, null)}</div>`).join('')}
  <details class="card"><summary class="ui">نقاط كل سؤال</summary>
    <div class="scroll"><table class="tt"><thead><tr><th>السؤال</th>${idx.map(k => `<th>${esc(G[k])}</th>`).join('')}</tr></thead><tbody>${perQ.map(r => `<tr><td>${ar(r.i + 1)}. ${r.w}</td>${idx.map(k => `<td class="c">${fmt(r.p[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  </details>
  <div class="stack" style="margin-top:16px"><button class="alt" data-act="copyRep">نسخ التقرير (للصقه في واتساب)</button>
  <textarea id="repText" readonly hidden rows="10" style="width:100%;font:15px/1.6 'Noto Naskh Arabic',serif;border-radius:12px;border:2px solid var(--line);padding:10px;background:var(--bg);color:var(--ink)"></textarea>
  <button class="main" data-act="again">مسابقة جديدة</button></div>`;
}
function playerJoin() {
  const G = groups();
  return `<h2>${esc(room.meta.title || 'الانضمام إلى المسابقة')}</h2>
  <div class="card stack">
    <label class="ui" for="pname">اسمك</label>
    <input id="pname" maxlength="30" autocomplete="name" placeholder="اكتب اسمك" value="${esc(join.name)}">
  </div>
  <div class="card stack"><h3 class="ui" style="margin:0">اختر مجموعتك</h3>
    <p class="muted" style="margin:0">في كل مجموعة ${ar(cap())} أفراد بحدٍّ أقصى.</p>
    <div class="groups">${G.map((g, k) => { const n = members(k), full = n >= cap(); return `<button class="gbtn${join.g === k ? ' on' : ''}" data-act="pickG" data-k="${k}" ${full ? 'disabled' : ''}>${esc(g)}<br><small class="muted">${full ? 'مكتملة' : ar(n) + ' من ' + ar(cap())}</small></button>`; }).join('')}</div>
  </div>
  ${G.every((g, k) => members(k) >= cap()) ? '<p class="big" style="color:var(--bad)">كل المجموعات مكتملة، لا يمكن الدخول إلى هذه الغرفة</p>' : ''}
  <button class="main" data-act="join" ${join.g === null || members(join.g) >= cap() ? 'disabled' : ''}>دخول المسابقة</button>
  <p style="text-align:center"><button class="linkbtn" data-act="leave">رجوع</button></p>`;
}
function me() { return ses.me ? players()[ident.uid] : null; }
function playerWait() {
  const m = me(), G = groups(), total = Object.keys(players()).length, alone = members(m.g) === 1;
  const others = lonely().filter(k => k !== m.g);
  return `<div class="card wait"><p class="big">أهلاً ${esc(m.name)}</p>
    <p>مجموعتك: <strong>${esc(G[m.g])}</strong></p>
    <p class="muted">بانتظار أن يبدأ المقدّم المسابقة</p><div><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>
    <p class="muted">في الغرفة الآن ${ar(total)} لاعبًا</p></div>
  ${alone ? '<p class="warnbox">أنت وحدك في مجموعتك. لا تبدأ المسابقة ومجموعة فيها متسابق واحد، فانتقل إلى مجموعة أخرى، أو انتظر من ينضم إليك.</p>' : ''}
  ${others.length ? `<p class="warnbox">${others.map(k => '«' + esc(G[k]) + '»').join(' و')} فيها متسابق واحد، وتقدر تنتقل إليها.</p>` : ''}
  <div class="card stack"><h3 class="ui" style="margin:0">تغيير المجموعة</h3>
    <div class="groups">${G.map((g, k) => { const n = members(k), mine = k === m.g, full = !mine && n >= cap(); return `<button class="gbtn${mine ? ' on' : ''}" data-act="moveG" data-k="${k}" ${mine || full ? 'disabled' : ''}>${esc(g)}<br><small class="muted">${mine ? 'مجموعتك' : full ? 'مكتملة' : ar(n) + ' من ' + ar(cap())}</small></button>`; }).join('')}</div>
  </div>
  <p style="text-align:center">${armBtn('quit', 'خروج من المسابقة')}</p>`;
}
function playerQuestion() {
  const { o, ans } = thisQ(), mine = ans[ident.uid];
  const done = mine !== undefined && mine !== null, late = !done && timeUp();
  return qHead() + `<div class="opts">${o.a.map((t, k) => `<button class="opt${done && mine === k ? ' sel' : ''}" data-act="ans" data-k="${k}" ${done || late ? 'disabled' : ''}><b>${L[k]}</b><span>${t}</span></button>`).join('')}</div>
  ${done ? '<p class="big" style="color:var(--gold)">وصلت إجابتك، انتظر إظهار الجواب</p>' : late ? '<p class="big" style="color:var(--bad)">انتهى الوقت</p>' : '<p class="muted" style="text-align:center">اختر إجابة واحدة، ولا يمكن تغييرها بعد الإرسال.</p>'}
  <p style="text-align:center">${armBtn('quit', 'خروج من المسابقة')}</p>`;
}
function playerReveal() {
  const { st, q, o, ans } = thisQ();
  const rr = res(st.i, ident.uid);           // كما حسبه المقدّم
  let mine = ans[ident.uid];
  if ((mine === undefined || mine === null) && rr === 'ok') mine = o.p;
  const has = rr !== 'none' || (mine !== undefined && mine !== null);
  const ok = rr === 'ok' || mine === o.p;
  const ban = !has ? '<div class="banner none">لم تُجب على هذا السؤال</div>' : ok ? '<div class="banner ok">إجابة صحيحة، أحسنت</div>' : '<div class="banner bad">إجابة غير صحيحة</div>';
  return ban + qHead() + `<div class="opts">${o.a.map((t, k) => `<div class="opt${k === o.p ? ' ok' : has && k === mine ? ' bad' : ''}"><b>${L[k]}</b><span>${t}</span></div>`).join('')}</div>
  ${explain(q, o)}
  <h2>مجموعتك في هذا السؤال</h2>${teamNow(me().g, ident.uid)}
  <h2>النتيجة</h2>${board(me().g, true)}
  <p class="muted" style="text-align:center">انتظر السؤال التالي من المقدّم</p>
  <p style="text-align:center">${armBtn('quit', 'خروج من المسابقة')}</p>`;
}

/* ---------- الرسم ---------- */
function render() {
  try { draw(); }
  catch (e) {
    console.error(e);
    $('app').innerHTML = '<div class="card"><p class="big">حدث خطأ في العرض</p><p class="muted" style="text-align:center">اضغط الزر لإعادة التحميل، وستعود إلى مكانك.</p><button class="main" data-act="reload">إعادة التحميل</button></div>';
  }
}
let endT = null;
function draw() {
  const app = $('app');
  const focus = document.activeElement && document.activeElement.id;
  let h;
  if (ses.role === 'setup') h = setup();
  else if (!ses.role) h = home();
  else if (room === undefined) h = '<p class="muted ui">جارٍ الاتصال بالغرفة…</p>';
  else if (!room || !room.meta) {
    h = `<div class="card"><p class="big">لا توجد مسابقة بهذا الرمز</p><p class="muted" style="text-align:center">تأكّد من الرمز، أو ربما أنهى المقدّم المسابقة.</p><button class="main" data-act="leave">رجوع</button></div>`;
  } else if (isHost()) {
    const ph = room.state ? room.state.phase : 'lobby';
    h = ph === 'lobby' ? hostLobby() : ph === 'question' ? hostQuestion() : ph === 'reveal' ? hostReveal() : hostEnd();
  } else {
    const ph = room.state ? room.state.phase : 'lobby';
    h = !me() ? (ph === 'end' ? final(null) : playerJoin()) : ph === 'lobby' ? playerWait() : ph === 'question' ? playerQuestion() : ph === 'reveal' ? playerReveal() : final(me().g) + `<h2 style="margin-top:22px">مجموعتك: نتيجة كل فرد</h2><p class="muted">من ${ar(shown())} سؤالاً</p>${teamTotals(me().g, ident.uid)}` + '<p style="text-align:center"><button class="linkbtn" data-act="leave">خروج</button></p>';
  }
  app.innerHTML = h;
  // انتهت المسابقة: النتائج صارت ثابتة، فنغلق الاتصال بعد لحظة
  if (room && room.state && room.state.phase === 'end' && listening && !endT) endT = setTimeout(() => { endT = null; if (room && room.state && room.state.phase === 'end') unwatch(); }, 4000);
  connBar();
  if (focus && $(focus) && /^(code|pname|title|bus|hname|stopCode|g\d+)$/.test(focus)) { const el = $(focus); el.focus(); const v = el.value; el.setSelectionRange?.(v.length, v.length); }
  if ($('timer')) tick();
  const qr = $('qr');
  if (qr && window.QRCode) new window.QRCode(qr, { text: joinURL(ses.code), width: 200, height: 200, colorDark: '#0f5f62', colorLight: '#ffffff' });
}

/* ---------- الأفعال ---------- */
const act = {
  goJoin() {
    const c = ($('code').value || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
    if (c.length !== 4) return toast('الرمز أربعة أرقام');
    setSes({ role: 'player', code: c }); join = { g: null, name: join.name }; watch(c);
  },
  setup() {
    setSes({ role: 'setup' }); info = null; render();
    BE.info().then(i => { info = i; render(); }).catch(e => { fail(e); setSes({ role: null }); render(); });
  },
  addG() { draft.groups.push('المجموعة ' + ar(draft.groups.length + 1)); render(); },
  delG(el) { draft.groups.splice(+el.dataset.k, 1); render(); },
  async create(el) {
    const G = draft.groups.map(g => g.trim()).filter(Boolean);
    const bus = String(draft.bus || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim(), hname = String(draft.hname || '').trim();
    if (!bus) { toast('اكتب رقم الباص'); $('bus').focus(); return; }
    if (!hname) { toast('اكتب اسم إداري الباص'); $('hname').focus(); return; }
    if (G.length < 2) return toast('اكتب اسمين لمجموعتين على الأقل');
    const set = info.sets.find(x => x.id === draft.setId);
    el.disabled = true;
    try {
      let list = (await BE.setQuestions(set.id)) || [];
      if (!list.length) throw new Error('empty set');
      list = list.slice();
      if (draft.shuffle) shuffle(list);
      if (draft.count !== 'all') list = list.slice(0, +draft.count);
      const qs = buildQs(list);
      const meta = { groups: G, title: (draft.title || '').trim(), timer: +draft.timer || 0, max: MAX, bus, host: hname, set: { id: set.id, name: set.name }, n: qs.length };
      const key = randKey();
      let code = null;
      for (let t = 0; t < 8 && !code; t++) {
        const c = String(1000 + Math.floor(Math.random() * 9000)), r = await BE.create(c, key, meta, qs);
        if (r === 'ok') code = c;
        else if (r === 'closed') { info.open = false; el.disabled = false; render(); return; }
        else if (r !== 'dup') throw new Error(r);
      }
      if (!code) throw new Error('no code');
      keep('khalaf-draft', { bus, hname, groups: G, timer: draft.timer, setId: draft.setId, count: draft.count, shuffle: draft.shuffle });
      stopBox = null; stopVal = '';
      setSes({ role: 'host', code, key }); watch(code);
    } catch (e) { el.disabled = false; fail(e); }
  },
  copyRep() {
    const t = reportText(), box = $('repText');
    box.value = t;
    navigator.clipboard?.writeText(t).then(() => toast('نُسخ التقرير، الصقه في واتساب'), () => { box.hidden = false; box.select(); toast('انسخ التقرير من المربع'); });
    if (!navigator.clipboard) { box.hidden = false; box.select(); }
  },
  copy() { navigator.clipboard?.writeText(joinURL(ses.code)).then(() => toast('نُسخ الرابط'), () => toast('انسخ الرابط الظاهر تحت الرمز')); },
  start(el) { if (el) el.disabled = true; publish({ phase: 'question', i: 0 }).catch(e => { fail(e); render(); }); },
  async reveal() {
    if (room.state.phase !== 'question' || busy) return;
    busy = true;
    try { // نتأكد أن كل الإجابات التي وصلت للخادم عندنا قبل الحساب
      const an = await BE.answers(ses.code);
      an.forEach(a => { (room.answers[a.pos] = room.answers[a.pos] || {})[a.uid] = a.k; });
    } catch (e) { }
    busy = false;
    if (room.state.phase === 'question') publish({ ...room.state, phase: 'reveal' }).catch(e => { fail(e); render(); });
  },
  next(el) {
    if (busy) return; if (el) el.disabled = true;
    const i = room.state.i + 1;
    publish(i < nQ() ? { phase: 'question', i } : { ...room.state, phase: 'end' }).catch(e => { fail(e); render(); });
  },
  stopAsk(el) { stopBox = el.dataset.k; stopVal = ''; render(); const i = $('stopCode'); if (i) i.focus(); },
  stopCancel() { stopBox = null; stopVal = ''; render(); },
  stopGo() {
    const v = String(stopVal || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
    if (v !== ses.code) { toast('الرقم غير صحيح، اكتب رقم الغرفة ' + ar(ses.code)); return; }
    const kind = stopBox; stopBox = null; stopVal = '';
    if (kind === 'close') { publish({ ...room.state, phase: 'end' }).catch(() => { }); act.leave(); }
    else publish({ ...room.state, phase: 'end', skip: room.state.phase === 'question' }).catch(fail);
  },
  async moveG(el) {
    const g = +el.dataset.k; el.disabled = true;
    try {
      const r = await BE.move(ses.code, ident.uid, ident.key, g);
      if (r === 'ok') { setSes({ ...ses, me: { ...ses.me, g } }); toast('انتقلت إلى «' + groups()[g] + '»'); }
      else if (r === 'full') toast('هذه المجموعة مكتملة');
      else if (r === 'closed') toast('بدأت المسابقة، لا يمكن تغيير المجموعة الآن');
      else toast('تعذّر الانتقال');
    } catch (e) { fail(e); }
    render();
  },
  async quit() {
    if (!armed('quit')) return;
    try { await BE.leave(ses.code, ident.uid, ident.key); } catch (e) { }
    act.leave();
  },
  again() { draft.groups = groups().slice(); draft.timer = limit(); act.leave(); act.setup(); },
  pickG(el) { join.g = +el.dataset.k; render(); },
  async join(el) {
    const name = ($('pname').value || '').trim().slice(0, 30);
    if (!name) { toast('اكتب اسمك أولاً'); $('pname').focus(); return; }
    if (members(join.g) >= cap()) { toast('اكتملت هذه المجموعة، اختر مجموعة أخرى'); join.g = null; render(); return; }
    el.disabled = true;
    try {
      const r = await BE.join(ses.code, ident.uid, ident.key, name, join.g);
      if (r === 'ok') { setSes({ ...ses, me: { name, g: join.g }, ans: {} }); render(); }
      else if (r === 'full') { toast('اكتملت هذه المجموعة، اختر مجموعة أخرى'); join.g = null; fetchRoom(ses.code).catch(() => render()); }
      else if (r === 'noroom') { room = null; render(); }
      else { el.disabled = false; toast('تعذّر الدخول، حاول مرة أخرى'); }
    } catch (e) { el.disabled = false; fail(e); }
  },
  async ans(el) {
    const st = room.state, k = +el.dataset.k, pos = st.i;
    if (st.phase !== 'question' || timeUp() || myAns(pos) !== null) return;
    document.querySelectorAll('[data-act=ans]').forEach(b => (b.disabled = true));
    el.classList.add('sel');
    try {
      const r = await BE.answer(ses.code, ident.uid, ident.key, pos, k);
      if (r === 'ok' || r === 'dup') setSes({ ...ses, ans: { ...(ses.ans || {}), [pos]: k } });
      else if (r === 'late') toast('انتهى الوقت قبل وصول إجابتك');
      else if (r === 'closed') toast('انتهى هذا السؤال');
      else toast('تعذّر إرسال الإجابة');
      render();
    } catch (e) { fail(e); render(); }
  },
  reload() { location.reload(); },
  leave() { unwatch(); room = undefined; stopBox = null; stopVal = ''; setSes({ role: null }); homeCode = ''; history.replaceState(null, '', location.pathname); render(); }
};
// تأكيد بالضغط مرتين على الزر نفسه: أول ضغطة تحوّل الزر نفسه إلى «اضغط مرة أخرى للتأكيد»
let arm = { k: null, t: 0 };
const isArmed = k => arm.k === k && Date.now() - arm.t < 4000;
function armBtn(k, label) { return isArmed(k) ? `<button class="linkbtn armed" data-act="${k}">اضغط مرة أخرى للتأكيد</button>` : `<button class="linkbtn" data-act="${k}">${label}</button>`; }
function armed(k) {
  if (isArmed(k)) { arm = { k: null, t: 0 }; return true; }
  arm = { k, t: Date.now() }; render();
  setTimeout(() => { if (arm.k === k && !isArmed(k)) { arm = { k: null, t: 0 }; render(); } }, 4100);
  return false;
}

document.addEventListener('click', e => {
  try { beepCtx = beepCtx || new (window.AudioContext || window.webkitAudioContext)(); if (beepCtx.state === 'suspended') beepCtx.resume(); } catch (x) { }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || !act[el.dataset.act]) return;
  act[el.dataset.act](el);
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.g !== undefined) draft.groups[+t.dataset.g] = t.value;
  else if (t.id === 'title') draft.title = t.value;
  else if (t.id === 'pname') join.name = t.value;
  else if (t.id === 'code') homeCode = t.value;
  else if (t.id === 'bus') draft.bus = t.value;
  else if (t.id === 'hname') draft.hname = t.value;
  else if (t.id === 'stopCode') stopVal = t.value;
});
document.addEventListener('change', e => {
  if (e.target.id === 'shuffle') draft.shuffle = e.target.checked;
  if (e.target.id === 'timerSel') draft.timer = +e.target.value;
  if (e.target.id === 'setSel') { draft.setId = +e.target.value; draft.count = 'all'; render(); }
  if (e.target.id === 'count') draft.count = e.target.value === 'all' ? 'all' : +e.target.value;
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'code') act.goJoin();
  if (e.target.id === 'stopCode') act.stopGo();
  if (e.target.id === 'pname' && join.g !== null) act.join($('app').querySelector('[data-act=join]'));
});

/* ---------- البدء ---------- */
(async () => {
  try { BE = await makeBackend(supabaseConfig); }
  catch (e) { console.error(e); $('app').innerHTML = '<div class="card"><p class="big">تعذّر الاتصال</p><p class="muted" style="text-align:center">تأكّد من الإنترنت ثم أعد تحميل الصفحة.</p><button class="main" data-act="reload">إعادة التحميل</button></div>'; return; }
  $('demo').hidden = !BE.demo;
  BE.info().then(i => { busOpen = i.bus_open !== false; try { localStorage.setItem('khalaf-bus-open', busOpen ? '1' : '0'); } catch (e) { } if (!ses.role) render(); }).catch(() => { });
  const qc = homeCode.replace(/\D/g, '');
  if (qc.length === 4 && !(ses.role && ses.code === qc)) setSes({ role: 'player', code: qc });
  if ((ses.role === 'host' || ses.role === 'player') && ses.code) watch(ses.code);
  else if (ses.role === 'setup') act.setup();
  else render();
})();
