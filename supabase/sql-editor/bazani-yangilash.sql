-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — BAZANI YANGILASH: hammasi bitta faylda (Supabase SQL Editor uchun)
--
-- DIQQAT: bu fayl avtomatik yig'iladi (npm run sql:build). Qo'lda o'zgartirmang —
--   supabase/migrations/ dagi fayllarni o'zgartirib, skriptni qayta ishga tushiring.
--
-- Qanday ishlatiladi:
--   Supabase → SQL Editor → New query → shu faylning HAMMASINI joylang
--   (fayl ichida Ctrl+A, Ctrl+C, so'ng Editor'da Ctrl+V) → Run.
--   "Potential issue detected ... destructive operation" degan oyna chiqsa —
--   "Run this query" ni bosing: faqat eski ruxsat qoidalari yangisiga almashadi,
--   hech qanday yozuv o'chmaydi.
--
-- Ichida, tartib bilan, quyidagi 1 ta migratsiya bor (ularni alohida ishga
--   tushirish shart emas):
--     20270109120000_telegram_bot
--
-- Qayta ishga tushirilsa — "ALLAQACHON QOʻSHILGAN" degan xabar chiqadi va hech narsa
--   o'zgarmaydi (fayl bazaga bir marta qo'shiladi).
--
-- "type public.app_role does not exist" yoki "NOTOʻGʻRI LOYIHA" xatosi — SQL Editor
--   boshqa loyihada ochilgan: chap yuqoridagi tanlagichdan Zapravka loyihasini tanlang.
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 0-qadam: to'g'ri loyiha ochilganmi? Zapravka bazasi bo'lmasa — shu yerda to'xtaydi
--   va hech narsa o'zgarmaydi
-- ────────────────────────────────────────────────────────────────────────────

do $guard$
begin
  if to_regtype('public.app_role') is null or to_regclass('public.profiles') is null then
    raise exception 'NOTOʻGʻRI LOYIHA: bu bazada Zapravka jadvallari yoʻq. Supabase''da yuqoridagi loyiha tanlagichdan Zapravka loyihasini tanlang (manzili .env.local dagi VITE_SUPABASE_URL bilan bir xil) va shu faylni qayta Run qiling';
  end if;
  if to_regprocedure('public.file_open(text, uuid)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270108120000_fayl_ombori.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.telegram_run(text, bigint, text, jsonb)') is not null then
    raise exception 'ALLAQACHON QOʻSHILGAN: bu fayl bazaga avval qoʻshilgan, qayta ishga tushirish shart emas (hech narsa oʻzgarmadi)';
  end if;
