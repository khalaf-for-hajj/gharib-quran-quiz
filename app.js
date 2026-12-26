// مسابقة غريب القرآن — النسخة الجماعية المباشرة (مقدّم + لاعبون)
import { firebaseConfig } from './config.js';
import { Q } from './questions.js?v=9';

const L = ['أ', 'ب', 'ج', 'د'];
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
const $ = id => document.getElementById(id);
const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mark = v => v.replace(/\[\[(.+?)\]\]/g, '<mark>$1</mark>');
// ترتيب الخيارات ثابت لكل سؤال، فيراه المقدّم واللاعبون بالترتيب نفسه
const O = Q.map((q, i) => { const a = q.d.slice(), p = (i * 5 + 2) % 4; a.splice(p, 0, q.c); return { a, p }; });

/* ---------- قاعدة البيانات: Firebase، أو وضع تجريبي محلي ---------- */
async function makeDB() {
  if (firebaseConfig.apiKey) {
    const A = await import(FB + 'firebase-app.js');
    const D = await import(FB + 'firebase-database.js');
    const U = await import(FB + 'firebase-auth.js');
    const app = A.initializeApp(firebaseConfig);
    const cred = await U.signInAnonymously(U.getAuth(app));
    const db = D.getDatabase(app);
    // لا نفتح اتصالاً بقاعدة البيانات إلا عند الحاجة، لأن الخطة المجانية تسمح بـ١٠٠ اتصال فقط في الوقت نفسه
    D.goOffline(db);
    let off = 0; // فرق ساعة الجهاز عن ساعة الخادم، حتى يتطابق المؤقت عند الجميع
    D.onValue(D.ref(db, '.info/serverTimeOffset'), s => (off = s.val() || 0));
    return {
      uid: cred.user.uid, demo: false,
      now: () => Date.now() + off,
      ts: () => D.serverTimestamp(),
      get: async p => (await D.get(D.ref(db, p))).val(),
      set: (p, v) => D.set(D.ref(db, p), v),
      update: (p, v) => D.update(D.ref(db, p), v),
      on: (p, cb) => D.onValue(D.ref(db, p), s => cb(s.val())),
      onConn: cb => D.onValue(D.ref(db, '.info/connected'), s => cb(!!s.val())),
      reconnect: () => { D.goOffline(db); D.goOnline(db); },
      online: () => D.goOnline(db),
      offline: () => D.goOffline(db)
    };
  }
  const K = 'khalaf-demo-db';
  const read = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  const at = (o, p) => p.split('/').filter(Boolean).reduce((x, k) => (x == null ? undefined : x[k]), o);
  const put = (o, p, v) => {
    const ks = p.split('/').filter(Boolean); let x = o;
    ks.slice(0, -1).forEach(k => { if (typeof x[k] !== 'object' || x[k] === null) x[k] = {}; x = x[k]; });
    if (v === null || v === undefined) delete x[ks[ks.length - 1]]; else x[ks[ks.length - 1]] = v;
  };
  const subs = new Set();
  const fire = () => { const t = read(); subs.forEach(s => s.cb(JSON.parse(JSON.stringify(at(t, s.p) ?? null)))); };
  addEventListener('storage', e => { if (e.key === K) fire(); });
  const save = t => { localStorage.setItem(K, JSON.stringify(t)); setTimeout(fire, 0); };
  let uid = sessionStorage.getItem('khalaf-demo-uid');
  if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('khalaf-demo-uid', uid); }
  return {
    uid, demo: true,
    now: () => Date.now(),
    ts: () => Date.now(),
    get: async p => at(read(), p) ?? null,
    set: async (p, v) => { const t = read(); put(t, p, v); save(t); },
    update: async (p, v) => { const t = read(); for (const k in v) put(t, p + '/' + k, v[k]); save(t); },
    on: (p, cb) => { const s = { p, cb }; subs.add(s); setTimeout(() => cb(at(read(), p) ?? null), 0); return () => subs.delete(s); },
    onConn: cb => cb(true),
    reconnect: () => fire(),
    online: () => { },
    offline: () => { }
  };
}

