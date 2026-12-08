-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — xavfsizlik (A-bosqich)
--
-- Nima qiladi:
--   1. Yagona admin: "admin" roli bazada faqat BITTA akkauntda bo'lishi mumkin
--      (sizniki). Hech kim — admin ham — boshqa odamni admin qila olmaydi.
--   2. Ikki bosqichli tasdiq (2FA): admin huquqlari faqat parol + telefondagi
--      Google Authenticator kodi bilan kirilganda ishlaydi (Supabase'da "aal2").
--      Parol o'g'irlansa ham, kodsiz bazadagi admin huquqlarini ishlatib bo'lmaydi —
--      bu ilova ichida emas, bazaning o'zida tekshiriladi.
--   3. Kirishlar tarixi (login_events): kim, qachon, qaysi IP va qurilmadan kirdi,
--      2FA kodi noto'g'ri terilgan urinishlar, avtomatik chiqishlar.
--   4. Xavfsizlik sozlamalari (security_settings): faol bo'lmaganda avtomatik chiqish
--      vaqti (admin va xodimlar uchun alohida). Faqat admin o'zgartiradi.
--
-- Qanday ishga tushiriladi: 20261210140000_daily_finance.sql dan KEYIN,
--   Supabase → SQL Editor → shu faylni to'liq joylab → Run.
--   Qayta ishga tushirsa ham zarar qilmaydi.
--
-- Telefon yo'qolsa (2FA kodini olib bo'lmasa): Supabase → SQL Editor'da
--   delete from auth.mfa_factors where user_id = (
--     select id from public.profiles where role = 'admin');
--   so'ng ilovaga parol bilan kirib, 2FA ni yangi telefonga qayta ulang.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. 2FA: joriy sessiya ikki bosqichli tasdiqdan o'tganmi?
-- ────────────────────────────────────────────────────────────────────────────

-- Supabase kirish tokenidagi "aal" qiymati: aal1 — faqat parol, aal2 — parol + kod
create or replace function private.mfa_verified()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

-- Joriy foydalanuvchining roli. Faol bo'lmasa yoki profili yo'q bo'lsa — NULL.
-- Admin faqat 2FA kodi bilan kirgan bo'lsa admin hisoblanadi; aks holda — hech kim
-- (o'z profilini ko'radi, xolos: ilova uni 2FA ekraniga yuboradi).
-- Bu bitta funksiya has_role(), is_active_user() va barcha RLS qoidalarida ishlatiladi.
create or replace function private.user_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active
    and (p.role <> 'admin' or private.mfa_verified())
$$;