end
$guard$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1-qadam: qolgan hammasi bitta tranzaksiyada: biror joyda xato bo'lsa,
--   hech narsa yarim qolmaydi (hammasi bekor bo'ladi)
-- ────────────────────────────────────────────────────────────────────────────

begin;

-- ════════════════════════════════════════════════════════════════════════════
-- A. Telegram bot (AJ-bosqich)
--   (manba: supabase/migrations/20270109120000_telegram_bot.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Jadvallar (private — API'dan umuman ko'rinmaydi)
-- ────────────────────────────────────────────────────────────────────────────

-- Ulangan bot (bitta)
create table if not exists private.telegram_bot (
  id boolean primary key default true check (id),
  username text not null check (username ~ '^[A-Za-z0-9_]{4,40}$'),
  secret_hash bytea not null,
  connected_by uuid references public.profiles (id) on delete set null,
  connected_at timestamptz not null default now()
);

-- Qaysi Telegram akkaunt saytdagi kimniki va hozir qaysi shoxobchaga yozadi
create table if not exists private.telegram_links (
  telegram_id bigint primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text check (name is null or char_length(name) <= 120),
  -- Bo'sh — hali tanlanmagan: bot yozuv qo'shishdan oldin so'raydi
  branch_id uuid references public.branches (id) on delete set null,
  linked_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists telegram_links_user_idx on private.telegram_links (user_id);
create index if not exists telegram_links_branch_idx on private.telegram_links (branch_id);

-- Ulash kodi: bir martalik, 10 daqiqa (bazada faqat xeshi)
create table if not exists private.telegram_codes (
  code_hash bytea primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists telegram_codes_user_idx on private.telegram_codes (user_id);

-- Ishlangan xabarlar: Telegram javob kechiksa xabarni qayta yuboradi — ikki marta yozilmasin
create table if not exists private.telegram_updates (
  update_id bigint primary key,
  created_at timestamptz not null default now()
);
create index if not exists telegram_updates_created_idx on private.telegram_updates (created_at);

-- Botdan kelgan yozuvlar: saqlangani, tasdiq kutayotgani, bekor qilingani
create table if not exists private.telegram_entries (
  id bigint generated always as identity primary key,
  -- Bitta xabardan chiqqan yozuvlar (Telegram update_id)
  batch bigint not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  branch_id uuid not null references public.branches (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income', 'terminal', 'fuel', 'delivery', 'document')),
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 8000),
  status text not null default 'pending' check (status in ('pending', 'saved', 'undone', 'dropped')),
  -- Nega o'zi yozilmadi (yoki yozishda chiqqan xato kodi)
  reason text check (reason is null or char_length(reason) <= 200),
  -- Saytdagi yozuvning id si
  record_id uuid,
  -- Telegram'dagi fayl: tasdiqlanganda qayta yuklab olinadi
  file jsonb check (file is null or pg_column_size(file) <= 2000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists telegram_entries_batch_idx on private.telegram_entries (user_id, batch, id);
create index if not exists telegram_entries_branch_idx on private.telegram_entries (branch_id);
create index if not exists telegram_entries_file_idx
  on private.telegram_entries (user_id, (file ->> 'unique')) where file is not null;

do $$
declare
  t text;
begin
  foreach t in array array['telegram_bot', 'telegram_links', 'telegram_codes', 'telegram_updates',
    'telegram_entries'] loop
    execute format('alter table private.%I enable row level security', t);
    execute format('revoke all on private.%I from public, anon, authenticated, service_role', t);
  end loop;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Sayt: botni ulash, Telegram akkauntni ulash va uzish
-- ────────────────────────────────────────────────────────────────────────────

-- Botdan foydalana oladimi (admin — faqat 2FA'dan o'tgan sessiyada: user_role() shuni talab qiladi)
create or replace function private.telegram_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('admin', 'owner')
$$;

-- Server qismi tokenni tekshirgach chaqiradi (adminning o'z tokeni bilan). Qaytaradi: sayt manzili
create or replace function public.telegram_bot_save(p_username text, p_secret text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' then
    raise exception 'TELEGRAM_SECRET' using errcode = '22023';
  end if;
  insert into private.telegram_bot (id, username, secret_hash, connected_by, connected_at)
  values (true, p_username, private.key_hash(p_secret), auth.uid(), now())
  on conflict (id) do update set
    username = excluded.username, secret_hash = excluded.secret_hash,
    connected_by = excluded.connected_by, connected_at = excluded.connected_at;
  return (select a.site_url from private.ai_config a);
end;
$$;

-- Botni o'chirish. Ulangan akkauntlar qoladi: bot qayta ulansa, yana ishlaydi
create or replace function public.telegram_bot_remove()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from private.telegram_bot where id;
end;
$$;

-- Sozlamalar sahifasi uchun holat. Admin hamma ulangan akkauntni ko'radi, ega — faqat o'zinikini
create or replace function public.telegram_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.telegram_allowed() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'bot', (select b.username from private.telegram_bot b),
    'can_manage', private.has_role('admin'),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object(
        -- Katta son brauzerda buzilmasin — matn qilib beriladi
        'id', l.telegram_id::text, 'name', l.name, 'mine', l.user_id = auth.uid(),
        'user', p.full_name, 'linked_at', l.linked_at, 'last_used_at', l.last_used_at,
        'place', private.telegram_place(l.branch_id)
      ) order by l.user_id = auth.uid() desc, l.linked_at)
      from private.telegram_links l
      join public.profiles p on p.id = l.user_id
      where l.user_id = auth.uid() or private.has_role('admin')
    ), '[]'::jsonb)
  );
end;
$$;

-- Zapravka nomi; shoxobchasi bir nechta bo'lsa — shoxobchaniki ham
create or replace function private.telegram_place(p_branch uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select count(*) from public.branches x where x.station_id = b.station_id) > 1
      then s.name || ' — ' || b.name_uz
    else s.name
  end
  from public.branches b
  join public.stations s on s.id = b.station_id
  where b.id = p_branch
$$;

-- O'z Telegram'ini ulash uchun bir martalik kod (havolaga qo'yiladi: t.me/<bot>?start=<kod>)
create or replace function public.telegram_code()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_bot text := (select b.username from private.telegram_bot b);
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  if not private.telegram_allowed() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_bot is null then
    raise exception 'TELEGRAM_OFF' using errcode = '22023';
  end if;
  delete from private.telegram_codes c where c.user_id = auth.uid() or c.expires_at < now();
  insert into private.telegram_codes (code_hash, user_id, expires_at)
  values (private.key_hash(v_code), auth.uid(), now() + interval '10 minutes');
  return jsonb_build_object('bot', v_bot, 'code', v_code);
end;
$$;

-- Uzish: o'zinikini — har kim, boshqanikini — faqat admin
create or replace function public.telegram_unlink(p_telegram_id bigint)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.telegram_allowed() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from private.telegram_links l
  where l.telegram_id = p_telegram_id and (l.user_id = auth.uid() or private.has_role('admin'));
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Bot: o'zini tanitish va odam nomidan ishlash
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.telegram_check(p_secret text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from private.telegram_bot b where b.secret_hash = private.key_hash(p_secret)
  ) then
    raise exception 'TELEGRAM_SECRET' using errcode = '28000';
  end if;
end;
$$;

-- Ulangan, faol va ruxsati bor odam (rol har safar qaytadan tekshiriladi)
create or replace function private.telegram_user(p_telegram_id bigint)
returns table (user_id uuid, role public.app_role, branch_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.role, l.branch_id
  from private.telegram_links l
  join public.profiles p on p.id = l.user_id
  where l.telegram_id = p_telegram_id and p.is_active and p.role in ('admin', 'owner')
$$;

-- Har bir xabarning boshi: kim yozgani va xabar avval ishlanganmi
create or replace function public.telegram_begin(p_secret text, p_update_id bigint, p_telegram_id bigint)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.telegram_check(p_secret);
  -- Begona odamning xabari bazaga hech narsa yozmaydi
  if not exists (select 1 from private.telegram_user(p_telegram_id)) then
    return jsonb_build_object('linked', false, 'fresh', true);
  end if;
  insert into private.telegram_updates (update_id) values (p_update_id) on conflict do nothing;
  if not found then
    return jsonb_build_object('linked', true, 'fresh', false);
  end if;
  -- Telegram xabarni 24 soatdan keyin qayta yubormaydi
  delete from private.telegram_updates u where u.created_at < now() - interval '3 days';
  update private.telegram_entries e set status = 'dropped', resolved_at = now()
  where e.status = 'pending' and e.created_at < now() - interval '14 days';
  update private.telegram_links l set last_used_at = now() where l.telegram_id = p_telegram_id;
  return jsonb_build_object('linked', true, 'fresh', true);
end;
$$;

-- "/start <kod>": Telegram akkauntni kod egasiga ulaydi
create or replace function public.telegram_link(
  p_secret text, p_telegram_id bigint, p_name text, p_code text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_name text;
  v_branches uuid[];
begin
  perform private.telegram_check(p_secret);
  delete from private.telegram_codes c
  where c.code_hash = private.key_hash(p_code) and c.expires_at > now()
  returning c.user_id into v_user;
  select p.full_name into v_name
  from public.profiles p
  where p.id = v_user and p.is_active and p.role in ('admin', 'owner');
  if not found then
    raise exception 'TELEGRAM_CODE' using errcode = '22023';
  end if;
  -- Kirish huquqi bor yagona shoxobcha bo'lsa — o'zi tanlanadi, aks holda bot so'raydi
  select array_agg(b.id) into v_branches
  from public.branches b where private.branch_allowed(v_user, b.id);
  insert into private.telegram_links as l (telegram_id, user_id, name, branch_id, linked_at, last_used_at)
  values (p_telegram_id, v_user, nullif(left(btrim(coalesce(p_name, '')), 120), ''),
    case when cardinality(v_branches) = 1 then v_branches[1] end, now(), now())
  on conflict (telegram_id) do update set
    user_id = excluded.user_id, name = excluded.name, branch_id = excluded.branch_id,
    linked_at = excluded.linked_at, last_used_at = excluded.last_used_at;
  return jsonb_build_object('user', v_name);
end;
$$;

-- "/uzish": odam o'z Telegram'ini botning o'zidan uzadi
create or replace function public.telegram_leave(p_secret text, p_telegram_id bigint)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.telegram_check(p_secret);
  delete from private.telegram_links l where l.telegram_id = p_telegram_id;
end;
$$;

-- Shu so'rovni odamning nomiga o'tkazadi (tranzaksiya oxirigacha): auth.uid(), rol va shoxobcha.
-- Administratorda "aal2": ulash kodi faqat 2FA'dan o'tgan sessiyada berilgan, botga esa faqat
-- telegram_run() dagi amallar ochiq — boshqaruv funksiyalari yo'q.
create or replace function private.telegram_enter(p_secret text, p_telegram_id bigint)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v record;
  v_branch uuid;
begin
  perform private.telegram_check(p_secret);
  select * into v from private.telegram_user(p_telegram_id);
  if not found then
    raise exception 'TELEGRAM_NOT_LINKED' using errcode = '28000';
  end if;
  if v.branch_id is not null and private.branch_allowed(v.user_id, v.branch_id) then
    v_branch := v.branch_id;
  end if;
  perform set_config('request.jwt.claim.sub', v.user_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', v.user_id, 'role', 'authenticated',
    'aal', case when v.role = 'admin' then 'aal2' else 'aal1' end
  )::text, true);
  perform set_config('app.branch_id', coalesce(v_branch::text, ''), true);
  return v_branch;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Yozuvlar
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.telegram_entry_json(e private.telegram_entries)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', e.id, 'batch', e.batch, 'kind', e.kind, 'draft', e.draft,
    'status', e.status, 'reason', e.reason, 'record_id', e.record_id, 'file', e.file,
    'branch_id', e.branch_id, 'place', private.telegram_place(e.branch_id), 'created_at', e.created_at)
$$;

-- O'z yozuvi: band qilinadi (tugma ikki marta bosilsa — navbat bilan) va uning shoxobchasi tanlanadi
create or replace function private.telegram_take(p_id bigint)
returns private.telegram_entries
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e private.telegram_entries;
begin
  select * into e from private.telegram_entries x
  where x.id = p_id and x.user_id = auth.uid() for update;
  if not found or not private.branch_allowed(auth.uid(), e.branch_id) then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  perform set_config('app.branch_id', e.branch_id::text, true);
  return e;
end;
$$;

create or replace function private.telegram_mark(
  p_id bigint, p_status text, p_reason text, p_record uuid default null
)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update private.telegram_entries e set
    status = p_status, reason = left(p_reason, 200), record_id = coalesce(p_record, e.record_id),
    resolved_at = case when p_status = 'pending' then null else now() end
  where e.id = p_id and e.user_id = auth.uid()
$$;

create or replace function private.telegram_add(p_args jsonb)
returns private.telegram_entries
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e private.telegram_entries;
  v_batch bigint := (p_args ->> 'batch')::bigint;
  v_unique text := p_args -> 'file' ->> 'unique';
  v_reason text := p_args ->> 'reason';
begin
  -- Aynan shu rasm avval ham yuborilgan: o'zi yozilmaydi, odamdan so'raladi
  if v_reason is null and v_unique is not null and exists (
    select 1 from private.telegram_entries x
    where x.user_id = auth.uid() and x.file ->> 'unique' = v_unique and x.batch <> v_batch
      and x.kind = p_args ->> 'kind' and x.status in ('pending', 'saved')
      and x.branch_id = private.current_branch()
  ) then
    v_reason := 'same_photo';
  end if;
  insert into private.telegram_entries (batch, user_id, branch_id, kind, draft, reason, file)
  values (v_batch, auth.uid(), private.current_branch(), p_args ->> 'kind', p_args -> 'draft', v_reason,
    nullif(p_args -> 'file', 'null'::jsonb))
  returning * into e;
  return e;
end;
$$;

-- Shu xabardan boshqa yozuvlar saqlagan qatorlar: bitta daftar betidagi ikkita bir xil xarajat — takror emas
create or replace function private.telegram_batch_records(p_batch bigint)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(e.record_id) filter (where e.record_id is not null), '{}')
  from private.telegram_entries e where e.user_id = auth.uid() and e.batch = p_batch
$$;

-- Kunlik sotuv: shu kunda shu kolonka (yoki kolonkasiz yoqilg'i) uchun nechta yozuv bor; others —
-- shu xabardan tashqari. Hisoblagichli kolonkada kerak emas — u yerda ko'rsatkichlar ustma-ust tushmaydi.
create or replace function private.telegram_fuel_day(
  p_fuel uuid, p_pump uuid, p_day date, p_batch bigint, out total integer, out others integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer,
    (count(*) filter (where not (d.id = any (private.telegram_batch_records(p_batch)))))::integer
  from data.daily_sales d
  where d.branch_id = private.current_branch() and d.day = p_day and d.fuel_category_id = p_fuel
    and d.pump_id is not distinct from p_pump
$$;

create or replace function private.telegram_document_twin(p_kind text, p_number text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from data.documents d
    where d.branch_id = private.current_branch() and d.archived_at is null and d.kind = p_kind
      and lower(btrim(d.doc_number)) = lower(btrim(p_number))
  )
$$;

-- Yozuvni saytga qo'shadi: saytning o'zi ishlatadigan yo'l bilan (invoker — RLS va triggerlar ishlaydi).
-- Qo'shilmasa yozuv "pending" bo'lib qoladi, sababi reason'da. p_force — odam "Qo'shish"ni bosgan.
-- p_blob: {name, mime, data (base64)}
create or replace function private.telegram_store(p_id bigint, p_force boolean, p_blob jsonb)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  e private.telegram_entries := private.telegram_take(p_id);
  d jsonb := e.draft;
  v_at timestamptz := coalesce((e.draft ->> 'at')::timestamptz, now());
  v_day date;
  v_twins record;
  v_same uuid[];
  v_image text;
  v_result jsonb;
  v_id uuid;
begin
  if e.status <> 'pending' then
    return;
  end if;
  v_same := private.telegram_batch_records(e.batch);
  -- Chek rasmi: saytdagi chegara (400 000 belgi) bilan bir xil
  if p_blob ->> 'mime' in ('image/jpeg', 'image/png', 'image/webp')
    and char_length(p_blob ->> 'data') <= 399000 then
    v_image := 'data:' || (p_blob ->> 'mime') || ';base64,' || (p_blob ->> 'data');
  end if;

  begin
    case e.kind
      when 'expense' then
        if not p_force and exists (
          select 1 from public.expenses x
          where x.category_id = (d ->> 'category_id')::uuid and x.amount = (d ->> 'amount')::numeric
            and private.tashkent_date(x.spent_at) = private.tashkent_date(v_at) and not (x.id = any (v_same))
        ) then
          perform private.telegram_mark(p_id, 'pending', 'duplicate');
          return;
        end if;
        insert into public.expenses (category_id, amount, payment_method, spent_at, description, recipient)
        values ((d ->> 'category_id')::uuid, (d ->> 'amount')::numeric,
          (d ->> 'method')::public.payment_method, v_at, d ->> 'note', d ->> 'recipient')
        returning id into v_id;
        if v_image is not null then
          perform public.expense_receipt_save(v_id, v_image);
        end if;

      when 'income' then
        if not p_force and exists (
          select 1 from public.income x
          where x.category_id = (d ->> 'category_id')::uuid and x.amount = (d ->> 'amount')::numeric
            and private.tashkent_date(x.received_at) = private.tashkent_date(v_at) and not (x.id = any (v_same))
        ) then
          perform private.telegram_mark(p_id, 'pending', 'duplicate');
          return;
        end if;
        insert into public.income (category_id, amount, payment_method, received_at, description)
        values ((d ->> 'category_id')::uuid, (d ->> 'amount')::numeric,
          (d ->> 'method')::public.payment_method, v_at, d ->> 'note')
        returning id into v_id;

      when 'terminal' then
        v_result := public.terminal_receipt_add(
          jsonb_build_object('kind', d -> 'kind', 'bank_id', d -> 'bank_id', 'amount', d -> 'amount',
            'is_refund', d -> 'is_refund', 'paid_at', v_at, 'receipt_no', d -> 'receipt_no', 'note', d -> 'note'),
          jsonb_build_object('source', d -> 'source', 'rrn', d -> 'rrn', 'auth_code', d -> 'auth_code',
            'card_last4', d -> 'card_last4', 'terminal_no', d -> 'terminal_no', 'merchant', d -> 'merchant',
            'confidence', d -> 'confidence'),
          v_image, p_force);
        if v_result ->> 'status' <> 'saved' then
          -- Aniq takror majburan ham yozilmaydi; faqat o'xshashini odam hal qiladi
          if (v_result ->> 'exact')::boolean then
            perform private.telegram_mark(p_id, 'dropped', case v_result ->> 'status'
              when 'attached' then 'attached' else 'exists' end);
          else
            perform private.telegram_mark(p_id, 'pending', 'duplicate');
          end if;
          return;
        end if;
        v_id := (v_result ->> 'id')::uuid;

      when 'fuel' then
        v_day := coalesce((d ->> 'day')::date, private.tashkent_date(now()));
        select * into v_twins from private.telegram_fuel_day(
          (d ->> 'fuel_id')::uuid, (d ->> 'pump_id')::uuid, v_day, e.batch);
        if not p_force and d ->> 'mode' <> 'meter' and v_twins.others > 0 then
          perform private.telegram_mark(p_id, 'pending', 'day_exists');
          return;
        end if;
        v_result := public.daily_sale_save(
          p_fuel_category_id => (d ->> 'fuel_id')::uuid, p_pump_id => (d ->> 'pump_id')::uuid,
          p_value => (d ->> 'value')::numeric, p_mode => d ->> 'mode', p_day => v_day,
          p_unit_price => (d ->> 'unit_price')::numeric, p_note => d ->> 'note', p_add => true,
          -- O'tgan kunning yozuvlari 23:59 ga tushadi: ikkinchisi birinchisi bilan bir paytda bo'lmasin
          p_at => case when d ->> 'mode' <> 'meter' and v_twins.total > 0 and v_day < private.tashkent_date(now())
            then private.tashkent_day_start(v_day + 1) - make_interval(mins => v_twins.total + 1) end);
        v_id := (v_result ->> 'id')::uuid;

      when 'delivery' then
        if not p_force and exists (
          select 1 from public.fuel_deliveries x
          where x.fuel_category_id = (d ->> 'fuel_id')::uuid and x.quantity = (d ->> 'quantity')::numeric
            and private.tashkent_date(x.delivered_at) = private.tashkent_date(v_at) and not (x.id = any (v_same))
        ) then
          perform private.telegram_mark(p_id, 'pending', 'duplicate');
          return;
        end if;
        insert into public.fuel_deliveries (fuel_category_id, quantity, unit_cost, total_cost, supplier,
          document_number, delivered_at, notes)
        values ((d ->> 'fuel_id')::uuid, (d ->> 'quantity')::numeric, (d ->> 'unit_cost')::numeric,
          (d ->> 'total_cost')::numeric, d ->> 'supplier', d ->> 'document_number', v_at, d ->> 'note')
        returning id into v_id;

      when 'document' then
        if not p_force and nullif(btrim(d ->> 'number'), '') is not null
          and private.telegram_document_twin(d ->> 'kind', d ->> 'number')
        then
          perform private.telegram_mark(p_id, 'pending', 'duplicate');
          return;
        end if;
        v_id := public.document_save(null, d, p_blob);
    end case;
  exception when others then
    -- Saytdagi qoida yo'l qo'ymadi (masalan, NO_PRICE): hech narsa yozilmaydi, sababi odamga aytiladi
    perform private.telegram_mark(p_id, 'pending', sqlerrm);
    return;
  end;
  perform private.telegram_mark(p_id, 'saved', null, v_id);
end;
$$;

-- Bekor qilish: saytdagidek — sabab bilan, izi qoladi
create or replace function private.telegram_undo(p_id bigint)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  e private.telegram_entries := private.telegram_take(p_id);
  c_reason constant text := 'Telegram botdan bekor qilindi';
begin
  if e.status <> 'saved' or e.record_id is null then
    return;
  end if;
  begin
    case e.kind
      when 'fuel' then perform public.daily_sale_remove(e.record_id, c_reason);
      when 'document' then perform public.document_archive(e.record_id, c_reason);
      else perform public.void_record(case e.kind when 'expense' then 'expenses' when 'income' then 'income'
        when 'terminal' then 'terminal_payments' else 'fuel_deliveries' end, e.record_id, c_reason);
    end case;
  exception when others then
    -- Saytda allaqachon bekor qilingan — maqsadga erishilgan; boshqa xato — yozuv joyida qoladi
    if sqlerrm <> 'NOT_FOUND' then
      perform private.telegram_mark(p_id, 'saved', sqlerrm);
      return;
    end if;
  end;
  perform private.telegram_mark(p_id, 'undone', null);
end;
$$;

-- Odam tugma bilan yetishmayotgan joyini tanladi (turkum, karta turi yoki kolonka)
create or replace function private.telegram_patch(p_id bigint, p_field text, p_value text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_field is null or p_field not in ('category_id', 'kind', 'pump_id') or char_length(p_value) > 40 then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  update private.telegram_entries e set
    draft = e.draft || jsonb_build_object(p_field, p_value), reason = null
  where e.id = p_id and e.user_id = auth.uid() and e.status = 'pending';
end;
$$;

-- AI uchun ma'lumot (p_take — kunlik limitdan bittasi olinadi) yoki faqat nomlar
create or replace function private.telegram_context(p_branch uuid, p_take boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_branch is null then
    return jsonb_build_object('branch_id', null);
  end if;
  if p_take and not private.ai_take('telegram', 300) then
    raise exception 'AI_TASK_LIMIT' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'branch_id', p_branch,
    'place', private.telegram_place(p_branch),
    'today', private.tashkent_date(now()),
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'name', f.name_uz, 'name_ru', f.name_ru, 'kind', f.kind, 'unit', f.unit,
        'price', f.price_per_unit,
        'pumps', coalesce((
          select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'has_meter', p.has_meter)
            order by p.sort_order, p.name)
          from data.pumps p
          where p.branch_id = p_branch and p.fuel_category_id = f.id and p.is_active
        ), '[]'::jsonb)
      ) order by f.sort_order, f.name_uz)
      from data.fuel_categories f where f.branch_id = p_branch and f.is_active
    ), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'type', c.type, 'name', c.name_uz)
        order by c.type, c.sort_order, c.name_uz)
      from public.finance_categories c where c.is_active
    ), '[]'::jsonb)
  ) || jsonb_build_object('slip', case when p_take then public.terminal_receipt_ai_context()
    else jsonb_build_object('kinds', to_jsonb(private.terminal_kinds()), 'banks', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name)) from data.banks b where b.branch_id = p_branch
    ), '[]'::jsonb)) end);
