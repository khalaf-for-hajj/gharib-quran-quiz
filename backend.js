// طبقة الاتصال: Supabase، أو وضع تجريبي محلي يعمل بين نوافذ المتصفح نفسه.
// الواجهتان متطابقتان، فيستخدمهما app.js و admin.js بالطريقة نفسها.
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
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args || {}); if (error) throw error; return data; };
  async function sync() { // فرق ساعة الجهاز عن ساعة الخادم
    const t0 = Date.now(); const ms = Number(await rpc('quiz_now')); const t1 = Date.now();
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
    info: () => rpc('quiz_info'),
    setQuestions: id => rpc('quiz_set_questions', { p_id: id }),
    create: (code, key, meta, qs) => rpc('quiz_create', { p_code: code, p_key: key, p_meta: meta, p_qs: qs }),
    hostUpdate: (code, key, state, summary) => rpc('quiz_host_update', { p_code: code, p_key: key, p_state: state, p_summary: summary }),
    join: (code, uid, key, name, g) => rpc('quiz_join', { p_code: code, p_uid: uid, p_key: key, p_name: name, p_g: g }),
    move: (code, uid, key, g) => rpc('quiz_move', { p_code: code, p_uid: uid, p_key: key, p_g: g }),
    leave: (code, uid, key) => rpc('quiz_leave', { p_code: code, p_uid: uid, p_key: key }),
    answer: (code, uid, key, pos, k) => rpc('quiz_answer', { p_code: code, p_uid: uid, p_key: key, p_pos: pos, p_k: k }),
    async room(code) {
      const { data, error } = await sb.from('quiz_rooms').select('meta,state,summary').eq('code', code).maybeSingle();
      if (error) throw error; return data;
    },
    async roomQ(code) {
      const { data, error } = await sb.from('quiz_room_q').select('qs').eq('code', code).maybeSingle();
      if (error) throw error; return data ? data.qs : null;
    },
    async players(code) {
      const { data, error } = await sb.from('quiz_players').select('uid,name,g,joined_at,left_at').eq('code', code).order('joined_at');
      if (error) throw error; return data || [];
    },
    async answers(code) {
      const { data, error } = await sb.from('quiz_answers').select('pos,uid,k').eq('code', code).limit(10000);
      if (error) throw error; return data || [];
    },
    // اللاعب يسمع تغيّر الغرفة فقط؛ المقدّم يسمع أيضاً دخول اللاعبين وتنقّلهم وخروجهم وإجاباتهم
    listen(code, host, h) {
      if (ch) { try { sb.removeChannel(ch); } catch (e) { } }
      const f = 'code=eq.' + code;
      ch = sb.channel('quiz-' + code + '-' + Math.random().toString(36).slice(2, 8));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'quiz_rooms', filter: f }, p => h.room(p.new));
      if (host) {
        ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_players', filter: f }, p => h.player(p.new));
        ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'quiz_players', filter: f }, p => h.player(p.new));
        ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'quiz_answers', filter: f }, p => h.answer(p.new));
      }
      ch.subscribe(s => h.status(s));
    },
    stop,
    // المشرف العام
    admin: {
      login: pass => rpc('quiz_admin_login', { p_pass: pass }),
      setOpen: (pass, open) => rpc('quiz_admin_set_open', { p_pass: pass, p_open: open }),
      setBus: (pass, open) => rpc('quiz_admin_set_bus', { p_pass: pass, p_open: open }),
      changePassword: (pass, nw) => rpc('quiz_admin_change_password', { p_pass: pass, p_new: nw }),
      sets: pass => rpc('quiz_admin_sets', { p_pass: pass }),
      saveSet: (pass, s) => rpc('quiz_admin_save_set', { p_pass: pass, p_id: s.id ?? null, p_name: s.name, p_questions: s.questions, p_active: s.active, p_sort: s.sort ?? 0 }),
      deleteSet: (pass, id) => rpc('quiz_admin_delete_set', { p_pass: pass, p_id: id }),
      report: (pass, from, to) => rpc('quiz_admin_report', { p_pass: pass, p_from: from, p_to: to }),
      purge: (pass, before) => rpc('quiz_admin_purge', { p_pass: pass, p_before: before })
    }
  };
}