/* ---------- الحالة ---------- */
let DB = null, room = null, unsub = null;
let ses = loadSes();            // { role: 'host' | 'player' | 'setup' | null, code }
let draft = { groups: ['المجموعة الأولى', 'المجموعة الثانية'], count: 20, shuffle: true, timer: 30 };
let join = { g: null, name: '' };
let homeCode = new URLSearchParams(location.search).get('r') || '';

// في الوضع التجريبي تُحفظ الجلسة لكل نافذة على حدة، حتى يكون المقدّم واللاعب في نافذتين مختلفتين
function store() { try { return firebaseConfig.apiKey ? localStorage : sessionStorage; } catch (e) { return null; } }
function loadSes() { try { return JSON.parse(store().getItem('khalaf-session')) || { role: null }; } catch (e) { return { role: null }; } }
function setSes(s) { ses = s; try { store().setItem('khalaf-session', JSON.stringify(s)); } catch (e) { } }
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 3500); }
const fail = e => { console.error(e); toast('تعذّر الحفظ، تأكّد من الاتصال بالإنترنت وحاول مرة أخرى'); };

let want = false; // هل نحتاج الاتصال الآن؟
function goOn() { if (!want) { want = true; DB.online(); } }
function goOff() { if (want) { want = false; DB.offline(); } connBar(); }
function watch(code, keep) { // keep: أبقِ الشاشة الحالية حتى تصل البيانات الجديدة
  goOn();
  if (unsub) unsub();
  if (!keep) room = undefined;
  unsub = DB.on('rooms/' + code, v => { room = v; lastSync = Date.now(); render(); });
}

/* ---------- حماية الاتصال ----------
   في الباص والجوال تنقطع الشبكة أو تتبدّل بين الأبراج، وقد يبقى الاتصال «ميتاً» بصمت،
   أو يُقفل الجوال شاشته. هنا: مؤشر للاتصال، وإعادة اتصال عند الرجوع للصفحة،
   وفحص دوري يتأكد أن حالة الغرفة عندنا هي نفسها في الخادم */
let lastSync = 0, online = false, checking = false;
function connBar() {
  const el = $('conn'); if (!el) return;
  el.hidden = online || !want || !ses.code;
}
function resync(force) {
  if (!DB || !ses.code || !(ses.role === 'host' || ses.role === 'player')) return;
  if (!want && room && room.state && room.state.phase === 'end') return; // المسابقة انتهت، لا داعي للاتصال
  if (force) { DB.reconnect(); watch(ses.code, true); return; }
  if (checking) return;
  checking = true;
  const t = setTimeout(() => { checking = false; DB.reconnect(); watch(ses.code, true); }, 6000); // لم يرد الخادم خلال ٦ ثوانٍ
  DB.get('rooms/' + ses.code + '/state').then(st => {
    clearTimeout(t); checking = false;
    const mine = room && room.state;
    if (st && (!mine || st.phase !== mine.phase || st.i !== mine.i)) watch(ses.code, true); // الحالة عندنا قديمة
  }).catch(() => { clearTimeout(t); checking = false; });
}
// إذا بقيت الصفحة في الخلفية أكثر من ٤٥ ثانية نغلق الاتصال لنوفّر مكاناً لغيرنا، ونعيده عند الرجوع
let hideT = null;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { clearTimeout(hideT); resync(true); }
  else { clearTimeout(hideT); hideT = setTimeout(() => { if (document.visibilityState === 'hidden') goOff(); }, 45000); }
});
addEventListener('online', () => resync(true));
addEventListener('pageshow', e => { if (e.persisted) resync(true); });
setInterval(() => { if (document.visibilityState === 'visible') resync(false); }, 8000);