end;
$$;

create or replace function private.telegram_choose(p_telegram_id bigint, p_branch uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_branch is null or not private.branch_allowed(auth.uid(), p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  update private.telegram_links l set branch_id = p_branch
  where l.telegram_id = p_telegram_id and l.user_id = auth.uid();
  return jsonb_build_object('place', private.telegram_place(p_branch));
end;
$$;

create or replace function private.telegram_entries_json(p_batch bigint, p_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(private.telegram_entry_json(e) order by e.id), '[]'::jsonb)
  from private.telegram_entries e
  where e.user_id = auth.uid() and (e.batch = p_batch or e.id = p_id)
$$;

-- Botning barcha amallari shu yerdan. Invoker: mehmon (anon) rolidan chaqiriladi va avval oddiy
-- "authenticated" rolga o'tadi — shundan keyin saytdagi bilan bir xil RLS va tekshiruvlar ishlaydi.
-- Maxfiy kalit noto'g'ri yoki odam ulanmagan bo'lsa telegram_enter() xato beradi va hammasi bekor.
--   context {take | entry} · branches · branch {id} · save {batch, kind, draft, reason, file, blob}
--   confirm {id, blob} · set {id, field, value} · drop {id} · undo {id} · batch {batch} · entry {id} · day {day}
create or replace function public.telegram_run(
  p_secret text, p_telegram_id bigint, p_action text, p_args jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_branch uuid;
  v_id bigint := (p_args ->> 'id')::bigint;
  -- "private" turi yozilmaydi: funksiya ochilayotganda rol hali "anon" — bu sxemaga kira olmaydi
  e record;
begin
  perform set_config('role', 'authenticated', true);
  v_branch := private.telegram_enter(p_secret, p_telegram_id);

  if p_action = 'context' then
    -- Tugma bosilganda — yozuvning o'z shoxobchasi (hozir boshqasi tanlangan bo'lishi mumkin)
    if p_args ->> 'entry' is not null then
      select * into e from private.telegram_take((p_args ->> 'entry')::bigint);
      v_branch := e.branch_id;
    end if;
    return private.telegram_context(v_branch, coalesce((p_args ->> 'take')::boolean, false));
  elsif p_action = 'branches' then
    return public.my_branches();
  elsif p_action = 'branch' then
    return private.telegram_choose(p_telegram_id, (p_args ->> 'branch')::uuid);
  elsif p_action = 'batch' then
    return private.telegram_entries_json((p_args ->> 'batch')::bigint, null);
  elsif p_action = 'entry' then
    return private.telegram_entries_json(null, v_id);
  elsif p_action = 'day' then
    if v_branch is null then
      raise exception 'BRANCH_MISSING' using errcode = '22023';
    end if;
    return public.day_report((p_args ->> 'day')::date);
  end if;

  if p_action = 'save' then
    if v_branch is null then
      raise exception 'BRANCH_MISSING' using errcode = '22023';
    end if;
    select * into e from private.telegram_add(p_args);
    v_id := e.id;
    if e.reason is null then
      perform private.telegram_store(v_id, false, nullif(p_args -> 'blob', 'null'::jsonb));
    end if;
  elsif p_action = 'confirm' then
    perform private.telegram_store(v_id, true, nullif(p_args -> 'blob', 'null'::jsonb));
  elsif p_action = 'set' then
    perform private.telegram_take(v_id);
    perform private.telegram_patch(v_id, p_args ->> 'field', p_args ->> 'value');
    perform private.telegram_store(v_id, false, nullif(p_args -> 'blob', 'null'::jsonb));
  elsif p_action = 'drop' then
    select * into e from private.telegram_take(v_id);
    if e.status = 'pending' then
      perform private.telegram_mark(v_id, 'dropped', null);
    end if;
  elsif p_action = 'undo' then
    perform private.telegram_undo(v_id);
  else
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  return private.telegram_entries_json(null, v_id);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

do $grants$
declare
  f text;
begin
  -- Faqat boshqa (definer) funksiyalar ichidan
  foreach f in array array[
    'private.telegram_allowed()', 'private.telegram_check(text)', 'private.telegram_user(bigint)',
    'private.telegram_place(uuid)', 'private.telegram_entry_json(private.telegram_entries)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- telegram_run() odam nomidan chaqiradi. private sxema API'da ochiq emas: saytdan to'g'ridan-to'g'ri
  -- chaqirib bo'lmaydi, ustiga har biri auth.uid() ning o'z yozuvlari bilan cheklangan
  foreach f in array array[
    'private.telegram_enter(text, bigint)', 'private.telegram_take(bigint)',
    'private.telegram_mark(bigint, text, text, uuid)', 'private.telegram_add(jsonb)',
    'private.telegram_batch_records(bigint)', 'private.telegram_fuel_day(uuid, uuid, date, bigint)',
    'private.telegram_document_twin(text, text)', 'private.telegram_store(bigint, boolean, jsonb)',
    'private.telegram_undo(bigint)', 'private.telegram_patch(bigint, text, text)',
    'private.telegram_context(uuid, boolean)', 'private.telegram_choose(bigint, uuid)',
    'private.telegram_entries_json(bigint, bigint)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- Sayt (tizimga kirgan odam)
  foreach f in array array[
    'public.telegram_bot_save(text, text)', 'public.telegram_bot_remove()', 'public.telegram_state()',
    'public.telegram_code()', 'public.telegram_unlink(bigint)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- Bot tizimga kirmaydi: himoya — uning maxfiy kaliti
  foreach f in array array[
    'public.telegram_begin(text, bigint, bigint)', 'public.telegram_link(text, bigint, text, text)',
    'public.telegram_leave(text, bigint)', 'public.telegram_run(text, bigint, text, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
end
$grants$;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