/* ---------------- الوضع التجريبي (كلمة مرور المشرف: 1234) ---------------- */
async function demo() {
  const K = 'khalaf-demo-sb2', EV = 'khalaf-demo-sb2-ev', PASS = '1234';
  const read = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } };
  const save = d => localStorage.setItem(K, JSON.stringify(d));
  let d0 = read();
  if (!d0.sets) { // نبدأ بالأسئلة الموجودة في questions.js مقسّمة إلى مجموعات من ٢٠
    const { Q } = await import('./questions.js?v=12');
    const names = ['المجموعة الأولى', 'المجموعة الثانية', 'المجموعة الثالثة'];
    d0 = { open: true, sets: [0, 1, 2].map(k => ({ id: k + 1, name: names[k], sort: k + 1, active: true, questions: Q.slice(k * 20, k * 20 + 20) })), nextSet: 4 };
    save(d0);
  }
  const db = () => { const d = read(); for (const t of ['rooms', 'hosts', 'players', 'pkeys', 'answers', 'qs']) d[t] = d[t] || {}; return d; };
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
  const roomRow = r => ({ meta: r.meta, state: r.state, summary: r.summary });
  const active = (d, code) => Object.values(d.players[code] || {}).filter(p => !p.left_at);
  const okKey = (d, code, uid, key) => d.pkeys[code] && d.pkeys[code][uid] === key;
  const needAdmin = p => { if (p !== PASS) throw new Error('not admin'); };
  return {
    demo: true, now, sync: async () => { },
    async info() { const d = db(); return { open: d.open, bus_open: d.bus_open !== false, sets: d.sets.filter(s => s.active && s.questions.length).sort((a, b) => a.sort - b.sort || a.id - b.id).map(s => ({ id: s.id, name: s.name, count: s.questions.length })) }; },
    async setQuestions(id) { const s = db().sets.find(x => x.id === id && x.active); return s ? s.questions : null; },
    async create(code, key, meta, qs) {
      const d = db(); if (!d.open) return 'closed'; if (d.rooms[code]) return 'dup';
      d.rooms[code] = { meta, state: { phase: 'lobby', i: 0 }, summary: {}, created_at: new Date().toISOString() };
      d.hosts[code] = key; d.qs[code] = qs; save(d); return 'ok';
    },
    async hostUpdate(code, key, state, summary) {
      const d = db(); if (d.hosts[code] !== key) throw new Error('not host');
      const r = d.rooms[code], old = r.state; let ns = state || old;
      if (ns.phase === 'question') ns = { ...ns, t0: (old.phase !== 'question' || old.i !== ns.i) ? now() : old.t0 };
      r.state = ns; if (summary) r.summary = summary; r.updated_at = new Date().toISOString(); save(d); emit({ t: 'room', code, row: roomRow(r) }); return ns;
    },
    async join(code, uid, key, name, g) {
      const d = db(), r = d.rooms[code]; if (!r) return 'noroom';
      d.pkeys[code] = d.pkeys[code] || {}; d.players[code] = d.players[code] || {};
      const pl = d.players[code][uid];
      if (d.pkeys[code][uid]) { if (d.pkeys[code][uid] !== key) return 'bad'; if (pl && !pl.left_at) return 'ok'; }
      if (active(d, code).filter(p => p.g === g).length >= (r.meta.max || 4)) return 'full';
      const row = { uid, name: String(name).trim().slice(0, 30), g, joined_at: pl ? pl.joined_at : new Date().toISOString(), left_at: null };
      d.players[code][uid] = row; d.pkeys[code][uid] = key; save(d); emit({ t: 'player', code, row }); return 'ok';
    },
    async move(code, uid, key, g) {
      const d = db(), r = d.rooms[code];
      if (!okKey(d, code, uid, key)) return 'bad';
      if (r.state.phase !== 'lobby') return 'closed';
      if (active(d, code).filter(p => p.g === g && p.uid !== uid).length >= (r.meta.max || 4)) return 'full';
      const row = d.players[code][uid]; if (!row || row.left_at) return 'bad';
      row.g = g; save(d); emit({ t: 'player', code, row }); return 'ok';
    },
    async leave(code, uid, key) {
      const d = db(); if (!okKey(d, code, uid, key)) return 'bad';
      const row = d.players[code][uid]; if (row && !row.left_at) { row.left_at = new Date().toISOString(); save(d); emit({ t: 'player', code, row }); }
      return 'ok';
    },
    async answer(code, uid, key, pos, k) {
      const d = db(), r = d.rooms[code];
      if (!okKey(d, code, uid, key)) return 'bad';
      if (d.players[code][uid].left_at) return 'left';
      if (r.state.phase !== 'question' || r.state.i !== pos) return 'closed';
      const t = r.meta.timer || 0;
      if (t && r.state.t0 && now() > r.state.t0 + t * 1000 + 2000) return 'late';
      d.answers[code] = d.answers[code] || {}; d.answers[code][pos] = d.answers[code][pos] || {};
      if (d.answers[code][pos][uid] !== undefined) return 'dup';
      d.answers[code][pos][uid] = k; save(d); emit({ t: 'answer', code, row: { pos, uid, k } }); return 'ok';
    },
    async room(code) { const r = db().rooms[code]; return r ? JSON.parse(JSON.stringify(roomRow(r))) : null; },
    async roomQ(code) { return db().qs[code] || null; },
    async players(code) { return Object.values(db().players[code] || {}).sort((a, b) => a.joined_at < b.joined_at ? -1 : 1); },
    async answers(code) {
      const A = db().answers[code] || {}, out = [];
      for (const pos in A) for (const uid in A[pos]) out.push({ pos: +pos, uid, k: A[pos][uid] });
      return out;
    },
    listen(code, host, h) { lis = { code, host, h }; setTimeout(() => h.status('SUBSCRIBED'), 0); },
    stop() { lis = null; },
    admin: {
      async login(p) { if (p !== PASS) return null; const d = db(); return { open: d.open, bus_open: d.bus_open !== false }; },
      async setOpen(p, open) { needAdmin(p); const d = db(); d.open = open; save(d); return open; },
      async setBus(p, open) { needAdmin(p); const d = db(); d.bus_open = open; save(d); return open; },
      async changePassword(p) { needAdmin(p); throw new Error('demo'); },
      async sets(p) { needAdmin(p); return db().sets.slice().sort((a, b) => a.sort - b.sort || a.id - b.id); },
      async saveSet(p, s) {
        needAdmin(p); const d = db();
        if (s.id == null) { const id = d.nextSet++; d.sets.push({ id, name: s.name, questions: s.questions, active: s.active ?? true, sort: s.sort ?? 0 }); save(d); return id; }
        const x = d.sets.find(y => y.id === s.id); Object.assign(x, { name: s.name, questions: s.questions, active: s.active ?? x.active, sort: s.sort ?? x.sort }); save(d); return s.id;
      },
      async deleteSet(p, id) { needAdmin(p); const d = db(); d.sets = d.sets.filter(s => s.id !== id); save(d); return true; },
      async report(p, from, to) {
        needAdmin(p); const d = db(), a = new Date(from), b = new Date(to);
        return Object.entries(d.rooms).filter(([, r]) => new Date(r.created_at) >= a && new Date(r.created_at) < b)
          .sort((x, y) => (x[1].created_at < y[1].created_at ? 1 : -1))
          .map(([code, r]) => {
            const P = Object.values(d.players[code] || {}), A = d.answers[code] || {};
            return { code, ...roomRow(r), created_at: r.created_at, updated_at: r.updated_at || r.created_at, players: P.length, left: P.filter(x => x.left_at).length, answers: Object.values(A).reduce((n, o) => n + Object.keys(o).length, 0) };
          });
      },
      async purge(p, before) { needAdmin(p); const d = db(); let n = 0; for (const c in d.rooms) if (new Date(d.rooms[c].created_at) < new Date(before)) { delete d.rooms[c]; n++; } save(d); return n; }
    }
  };
}