/* ---------- حسابات ---------- */
const order = () => room.meta.order;
const MAX = 4; // الحد الأقصى لأفراد كل مجموعة
const cap = () => +(room && room.meta && room.meta.max) || MAX;
function members(k) { const P = players(); return Object.keys(P).filter(u => P[u].g === k).length; }
const groups = () => room.meta.groups || [];
const players = () => room.players || {};
// سؤال لم يظهر جوابه (أُنهيت المسابقة أثناءه) لا يُحسب
function counted(pos) { const st = room.state; return pos < st.i || (pos === st.i && st.phase !== 'question' && !st.skip); }
// نقاط سؤال واحد: كل إجابة صحيحة نقطة، والمجموعة الناقصة تُحسب على أساس ٤
// (صحيح × ٤ ÷ عدد أفرادها)، فمجموعة من ٣ أجاب كلهم صح تأخذ ٤ مثل المجموعة الكاملة
function points(pos) {
  const G = groups(), P = players(), ans = (room.answers || {})[pos] || {}, cp = O[order()[pos]].p;
  const right = G.map(() => 0);
  for (const u in ans) if (ans[u] === cp && P[u]) right[P[u].g]++;
  return right.map((c, k) => { const n = members(k); return n ? c * cap() / n : 0; });
}
// مجموع النقاط لكل مجموعة عن الأسئلة التي قبل upto (أو كل ما ظهر جوابه)
function scores(upto) {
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
  const a = ((room.answers || {})[pos] || {})[u];
  if (a === undefined || a === null) return 'none';
  return a === O[order()[pos]].p ? 'ok' : 'bad';
}
const RES = { ok: 'صح', bad: 'خطأ', none: 'لم يُجب' };
// أفراد مجموعة بترتيب دخولهم
function team(k) { const P = players(); return Object.keys(P).filter(u => P[u].g === k).sort((a, b) => (P[a].t || 0) - (P[b].t || 0)).map(u => ({ u, name: P[u].name })); }
// عدد الأسئلة التي ظهر جوابها
function shown() { let n = 0; for (let i = 0; i < order().length; i++) if (counted(i)) n++; return n; }
// إحصائية لاعب على كل الأسئلة التي ظهر جوابها
function stat(u) { const t = { ok: 0, bad: 0, none: 0 }; for (let i = 0, n = shown(); i < n; i++) t[res(i, u)]++; return t; }
const fmt = v => ar(Math.round(v * 10) / 10).replace('.', '٫');
function thisQ() {
  const st = room.state, qi = order()[st.i], ans = (room.answers || {})[st.i] || {};
  return { st, qi, q: Q[qi], o: O[qi], ans };
}
function gain() { return points(room.state.i); } // نقاط السؤال الحالي لكل مجموعة

/* ---------- المؤقت ---------- */
const TIMES = [0, 15, 20, 30, 45, 60];
const limit = () => +(room && room.meta && room.meta.timer) || 0;
function left() { // الثواني المتبقية، أو null إذا لا يوجد مؤقت
  const st = room && room.state, T = limit();
  if (!T || !st || st.phase !== 'question' || typeof st.t0 !== 'number') return null;
  return Math.max(0, T - (DB.now() - st.t0) / 1000);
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
    const T = limit();
    $('tnum').textContent = ar(Math.ceil(r));
    $('tbar').style.width = (r / T * 100) + '%';
    el.classList.toggle('warn', r <= 5);
  }
  if (r === 0 && doneFor !== room.state.i) {      // انتهى الوقت: مرة واحدة لكل سؤال
    doneFor = room.state.i; beep();
    if (ses.role === 'host') act.reveal(); else render();
  }
}
setInterval(() => { if (DB && room && room.state && room.state.phase === 'question') tick(); }, 250);

