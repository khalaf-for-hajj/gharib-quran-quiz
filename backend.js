// طبقة الاتصال: Supabase، أو وضع تجريبي محلي يعمل بين نوافذ المتصفح نفسه.
// الواجهتان متطابقتان، فيستخدمهما app.js بالطريقة نفسها.
const SB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export async function makeBackend(cfg) {
  if (cfg && cfg.url && cfg.key) return supabase(cfg);
  return demo();
}

/* ---------------- Supabase ---------------- */
async function supabase(cfg) {
  const { createClient } = await import(SB);
  const sb = createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });
  let off = 0, ch = null;
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; };
  async function sync() { // فرق ساعة الجهاز عن ساعة الخادم
    const t0 = Date.now(); const ms = Number(await rpc('quiz_now', {})); const t1 = Date.now();
    if (ms) off = ms - (t0 + t1) / 2;
  }
  sync().catch(() => { });
  function stop() {
    if (ch) { try { sb.removeChannel(ch); } catch (e) { } ch = null; }
    try { sb.realtime.disconnect(); } catch (e) { }
  }
  return {
    demo: false,
    now: () => Date.now() + off,
    sync,
    create: (code, key, meta) => rpc('quiz_create', { p_code: code, p_key: key, p_meta: meta }),
    hostUpdate: (code, key, state, summary) => rpc('quiz_host_update', { p_code: code, p_key: key, p_state: state, p_summary: summary }),
    join: (code, uid, key, name, g) => rpc('quiz_join', { p_code: code, p_uid: uid, p_key: key, p_name: name, p_g: g }),
    answer: (code, uid, key, pos, k) => rpc('quiz_answer', { p_code: code, p_uid: uid, p_key: key, p_pos: pos, p_k: k }),
    async room(code) {
      const { data, error } = await sb.from('quiz_rooms').select('meta,state,summary').eq('code', code).maybeSingle();
      if (error) throw error; return data;
    },
    async players(code) {
      const { data, error } = await sb.from('quiz_players').select('uid,name,g,joined_at').eq('code', code).order('joined_at');
      if (error) throw error; return data || [];
    },
    async answers(code) {
      const { data, error } = await sb.from('quiz_answers').select('pos,uid,k').eq('code', code).limit(10000);
      if (error) throw error; return data || [];
    },
    // اللاعب يسمع تغيّر الغرفة فقط؛ المقدّم يسمع أيضاً دخول اللاعبين وإجاباتهم
    listen(code, host, h) {
      if (ch) { try { sb.removeChannel(ch); } catch (e) { } }
      const f = 'code=eq.' + code;
      ch = sb.channel('quiz-' + code + '-' + Math.random().toString(36).slice(2, 8));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'quiz_rooms', filter: f }, p => h.room(p.new));
      if (host) {
        ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_players', filter: f }, p => h.player(p.new));
        ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_answers', filter: f }, p => h.answer(p.new));
      }
      ch.subscribe(s => h.status(s));
    },
    stop
  };
}

/* ---------------- الوضع التجريبي ---------------- */
function demo() {
  const K = 'khalaf-demo-sb', EV = 'khalaf-demo-sb-ev';
  const read = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  const db = () => { const d = read(); for (const t of ['rooms', 'hosts', 'players', 'pkeys', 'answers']) d[t] = d[t] || {}; return d; };
  const save = d => localStorage.setItem(K, JSON.stringify(d));
  let lis = null;
  const emit = ev => { localStorage.setItem(EV, JSON.stringify({ ...ev, n: Math.random() })); setTimeout(() => deliver(ev), 0); };
  function deliver(ev) {
    if (!lis || ev.code !== lis.code) return;
    if (ev.t === 'room') lis.h.room(ev.row);
    else if (lis.host && ev.t === 'player') lis.h.player(ev.row);
    else if (lis.host && ev.t === 'answer') lis.h.answer(ev.row);
  }
  addEventListener('storage', e => { if (e.key === EV && e.newValue) { try { deliver(JSON.parse(e.newValue)); } catch (x) { } } });
  const now = () => Date.now();
  const roomRow = d => ({ meta: d.meta, state: d.state, summary: d.summary });
  return {
    demo: true, now, sync: async () => { },
    async create(code, key, meta) {
      const d = db(); if (d.rooms[code]) return false;
      d.rooms[code] = { meta, state: { phase: 'lobby', i: 0 }, summary: {} }; d.hosts[code] = key; save(d); return true;
    },
    async hostUpdate(code, key, state, summary) {
      const d = db(); if (d.hosts[code] !== key) throw new Error('not host');
      const r = d.rooms[code], old = r.state; let ns = state || old;
      if (ns.phase === 'question') ns = { ...ns, t0: (old.phase !== 'question' || old.i !== ns.i) ? now() : old.t0 };
      r.state = ns; if (summary) r.summary = summary; save(d); emit({ t: 'room', code, row: roomRow(r) }); return ns;
    },
    async join(code, uid, key, name, g) {
      const d = db(), r = d.rooms[code]; if (!r) return 'noroom';
      d.pkeys[code] = d.pkeys[code] || {}; d.players[code] = d.players[code] || {};
      if (d.pkeys[code][uid]) return d.pkeys[code][uid] === key ? 'ok' : 'bad';
      const n = Object.values(d.players[code]).filter(p => p.g === g).length;
      if (n >= (r.meta.max || 4)) return 'full';
      const row = { uid, name: String(name).trim().slice(0, 30), g, joined_at: new Date().toISOString() };
      d.players[code][uid] = row; d.pkeys[code][uid] = key; save(d); emit({ t: 'player', code, row }); return 'ok';
    },
    async answer(code, uid, key, pos, k) {
      const d = db(), r = d.rooms[code];
      if (!d.pkeys[code] || d.pkeys[code][uid] !== key) return 'bad';
      if (r.state.phase !== 'question' || r.state.i !== pos) return 'closed';
      const t = r.meta.timer || 0;
      if (t && r.state.t0 && now() > r.state.t0 + t * 1000 + 2000) return 'late';
      d.answers[code] = d.answers[code] || {}; d.answers[code][pos] = d.answers[code][pos] || {};
      if (d.answers[code][pos][uid] !== undefined) return 'dup';
      d.answers[code][pos][uid] = k; save(d); emit({ t: 'answer', code, row: { pos, uid, k } }); return 'ok';
    },
    async room(code) { const r = db().rooms[code]; return r ? JSON.parse(JSON.stringify(roomRow(r))) : null; },
    async players(code) { return Object.values(db().players[code] || {}).sort((a, b) => a.joined_at < b.joined_at ? -1 : 1); },
    async answers(code) {
      const A = db().answers[code] || {}, out = [];
      for (const pos in A) for (const uid in A[pos]) out.push({ pos: +pos, uid, k: A[pos][uid] });
      return out;
    },
    listen(code, host, h) { lis = { code, host, h }; setTimeout(() => h.status('SUBSCRIBED'), 0); },
    stop() { lis = null; }
  };
}