-- "Mumkinmi?" — endi user_role() orqali (2FA'siz admin hech narsa qila olmaydi)
create or replace function private.can(p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select auth.uid() as id, private.user_role() as role
  )
  select coalesce(
    (select true from me where me.role = 'admin'),
    (
      select case p_action
        when 'view' then up.can_view
        when 'create' then up.can_create
        when 'edit' then up.can_edit
        when 'delete' then up.can_delete
      end
      from public.user_permissions up join me on up.user_id = me.id
      where me.role is not null and up.module = p_module
    ),
    (
      select case p_action
        when 'view' then rp.can_view
        when 'create' then rp.can_create
        when 'edit' then rp.can_edit
        when 'delete' then rp.can_delete
      end
      from public.role_permissions rp join me on rp.role = me.role
      where rp.module = p_module
    ),
    false
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Yagona admin
-- ────────────────────────────────────────────────────────────────────────────

do $single_admin$
begin
  if (select count(*) from public.profiles where role = 'admin') > 1 then
    raise exception 'BIR NECHTA ADMIN: bazada % ta admin bor. Admin faqat bitta (sizning akkauntingiz) boʻlishi kerak. Avval ortiqcha admin(lar)ni boshqa rolga oʻtkazing: update public.profiles set role = ''owner'' where email = ''...''; soʻng shu faylni qayta Run qiling',
      (select count(*) from public.profiles where role = 'admin');
  end if;
end
$single_admin$;

-- Bazaning o'zi ikkinchi adminni qabul qilmaydi
create unique index if not exists profiles_single_admin_idx
  on public.profiles (role) where role = 'admin';

-- Profil o'zgarishlari himoyasi (oldingi qoidalar + "boshqa odamni admin qilib bo'lmaydi")
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'PROFILE_ID_IMMUTABLE' using errcode = '42501';
  end if;
  new.created_at := old.created_at;

  if current_user in ('authenticated', 'anon') then
    if new.email is distinct from old.email then
      raise exception 'PROFILE_EMAIL_READONLY' using errcode = '42501';
    end if;
    if new.role is distinct from old.role and not private.has_role('admin') then
      raise exception 'ONLY_ADMIN_CAN_CHANGE_ROLE' using errcode = '42501';
    end if;
    -- Admin faqat bitta: hech kim (admin ham) boshqa odamga admin rolini bera olmaydi
    if new.role = 'admin' and old.role is distinct from 'admin' then
      raise exception 'ADMIN_IS_UNIQUE' using errcode = '42501';
    end if;
    -- Ega faqat oddiy xodimlarni (admin va boshqa egani emas) faollashtira oladi
    if new.is_active is distinct from old.is_active
       and not private.has_role('admin')
       and not (
         private.has_role('owner')
         and old.role not in ('admin', 'owner')
         and old.id <> auth.uid()
       ) then
      raise exception 'ONLY_ADMIN_CAN_CHANGE_ROLE' using errcode = '42501';
    end if;
  end if;

  if old.role = 'admin' and old.is_active
     and (new.role <> 'admin' or not new.is_active)
     and not exists (
       select 1 from public.profiles p
       where p.role = 'admin' and p.is_active and p.id <> old.id
     ) then
    raise exception 'LAST_ADMIN' using errcode = 'P0001',
      hint = 'Kamida bitta faol administrator qolishi shart';
  end if;

  return new;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Kirishlar tarixi
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.login_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- login — parol bilan kirdi; mfa_ok — 2FA kodi to'g'ri; mfa_failed — 2FA kodi noto'g'ri;
  -- mfa_enrolled — 2FA yangi telefonga ulandi; mfa_removed — telefon uzildi;
  -- logout — o'zi chiqdi; idle_logout — uzoq vaqt faol bo'lmagani uchun avtomatik chiqarildi
  kind text not null check (
    kind in ('login', 'mfa_ok', 'mfa_failed', 'mfa_enrolled', 'mfa_removed', 'logout', 'idle_logout')
  ),
  ip text check (ip is null or char_length(ip) <= 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 400),
  created_at timestamptz not null default now()
);
comment on table public.login_events is 'Kirishlar tarixi: kim, qachon, qayerdan (faqat record_login() yozadi)';

create index if not exists login_events_created_idx on public.login_events (created_at desc);
create index if not exists login_events_user_idx on public.login_events (user_id, created_at desc);

-- Ilova kirish/chiqish/2FA hodisasini yozadi. IP manzilni brauzer emas, server aniqlaydi.
-- Faqat o'zi haqida yoza oladi; minutiga 30 tadan ortig'i e'tiborsiz qoldiriladi.
create or replace function public.record_login(p_kind text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_headers jsonb;
  v_ip text;
begin
  if v_uid is null then
    raise exception 'NOT_SIGNED_IN' using errcode = '42501';
  end if;
  if p_kind not in ('login', 'mfa_ok', 'mfa_failed', 'mfa_enrolled', 'mfa_removed', 'logout', 'idle_logout') then
    raise exception 'BAD_KIND' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    return;
  end if;
  if (
    select count(*) from public.login_events
    where user_id = v_uid and created_at > now() - interval '1 minute'
  ) >= 30 then
    return;
  end if;

  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  v_ip := coalesce(
    nullif(btrim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), ''),
    nullif(btrim(v_headers ->> 'x-real-ip'), '')
  );

  insert into public.login_events (user_id, kind, ip, user_agent)
  values (v_uid, p_kind, left(v_ip, 100), left(nullif(btrim(p_user_agent), ''), 400));

  -- 180 kundan eski yozuvlar (shu foydalanuvchiniki) o'chiriladi
  delete from public.login_events
  where user_id = v_uid and created_at < now() - interval '180 days';
end;
$$;

alter table public.login_events enable row level security;

-- Ko'rish: admin — hammasini; har kim — o'zinikini. Yozish — faqat record_login() orqali.
drop policy if exists "login_events_select" on public.login_events;
create policy "login_events_select" on public.login_events for select to authenticated
  using ((select private.has_role('admin')) or user_id = (select auth.uid()));

grant select on public.login_events to authenticated;
grant select, insert, update, delete on public.login_events to service_role;
revoke insert, update, delete, truncate, references, trigger on public.login_events from authenticated;
revoke all on public.login_events from anon;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Xavfsizlik sozlamalari (bitta qator; faqat admin o'zgartiradi)
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.security_settings (
  id smallint primary key default 1 check (id = 1),
  -- Shuncha daqiqa hech narsa bosilmasa — tizimdan avtomatik chiqariladi
  admin_idle_minutes integer not null default 15 check (admin_idle_minutes between 5 and 240),
  staff_idle_minutes integer not null default 60 check (staff_idle_minutes between 5 and 720),
  updated_at timestamptz not null default now()
);
comment on table public.security_settings is 'Xavfsizlik sozlamalari (bitta qator, faqat admin o''zgartiradi)';

insert into public.security_settings (id) values (1) on conflict (id) do nothing;

alter table public.security_settings enable row level security;

drop policy if exists "security_settings_select" on public.security_settings;
create policy "security_settings_select" on public.security_settings for select to authenticated
  using ((select private.is_active_user()));
drop policy if exists "security_settings_update" on public.security_settings;
create policy "security_settings_update" on public.security_settings for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));

create or replace trigger security_settings_set_updated_at before update on public.security_settings
  for each row execute function private.set_updated_at();
create or replace trigger security_settings_audit after update on public.security_settings
  for each row execute function private.write_audit_log();

grant select, update on public.security_settings to authenticated;
grant select, insert, update, delete on public.security_settings to service_role;
revoke insert, delete, truncate, references, trigger on public.security_settings from authenticated;
revoke all on public.security_settings from anon;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Funksiyalar ruxsati
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.mfa_verified() from public, anon;
revoke all on function public.record_login(text, text) from public, anon;
grant execute on function private.mfa_verified() to authenticated, service_role;
grant execute on function public.record_login(text, text) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
