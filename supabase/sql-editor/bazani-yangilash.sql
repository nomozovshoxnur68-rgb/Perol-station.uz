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
--     20270108120000_fayl_ombori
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
  if to_regprocedure('private.add_extra_admin(text, boolean)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270107120000_ikkinchi_admin.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.file_open(text, uuid)') is not null then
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
-- A. fayl ombori: UzCloud S3 (AG-bosqich)
--   (manba: supabase/migrations/20270108120000_fayl_ombori.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Jadvallar (private — API'dan umuman ko'rinmaydi)
-- ────────────────────────────────────────────────────────────────────────────

-- Yoqilganmi va server qismi o'zini tanitadigan kalit
create table if not exists private.file_store (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  -- Bazaning o'zi (pg_cron + pg_net) /api/fayl ni shu kalit bilan chaqiradi
  secret text not null default (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ),
  last_run_at timestamptz,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into private.file_store (id) values (true) on conflict (id) do nothing;
alter table private.file_store enable row level security;
revoke all on private.file_store from public, anon, authenticated, service_role;

-- Har bir faylning UzCloud'dagi nusxasi. copied_at bo'sh — hali ko'chirilmagan
create table if not exists private.file_copies (
  kind text not null check (kind in ('document', 'expense', 'terminal')),
  -- document — data.document_files.id, expense — xarajat id si, terminal — to'lov id si
  ref_id uuid not null,
  storage_key text not null unique
    check (storage_key ~ '^(document|expense|terminal)/[0-9]{4}/[0-9a-f-]{36}\.(pdf|jpg|png|webp|bin)$'),
  mime text,
  size integer,
  sha256 text,
  copied_at timestamptz,
  attempts smallint not null default 0,
  next_try_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  primary key (kind, ref_id)
);
create index if not exists file_copies_waiting_idx
  on private.file_copies (next_try_at) where copied_at is null;
alter table private.file_copies enable row level security;
revoke all on private.file_copies from public, anon, authenticated, service_role;

-- Ilovada o'chirilgan yoki almashtirilgan fayllar: UzCloud'dan 30 kundan keyin o'chadi
create table if not exists private.file_trash (
  storage_key text primary key,
  delete_after timestamptz not null default now() + interval '30 days'
);
create index if not exists file_trash_due_idx on private.file_trash (delete_after);
alter table private.file_trash enable row level security;
revoke all on private.file_trash from public, anon, authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Ko'chiriladigan fayllar
-- ────────────────────────────────────────────────────────────────────────────

-- Hajm taxminiy: rasmlar base64 matn bo'lib turadi (haqiqiysidan 4/3 marta katta)
create or replace view private.file_sources as
  select 'document'::text as kind, f.id as ref_id, f.uploaded_at as added_at, f.size::bigint as size
  from data.document_files f
  union all
  select 'expense', r.expense_id, r.created_at, (octet_length(r.image)::bigint * 3) / 4
  from data.expense_receipts r
  union all
  select 'terminal', r.payment_id, r.created_at, (octet_length(r.image)::bigint * 3) / 4
  from data.terminal_receipts r
  where r.image is not null;
revoke all on private.file_sources from public, anon, authenticated, service_role;

create or replace function private.file_content(
  p_kind text, p_ref uuid, out o_mime text, out o_bytes bytea
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_image text;
begin
  if p_kind = 'document' then
    select f.mime, f.content into o_mime, o_bytes from data.document_files f where f.id = p_ref;
    return;
  elsif p_kind = 'expense' then
    select r.image into v_image from data.expense_receipts r where r.expense_id = p_ref;
  else
    select r.image into v_image from data.terminal_receipts r where r.payment_id = p_ref;
  end if;
  -- "data:image/jpeg;base64,...."
  o_mime := split_part(split_part(v_image, ';', 1), ':', 2);
  o_bytes := decode(split_part(v_image, ',', 2), 'base64');
end;
$$;

-- Fayl o'chirilsa yoki rasm almashtirilsa: eski nusxa savatga, yangisi — navbatga
create or replace function private.file_copy_forget()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref uuid;
  v_key text;
begin
  if tg_argv[0] = 'document' then
    v_ref := old.id;
  elsif tg_argv[0] = 'expense' then
    v_ref := old.expense_id;
  else
    v_ref := old.payment_id;
  end if;
  delete from private.file_copies c where c.kind = tg_argv[0] and c.ref_id = v_ref
  returning c.storage_key into v_key;
  if v_key is not null then
    insert into private.file_trash (storage_key) values (v_key) on conflict (storage_key) do nothing;
  end if;
  return null;
end;
$$;

create or replace trigger document_files_copy_forget after delete on data.document_files
  for each row execute function private.file_copy_forget('document');
create or replace trigger expense_receipts_copy_forget after delete on data.expense_receipts
  for each row execute function private.file_copy_forget('expense');
create or replace trigger expense_receipts_copy_changed after update of image on data.expense_receipts
  for each row when (old.image is distinct from new.image)
  execute function private.file_copy_forget('expense');
create or replace trigger terminal_receipts_copy_forget after delete on data.terminal_receipts
  for each row execute function private.file_copy_forget('terminal');
create or replace trigger terminal_receipts_copy_changed after update of image on data.terminal_receipts
  for each row when (old.image is distinct from new.image)
  execute function private.file_copy_forget('terminal');

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Ko'chirish: faqat server qismi, maxfiy kalit bilan
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.file_secret_check(p_secret text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_secret is null or char_length(p_secret) not between 32 and 200
    or not exists (select 1 from private.file_store s where s.secret = p_secret) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end;
$$;

-- Navbatdagi bitta fayl. Kalit (storage_key) bir marta beriladi: qayta urinish o'sha joyga yozadi.
-- Olingan fayl 5 daqiqaga band qilinadi — ikki ishga tushirish bitta faylni olmaydi
create or replace function public.file_copy_next(p_secret text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
  v_key text;
  v_mime text;
  v_bytes bytea;
  v_sha text;
begin
  perform private.file_secret_check(p_secret);
  if not exists (select 1 from private.file_store f where f.enabled) then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtext('zapravka.file_copy'));
  for i in 1..10 loop
    select x.kind, x.ref_id, x.added_at into s
    from private.file_sources x
    left join private.file_copies c on c.kind = x.kind and c.ref_id = x.ref_id
    where c.ref_id is null or (c.copied_at is null and c.next_try_at <= now())
    -- Hali urinilmaganlari birinchi: bitta buzuq fayl qolganlarini to'xtatib turmaydi
    order by (c.ref_id is not null), x.added_at
    limit 1;
    if not found then
      return null;
    end if;

    v_bytes := null;
    begin
      select f.o_mime, f.o_bytes into v_mime, v_bytes from private.file_content(s.kind, s.ref_id) f;
    exception when others then
      v_bytes := null;
    end;
    v_sha := encode(sha256(v_bytes), 'hex');

    insert into private.file_copies as c
      (kind, ref_id, storage_key, mime, size, sha256, attempts, next_try_at, last_error)
    values (
      s.kind, s.ref_id,
      s.kind || '/' || to_char(s.added_at, 'YYYY') || '/' || gen_random_uuid() || case v_mime
        when 'application/pdf' then '.pdf' when 'image/png' then '.png'
        when 'image/webp' then '.webp' when 'image/jpeg' then '.jpg' else '.bin' end,
      v_mime, octet_length(v_bytes), v_sha, 1,
      now() + case when v_bytes is null then interval '1 day' else interval '5 minutes' end,
      case when v_bytes is null then 'CONTENT_INVALID' end
    )
    on conflict (kind, ref_id) do update set
      attempts = least(c.attempts + 1, 1000),
      next_try_at = excluded.next_try_at,
      last_error = coalesce(excluded.last_error, c.last_error)
    returning c.storage_key into v_key;

    if v_bytes is not null then
      return jsonb_build_object(
        'kind', s.kind, 'ref', s.ref_id, 'key', v_key, 'mime', v_mime, 'sha256', v_sha,
        'data', translate(encode(v_bytes, 'base64'), chr(10), '')
      );
    end if;
  end loop;
  return null;
end;
$$;

-- Server faylni UzCloud'ga yozib, qayta o'qib solishtirgandan keyin chaqiradi.
-- false — fayl shu orada almashtirilgan (yangisi navbatda), eski nusxa savatda
create or replace function public.file_copy_done(p_secret text, p_key text, p_sha256 text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.file_secret_check(p_secret);
  update private.file_copies c set copied_at = now(), last_error = null
  where c.storage_key = p_key and c.sha256 = p_sha256;
  return found;
end;
$$;

-- Xato: 10 daqiqa, 20 daqiqa, 40 daqiqa ... ko'pi bilan 1 kundan keyin yana uriniladi
create or replace function public.file_copy_failed(p_secret text, p_key text, p_error text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.file_secret_check(p_secret);
  update private.file_copies c set
    last_error = case when p_error ~ '^[A-Z0-9_]{2,40}$' then p_error else 'UNKNOWN' end,
    next_try_at = now() + least(interval '5 minutes' * (2 ^ least(c.attempts, 9)), interval '1 day')
  where c.storage_key = p_key and c.copied_at is null;
end;
$$;

-- Muddati kelgan savat (har ishga tushganda bir marta chaqiriladi — vaqti ham yoziladi)
create or replace function public.file_trash_next(p_secret text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.file_secret_check(p_secret);
  update private.file_store s set last_run_at = now() where s.id;
  return coalesce((
    select jsonb_agg(t.storage_key)
    from (
      select x.storage_key from private.file_trash x
      where x.delete_after <= now() and exists (select 1 from private.file_store s where s.enabled)
      order by x.delete_after limit 50
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.file_trash_done(p_secret text, p_key text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.file_secret_check(p_secret);
  delete from private.file_trash t where t.storage_key = p_key and t.delete_after <= now();
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Ochish: tizimga kirgan odam
-- ────────────────────────────────────────────────────────────────────────────

-- Sayt UzCloud'dan o'qisinmi (o'chiq bo'lsa — bazadan, avvalgidek)
create or replace function public.file_store_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and exists (select 1 from private.file_store s where s.enabled)
$$;

-- Ko'chirilgan faylning ombordagi manzili; ko'chirilmagan bo'lsa — null (bazadan ochiladi).
-- Ruxsatni avvalgi funksiyalarning O'ZI tekshiradi, shuning uchun qoida ikki joyda yozilmaydi;
-- hujjat ochilgani ham o'sha yerda jurnalga tushadi. Manzilning o'zi hech narsa bermaydi:
-- ombor yopiq, vaqtinchalik havolani faqat server qismi yasaydi
create or replace function public.file_open(p_kind text, p_ref uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
  v_name text;
begin
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.storage_key, x.mime, x.size into c
  from private.file_copies x
  where x.kind = p_kind and x.ref_id = p_ref and x.copied_at is not null
    and exists (select 1 from private.file_store s where s.enabled);
  if not found then
    return null;
  end if;
  if p_kind = 'document' then
    v_name := public.document_open(p_ref) ->> 'name';
  elsif p_kind = 'expense' then
    if public.expense_receipt(p_ref) is null then
      return null;
    end if;
  elsif public.terminal_receipt_image(p_ref) is null then
    return null;
  end if;
  return jsonb_build_object('key', c.storage_key, 'name', v_name, 'mime', c.mime, 'size', c.size);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Admin panel → Tizim
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.file_admin_check()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() or not private.has_role('admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.file_store_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.file_admin_check();
  return (
    select jsonb_build_object(
      'enabled', (select f.enabled from private.file_store f),
      'last_run_at', (select f.last_run_at from private.file_store f),
      -- Ombordagi CORS qoidasi uchun: brauzer faylni faqat shu saytdan o'qiy oladi
      'site_url', (select a.site_url from private.ai_config a),
      'total', count(*),
      'total_size', coalesce(sum(s.size), 0),
      'copied', count(c.copied_at),
      'copied_size', coalesce(sum(c.size) filter (where c.copied_at is not null), 0),
      'failed', count(*) filter (where c.copied_at is null and c.last_error is not null),
      'last_error', (
        select e.last_error from private.file_copies e
        where e.copied_at is null and e.last_error is not null
        order by e.next_try_at desc limit 1
      ),
      'last_copied_at', max(c.copied_at)
    )
    from private.file_sources s
    left join private.file_copies c on c.kind = s.kind and c.ref_id = s.ref_id
  );
end;
$$;

create or replace function public.file_store_switch(p_on boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.file_admin_check();
  update private.file_store s
  set enabled = coalesce(p_on, false), updated_by = auth.uid(), updated_at = now()
  where s.id;
end;
$$;

-- Saytning server qismini chaqiradi (kalit sarlavhada, hech kimga ko'rsatilmaydi)
create or replace function private.file_store_call()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select a.site_url, f.secret into v_url, v_secret
  from private.file_store f cross join private.ai_config a;
  perform net.http_post(
    url := v_url || '/api/fayl?task=tick',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Fayl-Secret', v_secret),
    timeout_milliseconds := 60000
  );
end;
$$;

-- "Hozir ko'chirish" tugmasi; xato bergan fayllar ham navbatni kutmasdan qayta uriniladi
create or replace function public.file_store_run()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.file_admin_check();
  if not exists (select 1 from private.file_store s where s.enabled) then
    raise exception 'FILE_STORE_OFF' using errcode = '22023';
  end if;
  update private.file_copies c set next_try_at = now()
  where c.copied_at is null and c.last_error is not null;
  begin
    perform private.file_store_call();
  exception when invalid_schema_name or undefined_function then
    raise exception 'FILE_NET_MISSING' using errcode = '55000';
  end;
end;
$$;

-- Har 10 daqiqada: yoqilgan va ish bor bo'lsagina sayt chaqiriladi
create or replace function private.file_store_tick()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from private.file_store s where s.enabled) and (
    exists (
      select 1 from private.file_sources x
      left join private.file_copies c on c.kind = x.kind and c.ref_id = x.ref_id
      where c.ref_id is null or (c.copied_at is null and c.next_try_at <= now())
    )
    or exists (select 1 from private.file_trash t where t.delete_after <= now())
  ) then
    perform private.file_store_call();
  end if;
end;
$$;

do $cron$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron yoʻq: fayllar faqat "Hozir koʻchirish" tugmasi bilan koʻchadi';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('zapravka-file-copy', '*/10 * * * *', 'select private.file_store_tick()');
  exception when others then
    raise notice 'Fayl koʻchirish vazifasini qoʻshib boʻlmadi (%)', sqlerrm;
  end;
end;
$cron$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Huquqlar (grant) — jonli bazada avtomatik berilmaydi
-- ────────────────────────────────────────────────────────────────────────────

do $grants$
declare
  f text;
begin
  foreach f in array array[
    'private.file_content(text, uuid)', 'private.file_copy_forget()',
    'private.file_secret_check(text)', 'private.file_admin_check()',
    'private.file_store_call()', 'private.file_store_tick()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- Server qismi: odamning tokenisiz keladi, o'rniga maxfiy kalit beradi
  foreach f in array array[
    'public.file_copy_next(text)', 'public.file_copy_done(text, text, text)',
    'public.file_copy_failed(text, text, text)', 'public.file_trash_next(text)',
    'public.file_trash_done(text, text)'
  ] loop
    execute format('revoke all on function %s from public, authenticated', f);
    execute format('grant execute on function %s to anon, service_role', f);
  end loop;
  -- Tizimga kirgan odam (ruxsat har birining ichida tekshiriladi)
  foreach f in array array[
    'public.file_store_enabled()', 'public.file_open(text, uuid)', 'public.file_store_status()',
    'public.file_store_switch(boolean)', 'public.file_store_run()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$grants$;

-- API yangi funksiyalarni darhol ko'rsin

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