/* ---------- قطع الواجهة ---------- */
function qHead() {
  const { st, q } = thisQ(), n = order().length;
  return `<div class="top ui"><span>السؤال ${ar(st.i + 1)} من ${ar(n)}</span><span>${esc(room.meta.title || '')}</span></div>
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
  const rows = G.map((name, k) => ({ name, k, v: s[k] })).sort((a, b) => b.v - a.v);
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
  <p class="muted" style="text-align:center"><a href="bus.html" style="color:inherit">وضع الجهاز الواحد (للباص)</a></p>`;
}
function setup() {
  return `<h2>إعداد المسابقة</h2>
  <div class="card stack">
    <label class="ui" for="title">اسم المسابقة (اختياري)</label>
    <input id="title" maxlength="40" placeholder="مثلاً: مسابقة حملة الخلف" value="${esc(draft.title || '')}">
  </div>
  <div class="card stack">
    <h3 class="ui" style="margin:0">المجموعات</h3>
    ${draft.groups.map((g, k) => `<div class="ginp"><input id="g${k}" data-g="${k}" maxlength="24" value="${esc(g)}" aria-label="اسم المجموعة ${ar(k + 1)}"><button data-act="delG" data-k="${k}" aria-label="حذف المجموعة" ${draft.groups.length <= 2 ? 'disabled' : ''}>×</button></div>`).join('')}
    <button class="alt" data-act="addG" ${draft.groups.length >= 10 ? 'disabled' : ''}>إضافة مجموعة</button>
  </div>
  <div class="card stack">
    <label class="ui" for="count">عدد الأسئلة</label>
    <select id="count">${[10, 20, 30, Q.length].map(n => `<option value="${n}" ${+draft.count === n ? 'selected' : ''}>${n === Q.length ? 'كل الأسئلة (' + ar(n) + ')' : ar(n) + ' سؤالاً'}</option>`).join('')}</select>
    <label class="ui" for="timerSel">الوقت لكل سؤال</label>
    <select id="timerSel">${TIMES.map(t => `<option value="${t}" ${+draft.timer === t ? 'selected' : ''}>${t ? ar(t) + ' ثانية' : 'بدون وقت (المقدّم يُظهر الجواب)'}</option>`).join('')}</select>
    <label class="chk"><input type="checkbox" id="shuffle" ${draft.shuffle ? 'checked' : ''}> ترتيب عشوائي للأسئلة</label>
  </div>
  <button class="main" data-act="create">فتح الغرفة</button>
  <p style="text-align:center"><button class="linkbtn" data-act="leave">رجوع</button></p>`;
}
function hostLobby() {
  const G = groups(), P = players(), code = ses.code, url = joinURL(code);
  const by = G.map(() => []); for (const u in P) if (by[P[u].g]) by[P[u].g].push(P[u].name);
  const total = Object.keys(P).length;
  return `<div class="card" style="text-align:center">
    <p class="muted" style="margin:0">رمز الغرفة</p>
    <div class="code">${ar(code)}</div>
    <div class="qr" id="qr"></div>
    <p class="link">${esc(url)}</p>
    <div class="row"><button class="alt" data-act="copy">نسخ الرابط</button><a class="alt" style="display:grid;place-items:center;border-radius:12px;min-height:48px;text-decoration:none;color:inherit;font-family:'Noto Kufi Arabic',sans-serif" href="https://wa.me/?text=${encodeURIComponent('شاركونا مسابقة غريب القرآن 🌙\nرمز الغرفة: ' + code + '\n' + url)}" target="_blank" rel="noopener">إرسال في واتساب</a></div>
  </div>
  <h2>اللاعبون (${ar(total)})</h2>
  <div class="groups" style="margin-bottom:16px">${G.map((g, k) => `<div class="gcol"><h3><span>${esc(g)}</span><span>${ar(by[k].length)} من ${ar(cap())}</span></h3>${by[k].length ? `<ul>${by[k].map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">لا أحد بعد</p>'}</div>`).join('')}</div>
  ${G.some((g, k) => members(k) && members(k) < cap()) ? `<p class="muted" style="text-align:center">مجموعة ناقصة؟ لا بأس: تُحسب نقاطها على أساس ${ar(cap())}، فإذا أجاب كل أفرادها صحاً تأخذ ${ar(cap())} نقاط مثل المجموعة الكاملة.</p>` : ''}
  <button class="main" data-act="start" ${total ? '' : 'disabled'}>ابدأ المسابقة</button>
  ${total ? '' : '<p class="muted" style="text-align:center">يظهر زر البدء بعد دخول أول لاعب.</p>'}
  <p style="text-align:center">${armBtn('close', 'إلغاء الغرفة')}</p>`;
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
  <p style="text-align:center">${armBtn('end', 'إنهاء المسابقة الآن')}</p>`;
}
function hostReveal() {
  const { st, q, o, ans } = thisQ(), P = players();
  const cnt = [0, 0, 0, 0]; for (const u in ans) if (P[u]) cnt[ans[u]]++;
  const tot = Math.max(1, cnt.reduce((a, b) => a + b, 0));
  const last = st.i >= order().length - 1;
  return qHead() + `<div class="opts">${o.a.map((t, k) => `<div class="opt${k === o.p ? ' ok' : ''}"><i class="fill" style="width:${cnt[k] / tot * 100}%"></i><b>${L[k]}</b><span>${t}</span><em>${ar(cnt[k])}</em></div>`).join('')}</div>
  ${explain(q, o)}
  <h2>النتيجة</h2>${lead()}${board(null, true, true)}
  <div style="margin-top:16px"><button class="main" data-act="next">${last ? 'عرض النتيجة النهائية' : 'السؤال التالي'}</button></div>`;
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
  const perQ = Array.from({ length: n }, (_, i) => ({ i, w: Q[order()[i]].w, p: points(i) }));
  return final(null) + `<h2 style="margin-top:22px">التقرير الكامل</h2>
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
function me() { return players()[DB.uid]; }
function playerWait() {
  const m = me(), total = Object.keys(players()).length;
  return `<div class="card wait"><p class="big">أهلاً ${esc(m.name)}</p>
    <p>مجموعتك: <strong>${esc(groups()[m.g])}</strong></p>
    <p class="muted">بانتظار أن يبدأ المقدّم المسابقة</p><div><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>
    <p class="muted">في الغرفة الآن ${ar(total)} لاعبًا</p></div>
    <p style="text-align:center"><button class="linkbtn" data-act="leave">خروج</button></p>`;
}
function playerQuestion() {
  const { o, ans } = thisQ(), mine = ans[DB.uid];
  const done = mine !== undefined && mine !== null, late = !done && timeUp();
  return qHead() + `<div class="opts">${o.a.map((t, k) => `<button class="opt${done && mine === k ? ' sel' : ''}" data-act="ans" data-k="${k}" ${done || late ? 'disabled' : ''}><b>${L[k]}</b><span>${t}</span></button>`).join('')}</div>
  ${done ? '<p class="big" style="color:var(--gold)">وصلت إجابتك، انتظر إظهار الجواب</p>' : late ? '<p class="big" style="color:var(--bad)">انتهى الوقت</p>' : '<p class="muted" style="text-align:center">اختر إجابة واحدة، ولا يمكن تغييرها بعد الإرسال.</p>'}`;
}
function playerReveal() {
  const { q, o, ans } = thisQ(), mine = ans[DB.uid];
  const has = mine !== undefined && mine !== null;
  const ban = !has ? '<div class="banner none">لم تُجب على هذا السؤال</div>' : mine === o.p ? '<div class="banner ok">إجابة صحيحة، أحسنت</div>' : '<div class="banner bad">إجابة غير صحيحة</div>';
  return ban + qHead() + `<div class="opts">${o.a.map((t, k) => `<div class="opt${k === o.p ? ' ok' : has && k === mine ? ' bad' : ''}"><b>${L[k]}</b><span>${t}</span></div>`).join('')}</div>
  ${explain(q, o)}
  <h2>مجموعتك في هذا السؤال</h2>${teamNow(me().g, DB.uid)}
  <h2>النتيجة</h2>${board(me().g, true)}
  <p class="muted" style="text-align:center">انتظر السؤال التالي من المقدّم</p>`;
}

/* ---------- الرسم ---------- */
function render() {
  try { draw(); }
  catch (e) {
    console.error(e);
    $('app').innerHTML = '<div class="card"><p class="big">حدث خطأ في العرض</p><p class="muted" style="text-align:center">اضغط الزر لإعادة التحميل، وستعود إلى مكانك.</p><button class="main" data-act="reload">إعادة التحميل</button></div>';
  }
}
function draw() {
  const app = $('app');
  const focus = document.activeElement && document.activeElement.id;
  let h;
  if (ses.role === 'setup') h = setup();
  else if (!ses.role) h = home();
  else if (room === undefined) h = '<p class="muted ui">جارٍ الاتصال بالغرفة…</p>';
  else if (!room || !room.meta) {
    h = `<div class="card"><p class="big">لا توجد مسابقة بهذا الرمز</p><p class="muted" style="text-align:center">تأكّد من الرمز، أو ربما أنهى المقدّم المسابقة.</p><button class="main" data-act="leave">رجوع</button></div>`;
  } else if (ses.role === 'host') {
    const ph = room.state ? room.state.phase : 'lobby';
    h = ph === 'lobby' ? hostLobby() : ph === 'question' ? hostQuestion() : ph === 'reveal' ? hostReveal() : hostEnd();
  } else {
    const ph = room.state ? room.state.phase : 'lobby';
    h = !me() ? (ph === 'end' ? final(null) : playerJoin()) : ph === 'lobby' ? playerWait() : ph === 'question' ? playerQuestion() : ph === 'reveal' ? playerReveal() : final(me().g) + `<h2 style="margin-top:22px">مجموعتك: نتيجة كل فرد</h2><p class="muted">من ${ar(shown())} سؤالاً</p>${teamTotals(me().g, DB.uid)}` + '<p style="text-align:center"><button class="linkbtn" data-act="leave">خروج</button></p>';
  }
  app.innerHTML = h;
  // انتهت المسابقة: النتائج صارت ثابتة، فنغلق الاتصال بعد لحظة
  if (room && room.state && room.state.phase === 'end' && want) setTimeout(() => { if (room && room.state && room.state.phase === 'end') goOff(); }, 3000);
  connBar();
  if (focus && $(focus) && /^(code|pname|title|g\d+)$/.test(focus)) { const el = $(focus); el.focus(); const v = el.value; el.setSelectionRange?.(v.length, v.length); }
  if ($('timer')) tick();
  const qr = $('qr');
  if (qr && window.QRCode) new window.QRCode(qr, { text: joinURL(ses.code), width: 200, height: 200, colorDark: '#0f5f62', colorLight: '#ffffff' });
}

/* ---------- الأفعال ---------- */
const R = p => 'rooms/' + ses.code + (p ? '/' + p : '');
const act = {
  goJoin() {
    const c = ($('code').value || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');
    if (c.length !== 4) return toast('الرمز أربعة أرقام');
    setSes({ role: 'player', code: c }); join = { g: null, name: join.name }; watch(c); render();
  },
  setup() { setSes({ role: 'setup' }); render(); },
  addG() { draft.groups.push('المجموعة ' + ar(draft.groups.length + 1)); render(); },
  delG(el) { draft.groups.splice(+el.dataset.k, 1); render(); },
  async create(el) {
    const G = draft.groups.map(g => g.trim()).filter(Boolean);
    if (G.length < 2) return toast('اكتب اسمين لمجموعتين على الأقل');
    let idx = Q.map((_, i) => i);
    if (draft.shuffle) for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    idx = idx.slice(0, +draft.count);
    el.disabled = true;
    goOn();
    try {
      let code;
      for (let t = 0; t < 8; t++) { const c = String(1000 + Math.floor(Math.random() * 9000)); if (!(await DB.get('rooms/' + c + '/meta'))) { code = c; break; } }
      if (!code) throw new Error('no code');
      await DB.set('rooms/' + code + '/meta', { host: DB.uid, groups: G, order: idx, title: (draft.title || '').trim(), timer: +draft.timer || 0, max: MAX, created: Date.now() });
      await DB.set('rooms/' + code + '/state', { phase: 'lobby', i: 0, qkey: '0' });
      setSes({ role: 'host', code }); watch(code);
    } catch (e) { el.disabled = false; fail(e); }
  },
  copyRep() {
    const t = reportText(), box = $('repText');
    box.value = t;
    navigator.clipboard?.writeText(t).then(() => toast('نُسخ التقرير، الصقه في واتساب'), () => { box.hidden = false; box.select(); toast('انسخ التقرير من المربع'); });
    if (!navigator.clipboard) { box.hidden = false; box.select(); }
  },
  copy() { navigator.clipboard?.writeText(joinURL(ses.code)).then(() => toast('نُسخ الرابط'), () => toast('انسخ الرابط الظاهر تحت الرمز')); },
  start() { DB.set(R('state'), { phase: 'question', i: 0, qkey: '0', t0: DB.ts() }).catch(fail); },
  reveal() { if (room.state.phase === 'question') DB.set(R('state'), { ...room.state, phase: 'reveal' }).catch(fail); },
  next() {
    const i = room.state.i + 1;
    DB.set(R('state'), i < order().length ? { phase: 'question', i, qkey: String(i), t0: DB.ts() } : { ...room.state, phase: 'end' }).catch(fail);
  },
  end() { if (armed('end')) DB.set(R('state'), { ...room.state, phase: 'end', skip: room.state.phase === 'question' }).catch(fail); },
  close() { if (armed('close')) { DB.set(R('state'), { ...room.state, phase: 'end' }).catch(fail); act.leave(); } },
  again() { draft.groups = groups().slice(); draft.timer = limit(); act.leave(); setSes({ role: 'setup' }); render(); },
  pickG(el) { join.g = +el.dataset.k; render(); },
  join(el) {
    const name = ($('pname').value || '').trim().slice(0, 30);
    if (!name) { toast('اكتب اسمك أولاً'); $('pname').focus(); return; }
    if (members(join.g) >= cap()) { toast('اكتملت هذه المجموعة، اختر مجموعة أخرى'); join.g = null; render(); return; }
    el.disabled = true;
    DB.set(R('players/' + DB.uid), { name, g: join.g, t: Date.now() }).catch(e => { el.disabled = false; fail(e); });
  },
  ans(el) {
    const st = room.state, k = +el.dataset.k;
    if (st.phase !== 'question' || timeUp()) return;
    document.querySelectorAll('[data-act=ans]').forEach(b => (b.disabled = true));
    el.classList.add('sel');
    DB.set(R('answers/' + st.i + '/' + DB.uid), k).catch(e => { fail(e); render(); });
  },
  reload() { location.reload(); },
  leave() { if (unsub) unsub(); unsub = null; goOff(); room = undefined; setSes({ role: null }); homeCode = ''; history.replaceState(null, '', location.pathname); render(); }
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
  else if (t.id === 'count') draft.count = +t.value;
  else if (t.id === 'shuffle') draft.shuffle = t.checked;
});
document.addEventListener('change', e => {
  if (e.target.id === 'count') draft.count = +e.target.value;
  if (e.target.id === 'shuffle') draft.shuffle = e.target.checked;
  if (e.target.id === 'timerSel') draft.timer = +e.target.value;
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'code') act.goJoin();
  if (e.target.id === 'pname' && join.g !== null) act.join($('app').querySelector('[data-act=join]'));
});

/* ---------- البدء ---------- */
(async () => {
  try { DB = await makeDB(); }
  catch (e) { console.error(e); $('app').innerHTML = '<div class="card"><p class="big">تعذّر الاتصال</p><p class="muted" style="text-align:center">تأكّد من الإنترنت ثم أعد تحميل الصفحة.</p></div>'; return; }
  $('demo').hidden = !DB.demo;
  let everOn = false;
  DB.onConn(c => { const was = online; online = c; connBar(); if (c && !was && everOn) resync(true); if (c) everOn = true; });
  if (homeCode && !(ses.role && ses.code === homeCode)) setSes({ role: 'player', code: homeCode.replace(/\D/g, '') });
  if ((ses.role === 'host' || ses.role === 'player') && ses.code) watch(ses.code);
  render();
})();
