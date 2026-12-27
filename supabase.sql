-- =====================================================================
-- مسابقة غريب القرآن — حملة الخلف
-- إعداد قاعدة البيانات في Supabase: الصق هذا الملف كاملاً في
-- SQL Editor ← New query ← Run  (مرة واحدة فقط)
-- لا يلمس أي جداول أخرى في المشروع؛ كل جداوله تبدأ بـ quiz_
-- =====================================================================

-- ---------- الجداول ----------
create table if not exists public.quiz_rooms (
  code        text primary key check (code ~ '^[0-9]{4}$'),
  meta        jsonb not null,                                   -- المجموعات، ترتيب الأسئلة، الوقت، الحد الأقصى
  state       jsonb not null default '{"phase":"lobby","i":0}', -- المرحلة والسؤال الحالي ووقت بدايته
  summary     jsonb not null default '{}',                      -- النتائج التي يرسلها المقدّم للاعبين
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.quiz_hosts (               -- مفتاح المقدّم (سرّي، لا يُقرأ)
  code text primary key references public.quiz_rooms(code) on delete cascade,
  key  text not null
);

create table if not exists public.quiz_players (
  code      text not null references public.quiz_rooms(code) on delete cascade,
  uid       text not null,
  name      text not null check (char_length(name) between 1 and 30),
  g         int  not null,
  joined_at timestamptz not null default now(),
  primary key (code, uid)
);

create table if not exists public.quiz_player_keys (         -- مفتاح كل لاعب (سرّي، لا يُقرأ)
  code text not null,
  uid  text not null,
  key  text not null,
  primary key (code, uid),
  foreign key (code, uid) references public.quiz_players(code, uid) on delete cascade
);

create table if not exists public.quiz_answers (
  code       text not null references public.quiz_rooms(code) on delete cascade,
  pos        int  not null,
  uid        text not null,
  k          int  not null check (k between 0 and 3),
  created_at timestamptz not null default now(),
  primary key (code, pos, uid)
);

-- ---------- الصلاحيات: قراءة فقط، والكتابة عبر الدوال أدناه ----------
alter table public.quiz_rooms       enable row level security;
alter table public.quiz_hosts       enable row level security;
alter table public.quiz_players     enable row level security;
alter table public.quiz_player_keys enable row level security;
alter table public.quiz_answers     enable row level security;

drop policy if exists "quiz read rooms"   on public.quiz_rooms;
drop policy if exists "quiz read players" on public.quiz_players;
drop policy if exists "quiz read answers" on public.quiz_answers;
create policy "quiz read rooms"   on public.quiz_rooms   for select to anon, authenticated using (true);
create policy "quiz read players" on public.quiz_players for select to anon, authenticated using (true);
create policy "quiz read answers" on public.quiz_answers for select to anon, authenticated using (true);

revoke all on public.quiz_rooms, public.quiz_hosts, public.quiz_players, public.quiz_player_keys, public.quiz_answers from anon, authenticated;
grant select on public.quiz_rooms, public.quiz_players, public.quiz_answers to anon, authenticated;

-- ---------- الدوال ----------
-- ساعة الخادم بالملّي ثانية، حتى يتطابق المؤقت في كل الجوالات
create or replace function public.quiz_now() returns bigint
language sql stable as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

-- إنشاء غرفة (يحذف أيضاً الغرف التي مرّ عليها أكثر من يومين)
create or replace function public.quiz_create(p_code text, p_key text, p_meta jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from quiz_rooms where created_at < now() - interval '2 days';
  if p_code !~ '^[0-9]{4}$' or length(p_key) < 16 then return false; end if;
  insert into quiz_rooms(code, meta) values (p_code, p_meta) on conflict (code) do nothing;
  if not found then return false; end if;
  insert into quiz_hosts(code, key) values (p_code, p_key);
  return true;
end $$;

-- المقدّم يغيّر المرحلة و/أو يرسل النتائج. وقت بداية السؤال يضعه الخادم
create or replace function public.quiz_host_update(p_code text, p_key text, p_state jsonb, p_summary jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare old jsonb; ns jsonb;
begin
  if not exists (select 1 from quiz_hosts where code = p_code and key = p_key) then
    raise exception 'not host';
  end if;
  select state into old from quiz_rooms where code = p_code for update;
  ns := coalesce(p_state, old);
  if ns->>'phase' = 'question' then
    if old->>'phase' is distinct from 'question' or old->>'i' is distinct from ns->>'i' then
      ns := ns || jsonb_build_object('t0', quiz_now());
    else
      ns := ns || jsonb_build_object('t0', old->'t0');
    end if;
  end if;
  update quiz_rooms set state = ns, summary = coalesce(p_summary, summary), updated_at = now()
   where code = p_code;
  return ns;
end $$;

-- دخول لاعب إلى مجموعة (يرفض إذا امتلأت)
create or replace function public.quiz_join(p_code text, p_uid text, p_key text, p_name text, p_g int) returns text
language plpgsql security definer set search_path = public as $$
declare r quiz_rooms; n int; mx int;
begin
  select * into r from quiz_rooms where code = p_code;
  if not found then return 'noroom'; end if;
  if exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid) then
    if exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid and key = p_key) then
      return 'ok';
    end if;
    return 'bad';
  end if;
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) < 1 or char_length(p_name) > 30 or length(p_key) < 16 then return 'bad'; end if;
  if p_g < 0 or p_g >= jsonb_array_length(r.meta->'groups') then return 'bad'; end if;
  mx := coalesce((r.meta->>'max')::int, 4);
  perform pg_advisory_xact_lock(hashtext('quiz' || p_code));
  select count(*) into n from quiz_players where code = p_code and g = p_g;
  if n >= mx then return 'full'; end if;
  insert into quiz_players(code, uid, name, g) values (p_code, p_uid, p_name, p_g);
  insert into quiz_player_keys(code, uid, key) values (p_code, p_uid, p_key);
  return 'ok';
end $$;

-- إجابة لاعب: مرة واحدة، أثناء السؤال الحالي فقط، وقبل انتهاء الوقت
create or replace function public.quiz_answer(p_code text, p_uid text, p_key text, p_pos int, p_k int) returns text
language plpgsql security definer set search_path = public as $$
declare r quiz_rooms; t int;
begin
  if not exists (select 1 from quiz_player_keys where code = p_code and uid = p_uid and key = p_key) then
    return 'bad';
  end if;
  if p_k < 0 or p_k > 3 then return 'bad'; end if;
  select * into r from quiz_rooms where code = p_code;
  if r.state->>'phase' is distinct from 'question' or (r.state->>'i')::int <> p_pos then return 'closed'; end if;
  t := coalesce((r.meta->>'timer')::int, 0);
  if t > 0 and (r.state->>'t0') is not null
     and quiz_now() > (r.state->>'t0')::bigint + t * 1000 + 2000 then
    return 'late';
  end if;
  insert into quiz_answers(code, pos, uid, k) values (p_code, p_pos, p_uid, p_k) on conflict do nothing;
  if not found then return 'dup'; end if;
  return 'ok';
end $$;

grant execute on function public.quiz_now() to anon, authenticated;
grant execute on function public.quiz_create(text, text, jsonb) to anon, authenticated;
grant execute on function public.quiz_host_update(text, text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.quiz_join(text, text, text, text, int) to anon, authenticated;
grant execute on function public.quiz_answer(text, text, text, int, int) to anon, authenticated;

-- ---------- التحديث المباشر (Realtime) ----------
do $$
declare t text;
begin
  foreach t in array array['quiz_rooms', 'quiz_players', 'quiz_answers'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
