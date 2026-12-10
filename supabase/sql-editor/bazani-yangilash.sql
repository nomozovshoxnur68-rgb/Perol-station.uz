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
-- Ichida, tartib bilan, quyidagi 4 ta migratsiya bor (ularni alohida ishga
--   tushirish shart emas):
--     20261214120000_kolonkalar
--     20261215120000_ai_nazorat
--     20261216120000_shoxobchalar
--     20261217120000_zapravkalar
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
  if to_regclass('public.branches') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261213120000_customers_branches.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regclass('public.stations') is not null then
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
-- A. F-bosqich: admin bo'limlarini topshirish va Kolonkalar
--   (manba: supabase/migrations/20261214120000_kolonkalar.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Bo'limlar ro'yxati, panel chegaralari va "Admin panelda" belgisi
-- ────────────────────────────────────────────────────────────────────────────

-- Ruxsat beriladigan bo'limlar (ilovadagi src/features/auth/permissions.ts bilan bir xil)
create or replace function private.permission_modules()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'dashboard', 'vehicles', 'fuel', 'finance', 'cash',
    'employees', 'shifts', 'reports', 'excel', 'cameras', 'audit',
    'kassa', 'terminal', 'rahbar',
    'branches', 'customers', 'kolonka'
  ]::text[]
$$;

-- Admin panelda sahifasi bor bo'limlar — faqat shularga "Admin panelda" belgisi qo'yiladi.
-- (vehicles → Sotuvlar; fuel → Yoqilg'i turlari, Kirimlar, Qoldiq; finance → Kunlik hisob,
-- Kirim, Chiqim, Toifalar; audit → Faollik jurnali va h.k.)
create or replace function private.admin_modules()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'vehicles', 'fuel', 'finance', 'cash', 'employees', 'shifts',
    'cameras', 'audit', 'excel', 'branches', 'customers'
  ]::text[]
$$;

-- Bo'limga kira oladigan rollar (admin doim kiradi). null — cheklov yo'q.
create or replace function private.panel_roles(p_module text)
returns public.app_role[]
language sql
immutable
set search_path = ''
as $$
  select case p_module
    when 'kassa' then array['owner', 'cashier']::public.app_role[]
    when 'terminal' then array['owner', 'cashier', 'accountant']::public.app_role[]
    when 'rahbar' then array['owner']::public.app_role[]
    when 'kolonka' then array['owner', 'cashier', 'operator']::public.app_role[]
  end
$$;

alter table public.role_permissions add column if not exists can_admin boolean not null default false;
alter table public.user_permissions add column if not exists can_admin boolean;

-- Ko'ra olmaydigan narsani admin panelda ko'rsatish ham ma'nosiz
alter table public.role_permissions drop constraint if exists role_permissions_view_first;
alter table public.role_permissions add constraint role_permissions_view_first check (
  can_view or not (can_create or can_edit or can_delete or can_admin)
);
alter table public.role_permissions drop constraint if exists role_permissions_admin_module;
alter table public.role_permissions add constraint role_permissions_admin_module check (
  not can_admin or module = any (private.admin_modules())
);
alter table public.user_permissions drop constraint if exists user_permissions_admin_module;
alter table public.user_permissions add constraint user_permissions_admin_module check (
  can_admin is not true or module = any (private.admin_modules())
);

-- Yangi bo'limlarning boshlang'ich ruxsatlari (V — ko'rish, C — qo'shish, E — o'zgartirish, D — o'chirish).
-- Kolonka: ega qo'shadi va sozlaydi; kassir va operator ko'radi. Ma'lumot kiritish —
-- faqat admin biriktirgan odamlarga (pump_access).
insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, r.module,
  position('V' in r.flags) > 0,
  position('C' in r.flags) > 0,
  position('E' in r.flags) > 0,
  position('D' in r.flags) > 0
from (values
  ('owner', 'branches', ''), ('manager', 'branches', ''), ('cashier', 'branches', ''),
  ('operator', 'branches', ''), ('accountant', 'branches', ''),
  -- Ega mijozlar ro'yxatini avval ham ko'rardi (admin_customers)
  ('owner', 'customers', 'V'), ('manager', 'customers', ''), ('cashier', 'customers', ''),
  ('operator', 'customers', ''), ('accountant', 'customers', ''),
  ('owner', 'kolonka', 'VCED'), ('cashier', 'kolonka', 'V'), ('operator', 'kolonka', 'V'),
  ('manager', 'kolonka', ''), ('accountant', 'kolonka', '')
) as r (role, module, flags)
on conflict (role, module) do nothing;

-- Buxgalter endi Terminal panelini ko'radi (faqat bir marta: admin keyin o'zgartirgan bo'lsa tegilmaydi)
update public.role_permissions
set can_view = true
where role = 'accountant' and module = 'terminal' and not can_view and updated_at = created_at;

-- "Mumkinmi?" — endi 5-amal bilan: 'admin' — bo'lim admin panelda ko'rinadimi.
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
      select false from me
      where private.panel_roles(p_module) is not null
        and (me.role is null or not (me.role = any (private.panel_roles(p_module))))
    ),
    (
      select case p_action
        when 'view' then up.can_view
        when 'create' then up.can_create
        when 'edit' then up.can_edit
        when 'delete' then up.can_delete
        when 'admin' then up.can_admin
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
        when 'admin' then rp.can_admin
      end
      from public.role_permissions rp join me on rp.role = me.role
      where rp.module = p_module
    ),
    false
  )
$$;

-- Ilova menyusi uchun: har bir bo'lim bo'yicha 5 ta belgi
create or replace function public.my_permissions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(
      m.module,
      jsonb_build_object(
        'view', private.can(m.module, 'view'),
        'create', private.can(m.module, 'create'),
        'edit', private.can(m.module, 'edit'),
        'delete', private.can(m.module, 'delete'),
        'admin', private.can(m.module, 'admin')
      )
    ),
    '{}'::jsonb
  )
  from unnest(private.permission_modules()) as m (module)
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Shoxobchalar va mijozlar — endi ruxsatlar jadvaliga qaraydi
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "branches_select" on public.branches;
create policy "branches_select" on public.branches for select to authenticated
  using (is_active or (select private.can('branches', 'view')));
drop policy if exists "branches_insert" on public.branches;
create policy "branches_insert" on public.branches for insert to authenticated
  with check ((select private.can('branches', 'create')));
drop policy if exists "branches_update" on public.branches;
create policy "branches_update" on public.branches for update to authenticated
  using ((select private.can('branches', 'edit')))
  with check ((select private.can('branches', 'edit')));
drop policy if exists "branches_delete" on public.branches;
create policy "branches_delete" on public.branches for delete to authenticated
  using ((select private.can('branches', 'delete')));

-- Yoqilg'i narxi va bosimi — shoxobchaning bir qismi: o'zgartirish huquqi bilan
drop policy if exists "branch_fuels_select" on public.branch_fuels;
create policy "branch_fuels_select" on public.branch_fuels for select to authenticated
  using (
    exists (
      select 1 from public.branches b
      where b.id = branch_id and (b.is_active or (select private.can('branches', 'view')))
    )
  );
drop policy if exists "branch_fuels_insert" on public.branch_fuels;
create policy "branch_fuels_insert" on public.branch_fuels for insert to authenticated
  with check ((select private.can('branches', 'edit')));
drop policy if exists "branch_fuels_update" on public.branch_fuels;
create policy "branch_fuels_update" on public.branch_fuels for update to authenticated
  using ((select private.can('branches', 'edit')))
  with check ((select private.can('branches', 'edit')));
drop policy if exists "branch_fuels_delete" on public.branch_fuels;
create policy "branch_fuels_delete" on public.branch_fuels for delete to authenticated
  using ((select private.can('branches', 'edit')));

drop policy if exists "customers_select" on public.customers;
create policy "customers_select" on public.customers for select to authenticated
  using (id = (select auth.uid()) or (select private.can('customers', 'view')));

drop policy if exists "customer_vehicles_select" on public.customer_vehicles;
create policy "customer_vehicles_select" on public.customer_vehicles for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.can('customers', 'view')));
drop policy if exists "customer_vehicles_delete" on public.customer_vehicles;
create policy "customer_vehicles_delete" on public.customer_vehicles for delete to authenticated
  using (customer_id = (select auth.uid()) or (select private.can('customers', 'delete')));

-- Mijozlar ro'yxati: "Mijozlar" bo'limini ko'ra oladiganlar uchun
create or replace function public.admin_customers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can('customers', 'view') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
    from (
      select
        c.created_at,
        jsonb_build_object(
          'id', c.id,
          'email', c.email,
          'full_name', c.full_name,
          'phone', c.phone,
          'created_at', c.created_at,
          'plates', (
            select coalesce(
              jsonb_agg(
                jsonb_build_object('id', cv.id, 'plate_number', cv.plate_number, 'label', cv.label)
                order by cv.created_at
              ),
              '[]'::jsonb
            )
            from public.customer_vehicles cv where cv.customer_id = c.id
          ),
          'visits', (
            select count(*) from public.vehicles v
            join public.customer_vehicles cv on cv.plate_number = v.plate_number
            where cv.customer_id = c.id
          ),
          'last_visit', (
            select max(v.recorded_at) from public.vehicles v
            join public.customer_vehicles cv on cv.plate_number = v.plate_number
            where cv.customer_id = c.id
          )
        ) as row_data
      from public.customers c
    ) list
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Kolonkalar: kim qo'shadi, kim ko'radi
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists "pumps_select" on public.pumps;
create policy "pumps_select" on public.pumps for select to authenticated
  using (
    (select private.can('kolonka', 'view'))
    or (select private.can('kassa', 'view'))
    or (select private.can('fuel', 'view'))
  );
drop policy if exists "pumps_insert" on public.pumps;
create policy "pumps_insert" on public.pumps for insert to authenticated
  with check ((select private.can('kolonka', 'create')));
drop policy if exists "pumps_update" on public.pumps;
create policy "pumps_update" on public.pumps for update to authenticated
  using ((select private.can('kolonka', 'edit')))
  with check ((select private.can('kolonka', 'edit')));
drop policy if exists "pumps_delete" on public.pumps;
create policy "pumps_delete" on public.pumps for delete to authenticated
  using ((select private.can('kolonka', 'delete')));

-- Har bir kolonkaga admin biriktirgan odamlar: shu kolonkaga ma'lumot kiritadi va tuzatadi
create table if not exists public.pump_access (
  pump_id uuid not null references public.pumps (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (pump_id, user_id)
);
comment on table public.pump_access is 'Kolonkaga ma''lumot kiritishga admin ruxsat bergan odamlar';

create index if not exists pump_access_user_idx on public.pump_access (user_id);

-- Faqat Kolonkalar paneliga kira oladigan xodim (ega, kassir, operator) biriktiriladi
create or replace function private.check_pump_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = new.user_id and p.role = any (private.panel_roles('kolonka'))
  ) then
    raise exception 'PUMP_ACCESS_ROLE' using errcode = 'P0001',
      hint = 'Kolonkaga faqat ega, kassir yoki operator biriktiriladi';
  end if;
  if current_user in ('authenticated', 'anon') then
    new.created_by := auth.uid();
    new.created_at := now();
  end if;
  return new;
end;
$$;

create or replace trigger pump_access_check before insert on public.pump_access
  for each row execute function private.check_pump_access();
create or replace trigger pump_access_audit after insert or update or delete on public.pump_access
  for each row execute function private.write_audit_log();

alter table public.pump_access enable row level security;

drop policy if exists "pump_access_select" on public.pump_access;
create policy "pump_access_select" on public.pump_access for select to authenticated
  using ((select private.can('kolonka', 'view')));
-- Biriktirish va olib tashlash — faqat admin ("men tasdiqlagan odamlar")
drop policy if exists "pump_access_insert" on public.pump_access;
create policy "pump_access_insert" on public.pump_access for insert to authenticated
  with check ((select private.has_role('admin')));
drop policy if exists "pump_access_delete" on public.pump_access;
create policy "pump_access_delete" on public.pump_access for delete to authenticated
  using ((select private.has_role('admin')));

-- Shu kolonkaga ma'lumot kiritish mumkinmi: admin yoki biriktirilgan (va panelga kira oladigan) odam
create or replace function private.pump_editor(p_pump_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.user_role() = 'admin', false)
    or (
      private.can('kolonka', 'view')
      and exists (
        select 1 from public.pump_access a
        where a.pump_id = p_pump_id and a.user_id = auth.uid()
      )
    )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kolonka ma'lumotlari
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.pump_readings (
  id uuid primary key default gen_random_uuid(),
  pump_id uuid not null references public.pumps (id) on delete cascade,
  -- device — kolonka qurilmasi yubordi; manual — odam qo'lda kiritdi
  source text not null default 'manual' check (source in ('device', 'manual')),
  -- Voqea qachon bo'lgan (qurilma yuborgan vaqt yoki odam ko'rsatgan vaqt)
  recorded_at timestamptz not null default now(),
  -- Shu safar qancha quyildi (kolonkaning o'lchov birligida: m³, l, kg)
  volume numeric(12, 3) check (volume is null or volume between 0 and 100000),
  unit_price numeric(14, 2) check (unit_price is null or unit_price >= 0),
  amount numeric(16, 2) check (amount is null or amount >= 0),
  -- Bosim (bar/atm) va harorat (°C)
  pressure numeric(6, 1) check (pressure is null or pressure between 0 and 400),
  temperature numeric(5, 1) check (temperature is null or temperature between -60 and 90),
  -- Hisoblagichning umumiy ko'rsatkichi
  meter_total numeric(14, 3) check (meter_total is null or meter_total >= 0),
  note text check (note is null or char_length(note) <= 300),
  -- Qurilmaning o'z yozuv raqami: bir xil yozuv ikki marta kelsa, ikkinchisi tashlanadi
  device_ref text check (device_ref is null or char_length(device_ref) <= 80),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pump_readings_not_empty check (
    volume is not null or pressure is not null or meter_total is not null or temperature is not null
  )
);
comment on table public.pump_readings is 'Kolonka ma''lumotlari: quyilgan miqdor, summa, bosim, harorat, hisoblagich';

create index if not exists pump_readings_pump_idx on public.pump_readings (pump_id, recorded_at desc);
create unique index if not exists pump_readings_device_ref_key
  on public.pump_readings (pump_id, device_ref) where device_ref is not null;

-- Odam qurilma yozuvini soxtalashtira olmaydi: kolonka, manba va qurilma raqami o'zgarmaydi
create or replace function private.guard_pump_reading()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.source := 'manual';
      new.device_ref := null;
    else
      new.pump_id := old.pump_id;
      new.source := old.source;
      new.device_ref := old.device_ref;
    end if;
  end if;
  -- Summa berilmagan bo'lsa: miqdor × narx
  if new.amount is null and new.volume is not null and new.unit_price is not null then
    new.amount := round(new.volume * new.unit_price, 2);
  end if;
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  return new;
end;
$$;

create or replace trigger pump_readings_guard before insert or update on public.pump_readings
  for each row execute function private.guard_pump_reading();
create or replace trigger pump_readings_set_updated_at before update on public.pump_readings
  for each row execute function private.set_updated_at();
create or replace trigger pump_readings_set_creator before insert or update on public.pump_readings
  for each row execute function private.set_creator();
-- Jurnal: qo'lda kiritilganlar va har qanday tuzatish/o'chirish (qurilmaning har bir
-- yozuvi jurnalni to'ldirib yubormasin)
create or replace trigger pump_readings_audit_insert after insert on public.pump_readings
  for each row when (new.source = 'manual') execute function private.write_audit_log();
create or replace trigger pump_readings_audit_change after update or delete on public.pump_readings
  for each row execute function private.write_audit_log();

alter table public.pump_readings enable row level security;

drop policy if exists "pump_readings_select" on public.pump_readings;
create policy "pump_readings_select" on public.pump_readings for select to authenticated
  using ((select private.can('kolonka', 'view')));
drop policy if exists "pump_readings_insert" on public.pump_readings;
create policy "pump_readings_insert" on public.pump_readings for insert to authenticated
  with check (source = 'manual' and private.pump_editor(pump_id));
-- Qurilma yozuvi o'zgartirilmaydi; qo'lda kiritilganini — biriktirilgan odam tuzatadi
drop policy if exists "pump_readings_update" on public.pump_readings;
create policy "pump_readings_update" on public.pump_readings for update to authenticated
  using (source = 'manual' and private.pump_editor(pump_id))
  with check (source = 'manual' and private.pump_editor(pump_id));
-- O'chirish: qo'lda kiritilganini — biriktirilgan odam; qurilmanikini — faqat admin
drop policy if exists "pump_readings_delete" on public.pump_readings;
create policy "pump_readings_delete" on public.pump_readings for delete to authenticated
  using (
    (source = 'manual' and private.pump_editor(pump_id))
    or (select private.has_role('admin'))
  );

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Qurilma kalitlari (API orqali ma'lumot yuborish)
-- ────────────────────────────────────────────────────────────────────────────

-- Kalitning o'zi saqlanmaydi — faqat SHA-256 xeshi. Jadval "private" sxemada: API orqali
-- hech kim o'qiy olmaydi, faqat quyidagi funksiyalar ishlatadi.
create table if not exists private.pump_device_keys (
  pump_id uuid primary key references public.pumps (id) on delete cascade,
  key_hash bytea not null unique,
  -- Ekranda ko'rsatish uchun: "zk_…9f3a"
  key_hint text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Qurilma oxirgi marta qachon ma'lumot yubordi
  last_seen_at timestamptz
);
revoke all on private.pump_device_keys from public, anon, authenticated;

-- Yangi kalit (eskisi bekor bo'ladi). Faqat admin. Kalit faqat shu javobda ko'rinadi.
create or replace function public.pump_key_issue(p_pump_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.pumps p where p.id = p_pump_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  -- 2 ta tasodifiy UUID (kriptografik tasodifiy manbadan) → 64 belgili kalit
  v_key := 'zk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into private.pump_device_keys (pump_id, key_hash, key_hint, created_by, created_at, last_seen_at)
  values (p_pump_id, sha256(convert_to(v_key, 'UTF8')), 'zk_…' || right(v_key, 4), auth.uid(), now(), null)
  on conflict (pump_id) do update
    set key_hash = excluded.key_hash,
        key_hint = excluded.key_hint,
        created_by = excluded.created_by,
        created_at = excluded.created_at,
        last_seen_at = null;

  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'pump_device_keys', p_pump_id, null,
    jsonb_build_object('key_hint', 'zk_…' || right(v_key, 4)));

  return v_key;
end;
$$;

-- Kalitni o'chirish: qurilma boshqa ma'lumot yubora olmaydi
create or replace function public.pump_key_revoke(p_pump_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  delete from private.pump_device_keys where pump_id = p_pump_id;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'delete', 'pump_device_keys', p_pump_id, null, null);
end;
$$;

-- Kolonka qurilmasi ma'lumot yuboradi. Kirish — faqat kalit bilan (tizimga kirish shart emas).
-- p_readings — bitta yozuv yoki ro'yxat (200 tagacha):
--   { "time": "2026-12-14T08:30:00+05:00", "volume": 12.5, "price": 4500, "amount": 56250,
--     "pressure": 198.5, "temperature": 21.3, "meter": 123456.7, "id": "qurilma-yozuv-raqami" }
-- Hammasi ixtiyoriy, lekin volume / pressure / meter / temperature dan bittasi bo'lishi shart.
create or replace function public.pump_ingest(p_key text, p_readings jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_pump_id uuid;
  v_pump_name text;
  v_pump_active boolean;
  v_items jsonb;
  v_item jsonb;
  v_index integer := 0;
  v_saved integer := 0;
  v_rows integer;
  v_at timestamptz;
  v_volume numeric;
  v_price numeric;
  v_amount numeric;
  v_pressure numeric;
  v_temperature numeric;
  v_meter numeric;
  v_ref text;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    raise exception 'PUMP_KEY_INVALID' using errcode = '28000';
  end if;

  select p.id, p.name, p.is_active into v_pump_id, v_pump_name, v_pump_active
  from private.pump_device_keys k
  join public.pumps p on p.id = k.pump_id
  where k.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if v_pump_id is null then
    raise exception 'PUMP_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_pump_active then
    raise exception 'PUMP_INACTIVE' using errcode = '42501';
  end if;

  v_items := case jsonb_typeof(p_readings)
    when 'array' then p_readings
    when 'object' then jsonb_build_array(p_readings)
  end;
  if v_items is null or jsonb_array_length(v_items) = 0 then
    raise exception 'READINGS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 200 then
    raise exception 'TOO_MANY_READINGS' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_index := v_index + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'READING_INVALID %', v_index using errcode = '22023';
    end if;

    begin
      v_at := coalesce((v_item ->> 'time')::timestamptz, now());
      v_volume := (v_item ->> 'volume')::numeric;
      v_price := (v_item ->> 'price')::numeric;
      v_amount := (v_item ->> 'amount')::numeric;
      v_pressure := (v_item ->> 'pressure')::numeric;
      v_temperature := (v_item ->> 'temperature')::numeric;
      v_meter := (v_item ->> 'meter')::numeric;
    exception when others then
      raise exception 'READING_INVALID %', v_index using errcode = '22023';
    end;
    v_ref := nullif(btrim(coalesce(v_item ->> 'id', '')), '');

    if v_at > now() + interval '10 minutes' or v_at < now() - interval '35 days'
      or (v_volume is not null and v_volume not between 0 and 100000)
      or (v_price is not null and v_price not between 0 and 100000000)
      or (v_amount is not null and v_amount not between 0 and 100000000000)
      or (v_pressure is not null and v_pressure not between 0 and 400)
      or (v_temperature is not null and v_temperature not between -60 and 90)
      or (v_meter is not null and v_meter not between 0 and 99999999999)
      or (v_ref is not null and char_length(v_ref) > 80)
      or (v_volume is null and v_pressure is null and v_meter is null and v_temperature is null)
    then
      raise exception 'READING_INVALID %', v_index using errcode = '22023';
    end if;

    -- Narx berilmagan, summa va miqdor bor bo'lsa — narxni hisoblaymiz
    if v_price is null and v_amount is not null and coalesce(v_volume, 0) > 0 then
      v_price := round(v_amount / v_volume, 2);
    end if;

    insert into public.pump_readings (
      pump_id, source, recorded_at, volume, unit_price, amount, pressure, temperature,
      meter_total, device_ref
    )
    values (
      v_pump_id, 'device', v_at, v_volume, v_price, v_amount, v_pressure, v_temperature,
      v_meter, v_ref
    )
    on conflict (pump_id, device_ref) where device_ref is not null do nothing;
    get diagnostics v_rows = row_count;
    v_saved := v_saved + v_rows;
  end loop;

  update private.pump_device_keys set last_seen_at = now() where pump_id = v_pump_id;

  return jsonb_build_object(
    'ok', true,
    'pump', v_pump_name,
    'received', v_index,
    'saved', v_saved,
    'duplicates', v_index - v_saved
  );
end;
$$;

-- Kolonkalar paneli: har bir kolonka bo'yicha qisqa holat (bitta so'rovda)
create or replace function public.pump_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today_start timestamptz := private.tashkent_day_start(private.tashkent_date(now()));
  v_is_admin boolean := coalesce(private.user_role() = 'admin', false);
begin
  if not private.can('kolonka', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(row_data order by sort_order, name)
    from (
      select
        p.sort_order,
        p.name,
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'fuel_category_id', p.fuel_category_id,
          'has_meter', p.has_meter,
          'initial_meter', p.initial_meter,
          'sort_order', p.sort_order,
          'is_active', p.is_active,
          'device_key_hint', case when v_is_admin then k.key_hint end,
          'device_last_seen_at', k.last_seen_at,
          'last', (
            select jsonb_build_object(
              'recorded_at', r.recorded_at,
              'source', r.source,
              'volume', r.volume,
              'amount', r.amount,
              'pressure', r.pressure,
              'temperature', r.temperature,
              'meter_total', r.meter_total
            )
            from public.pump_readings r
            where r.pump_id = p.id
            order by r.recorded_at desc
            limit 1
          ),
          'last_pressure', (
            select jsonb_build_object('value', r.pressure, 'at', r.recorded_at)
            from public.pump_readings r
            where r.pump_id = p.id and r.pressure is not null
            order by r.recorded_at desc
            limit 1
          ),
          'today', (
            select jsonb_build_object(
              'count', count(*),
              'volume', coalesce(sum(r.volume), 0),
              'amount', coalesce(sum(r.amount), 0),
              'pressure_min', min(r.pressure),
              'pressure_max', max(r.pressure)
            )
            from public.pump_readings r
            where r.pump_id = p.id and r.recorded_at >= v_today_start
          ),
          'kassa_today', (
            select jsonb_build_object(
              'quantity', coalesce(sum(t.quantity), 0),
              'amount', coalesce(sum(t.amount), 0)
            )
            from public.fuel_transactions t
            where t.pump_id = p.id and t.sold_at >= v_today_start
          ),
          'editors', coalesce((
            select jsonb_agg(
              jsonb_build_object('id', pr.id, 'full_name', pr.full_name, 'role', pr.role)
              order by pr.full_name
            )
            from public.pump_access a
            join public.profiles pr on pr.id = a.user_id
            where a.pump_id = p.id
          ), '[]'::jsonb),
          'can_edit', private.pump_editor(p.id),
          -- Kalit haqidagi ma'lumot faqat adminga
          'has_key', case when v_is_admin then k.pump_id is not null end
        ) as row_data
      from public.pumps p
      left join private.pump_device_keys k on k.pump_id = p.id
    ) s
  ), '[]'::jsonb);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. API ruxsatlari (yangi jadvallar avtomatik ochilmaydi)
-- ────────────────────────────────────────────────────────────────────────────

grant select, insert, delete on public.pump_access to authenticated;
revoke update, truncate, references, trigger on public.pump_access from authenticated;
grant select, insert, update, delete on public.pump_access to service_role;
revoke all on public.pump_access from anon;

grant select, insert, update, delete on public.pump_readings to authenticated, service_role;
revoke truncate, references, trigger on public.pump_readings from authenticated;
revoke all on public.pump_readings from anon;

revoke all on function private.admin_modules() from public, anon;
revoke all on function private.check_pump_access() from public, anon;
revoke all on function private.pump_editor(uuid) from public, anon;
revoke all on function private.guard_pump_reading() from public, anon;
revoke all on function public.pump_key_issue(uuid) from public, anon;
revoke all on function public.pump_key_revoke(uuid) from public, anon;
revoke all on function public.pump_overview() from public, anon;
revoke all on function public.pump_ingest(text, jsonb) from public;

grant execute on function private.admin_modules() to authenticated, service_role;
grant execute on function private.pump_editor(uuid) to authenticated, service_role;
grant execute on function public.pump_key_issue(uuid) to authenticated, service_role;
grant execute on function public.pump_key_revoke(uuid) to authenticated, service_role;
grant execute on function public.pump_overview() to authenticated, service_role;
-- Qurilma tizimga kirmaydi (anon): uni faqat kalit himoya qiladi
grant execute on function public.pump_ingest(text, jsonb) to anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- B. 20261215120000_ai_nazorat.sql
--   (manba: supabase/migrations/20261215120000_ai_nazorat.sql)
-- ════════════════════════════════════════════════════════════════════════════

create or replace function private.permission_modules()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'dashboard', 'vehicles', 'fuel', 'finance', 'cash',
    'employees', 'shifts', 'reports', 'excel', 'cameras', 'audit',
    'kassa', 'terminal', 'rahbar',
    'branches', 'customers', 'kolonka', 'ai'
  ]::text[]
$$;

-- Ega AI ogohlantirishlarini ko'radi va "ko'rdim" deb belgilaydi; qolganlarga admin beradi
insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, 'ai',
  position('V' in r.flags) > 0,
  position('C' in r.flags) > 0,
  position('E' in r.flags) > 0,
  position('D' in r.flags) > 0
from (values
  ('owner', 'VE'), ('manager', ''), ('cashier', ''), ('operator', ''), ('accountant', '')
) as r (role, flags)
on conflict (role, module) do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Sozlama: "tick" kaliti va sayt manzili
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists private.ai_config (
  id boolean primary key default true check (id),
  -- Bazaning o'zi (pg_cron + pg_net) /api/ai ni shu kalit bilan chaqiradi.
  -- Kalit faqat shu yerda: Vercel'ga qo'yish shart emas — funksiya uni bazaga qaytarib tekshirtiradi.
  tick_secret text not null default (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ),
  site_url text not null default 'https://perol-stationuz.vercel.app'
    check (site_url ~ '^https?://[^/]+$'),
  updated_at timestamptz not null default now()
);
insert into private.ai_config (id) values (true) on conflict (id) do nothing;
revoke all on private.ai_config from public, anon, authenticated;

-- Kalit to'g'rimi yoki tizimga kirgan odamda "ai" bo'limida shu amal bormi
create or replace function private.ai_allowed(p_secret text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      p_secret is not null
      and char_length(p_secret) between 32 and 200
      and exists (select 1 from private.ai_config c where c.tick_secret = p_secret)
    )
    or coalesce(private.can('ai', p_action), false)
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. AI jadvallari
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.ai_alerts (
  id uuid primary key default gen_random_uuid(),
  -- Bir xil muammo uchun bitta yozuv: masalan "pressure_drop:<kolonka id>"
  key text not null unique check (char_length(key) between 3 and 200),
  kind text not null check (kind in (
    'pump_silent', 'pressure_drop', 'pressure_cold', 'kassa_device_gap', 'terminal_gap',
    'zreport_gap', 'day_loss', 'expense_spike', 'camera_silent', 'weather_cold', 'weather_hot',
    'stock_low'
  )),
  severity text not null check (severity in ('info', 'warn', 'critical')),
  entity_id uuid,
  -- Matn emas, raqamlar: sahifa ularni tanlangan tilda (uz/ru) yozadi
  params jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- null — muammo hali bor
  resolved_at timestamptz,
  acknowledged_by uuid references public.profiles (id) on delete set null,
  acknowledged_at timestamptz,
  -- Claude yozgan tushuntirish: {"uz": "...", "ru": "...", "model": "..."}
  explanation jsonb,
  explained_at timestamptz
);
comment on table public.ai_alerts is 'AI nazorat topgan muammolar (avtomatik tekshiruvlar)';
create index if not exists ai_alerts_active_idx on public.ai_alerts (resolved_at, severity, last_seen_at desc);

create table if not exists public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  -- {"uz": {"title", "summary", "points": []}, "ru": {...}}
  content jsonb not null,
  model text check (model is null or char_length(model) <= 80),
  -- null — avtomatik (kechqurun)
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.ai_summaries is 'Claude yozgan kunlik xulosa';

create table if not exists public.weather_readings (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches (id) on delete cascade,
  observed_at timestamptz not null,
  temperature numeric(5, 1) not null check (temperature between -60 and 70),
  humidity numeric(5, 1) check (humidity is null or humidity between 0 and 100),
  wind_speed numeric(6, 1) check (wind_speed is null or wind_speed between 0 and 200),
  source text not null default 'open-meteo' check (char_length(source) <= 40),
  created_at timestamptz not null default now()
);
comment on table public.weather_readings is 'Havo harorati (Open-Meteo, kalitsiz) — bosimni haroratga tuzatish uchun';
create unique index if not exists weather_readings_unique_idx
  on public.weather_readings (coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), observed_at);
create index if not exists weather_readings_time_idx on public.weather_readings (observed_at desc);

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kameralar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.cameras (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  -- Kamera qaysi kolonkaga qaragan: tashrif paytida shu kolonka bergan yoqilg'i ko'rsatiladi
  pump_id uuid references public.pumps (id) on delete set null,
  place text not null default 'entrance' check (place in ('entrance', 'pumps', 'exit', 'other')),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.cameras is 'Kameralar: har biri o''z kaliti bilan mashina raqamini yuboradi';

create table if not exists private.camera_device_keys (
  camera_id uuid primary key references public.cameras (id) on delete cascade,
  key_hash bytea not null unique,
  key_hint text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
revoke all on private.camera_device_keys from public, anon, authenticated;

alter table public.camera_events
  add column if not exists camera_id uuid references public.cameras (id) on delete set null,
  add column if not exists device_ref text check (device_ref is null or char_length(device_ref) <= 80),
  add column if not exists vehicle_type text check (
    vehicle_type is null or vehicle_type in ('car', 'truck', 'bus', 'van', 'moto', 'other')
  );

create unique index if not exists camera_events_device_ref_idx
  on public.camera_events (camera_id, device_ref)
  where camera_id is not null and device_ref is not null;
create index if not exists camera_events_plate_idx
  on public.camera_events (coalesce(corrected_plate, detected_plate), occurred_at desc);
create index if not exists camera_events_time_idx on public.camera_events (occurred_at desc);

-- Kamera har mashinada yozadi — jurnal to'lib ketmasin: qurilma yozuvi jurnalga tushmaydi,
-- odam qo'shgani, tuzatgani va o'chirgani esa tushadi
drop trigger if exists camera_events_audit on public.camera_events;
drop trigger if exists camera_events_audit_insert on public.camera_events;
drop trigger if exists camera_events_audit_change on public.camera_events;
create trigger camera_events_audit_insert after insert on public.camera_events
  for each row when (new.source = 'manual') execute function private.write_audit_log();
create trigger camera_events_audit_change after update or delete on public.camera_events
  for each row execute function private.write_audit_log();

drop trigger if exists cameras_set_updated_at on public.cameras;
create trigger cameras_set_updated_at before update on public.cameras
  for each row execute function private.set_updated_at();
drop trigger if exists cameras_set_creator on public.cameras;
create trigger cameras_set_creator before insert or update on public.cameras
  for each row execute function private.set_creator();
drop trigger if exists cameras_audit on public.cameras;
create trigger cameras_audit after insert or update or delete on public.cameras
  for each row execute function private.write_audit_log();

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Terminal: avtomatik kelgan to'lovlar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.terminal_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  -- To'lov turini yubormasa shu ishlatiladi
  default_kind text not null default 'uzcard'
    check (default_kind in ('uzcard', 'humo', 'click', 'payme', 'other')),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.terminal_sources is 'Terminal to''lovlarini avtomatik yuboradigan manbalar (bank, Click, Payme, terminal dasturi)';

create table if not exists private.terminal_source_keys (
  source_id uuid primary key references public.terminal_sources (id) on delete cascade,
  key_hash bytea not null unique,
  key_hint text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
revoke all on private.terminal_source_keys from public, anon, authenticated;

create table if not exists public.terminal_transactions (
  id uuid primary key default gen_random_uuid(),
  origin text not null check (origin in ('device', 'bank_file')),
  source_id uuid references public.terminal_sources (id) on delete set null,
  kind text not null check (kind in ('uzcard', 'humo', 'click', 'payme', 'other')),
  -- in — mijoz to'ladi; out — pul qaytarildi yoki yechildi
  direction text not null check (direction in ('in', 'out')),
  amount numeric(16, 2) not null check (amount > 0),
  occurred_at timestamptz not null,
  reference text check (reference is null or char_length(reference) <= 80),
  card_mask text check (card_mask is null or card_mask ~ '^[0-9*xX ]{4,24}$'),
  description text check (description is null or char_length(description) <= 300),
  -- Takrorlanmasligi uchun: manba bergan raqam yoki (tur, yo'nalish, summa, vaqt) xeshi
  dedup_key text not null unique check (char_length(dedup_key) <= 200),
  import_file text check (import_file is null or char_length(import_file) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.terminal_transactions is 'Terminal pullari: avtomatik kelgan yoki bank ko''chirmasidan yuklangan kirim va chiqim';
create index if not exists terminal_transactions_time_idx
  on public.terminal_transactions (occurred_at desc, kind);

drop trigger if exists terminal_sources_set_updated_at on public.terminal_sources;
create trigger terminal_sources_set_updated_at before update on public.terminal_sources
  for each row execute function private.set_updated_at();
drop trigger if exists terminal_sources_set_creator on public.terminal_sources;
create trigger terminal_sources_set_creator before insert or update on public.terminal_sources
  for each row execute function private.set_creator();
drop trigger if exists terminal_sources_audit on public.terminal_sources;
create trigger terminal_sources_audit after insert or update or delete on public.terminal_sources
  for each row execute function private.write_audit_log();
-- O'chirish jurnalga tushadi (qo'shish — avtomatik, juda ko'p)
drop trigger if exists terminal_transactions_audit on public.terminal_transactions;
create trigger terminal_transactions_audit after delete on public.terminal_transactions
  for each row execute function private.write_audit_log();

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Qurilma kalitlari (kamera va terminal) — kolonka kaliti bilan bir xil tartib
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.new_device_key(p_prefix text)
returns text
language sql
volatile
set search_path = ''
as $$
  select p_prefix || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

create or replace function public.camera_key_issue(p_camera_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cameras c where c.id = p_camera_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  v_key := private.new_device_key('kz_');
  insert into private.camera_device_keys (camera_id, key_hash, key_hint, created_by, created_at, last_seen_at)
  values (p_camera_id, sha256(convert_to(v_key, 'UTF8')), 'kz_…' || right(v_key, 4), auth.uid(), now(), null)
  on conflict (camera_id) do update
    set key_hash = excluded.key_hash, key_hint = excluded.key_hint, created_by = excluded.created_by,
        created_at = excluded.created_at, last_seen_at = null;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'camera_device_keys', p_camera_id, null,
    jsonb_build_object('key_hint', 'kz_…' || right(v_key, 4)));
  return v_key;
end;
$$;

create or replace function public.camera_key_revoke(p_camera_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  delete from private.camera_device_keys where camera_id = p_camera_id;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'delete', 'camera_device_keys', p_camera_id, null, null);
end;
$$;

create or replace function public.terminal_key_issue(p_source_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.terminal_sources s where s.id = p_source_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  v_key := private.new_device_key('zt_');
  insert into private.terminal_source_keys (source_id, key_hash, key_hint, created_by, created_at, last_seen_at)
  values (p_source_id, sha256(convert_to(v_key, 'UTF8')), 'zt_…' || right(v_key, 4), auth.uid(), now(), null)
  on conflict (source_id) do update
    set key_hash = excluded.key_hash, key_hint = excluded.key_hint, created_by = excluded.created_by,
        created_at = excluded.created_at, last_seen_at = null;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'terminal_source_keys', p_source_id, null,
    jsonb_build_object('key_hint', 'zt_…' || right(v_key, 4)));
  return v_key;
end;
$$;

create or replace function public.terminal_key_revoke(p_source_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  delete from private.terminal_source_keys where source_id = p_source_id;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'delete', 'terminal_source_keys', p_source_id, null, null);
end;
$$;

-- Admin uchun: qaysi kamera/manbaga kalit berilgan va qachon oxirgi marta ma'lumot kelgan
create or replace function public.device_keys_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not (private.can('cameras', 'view') or private.can('terminal', 'view')) then null else
    jsonb_build_object(
      'cameras', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id,
          'key_hint', case when private.has_role('admin') then k.key_hint end,
          'has_key', k.camera_id is not null,
          'last_seen_at', k.last_seen_at
        ))
        from public.cameras c
        left join private.camera_device_keys k on k.camera_id = c.id
        where private.can('cameras', 'view')
      ), '[]'::jsonb),
      'terminal_sources', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.id,
          'key_hint', case when private.has_role('admin') then k.key_hint end,
          'has_key', k.source_id is not null,
          'last_seen_at', k.last_seen_at
        ))
        from public.terminal_sources s
        left join private.terminal_source_keys k on k.source_id = s.id
        where private.can('terminal', 'view')
      ), '[]'::jsonb)
    )
  end
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Kamera ma'lumotini qabul qilish (Vercel /api/kamera chaqiradi)
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.camera_ingest(p_key text, p_events jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_camera_id uuid;
  v_camera_name text;
  v_active boolean;
  v_items jsonb;
  v_item jsonb;
  v_index integer := 0;
  v_saved integer := 0;
  v_rows integer;
  v_at timestamptz;
  v_plate text;
  v_confidence numeric;
  v_type text;
  v_ref text;
  v_meta jsonb;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  select c.id, c.name, c.is_active into v_camera_id, v_camera_name, v_active
  from private.camera_device_keys k
  join public.cameras c on c.id = k.camera_id
  where k.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if v_camera_id is null then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_active then
    raise exception 'CAMERA_INACTIVE' using errcode = '42501';
  end if;

  v_items := case jsonb_typeof(p_events)
    when 'array' then p_events
    when 'object' then jsonb_build_array(p_events)
  end;
  if v_items is null or jsonb_array_length(v_items) = 0 then
    raise exception 'EVENTS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 50 then
    raise exception 'TOO_MANY_EVENTS' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_index := v_index + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'EVENT_INVALID %', v_index using errcode = '22023';
    end if;
    begin
      v_at := coalesce((v_item ->> 'time')::timestamptz, now());
      v_confidence := (v_item ->> 'confidence')::numeric;
    exception when others then
      raise exception 'EVENT_INVALID %', v_index using errcode = '22023';
    end;
    -- Raqam: bo'sh joy va belgilarsiz, katta harflarda (01 A 123 BC → 01A123BC)
    v_plate := upper(regexp_replace(coalesce(v_item ->> 'plate', ''), '[^0-9A-Za-zА-Яа-яЁё]', '', 'g'));
    v_type := nullif(lower(btrim(coalesce(v_item ->> 'vehicle_type', ''))), '');
    v_ref := nullif(btrim(coalesce(v_item ->> 'id', '')), '');
    v_meta := case when jsonb_typeof(v_item -> 'ai') = 'object' then v_item -> 'ai' else '{}'::jsonb end;

    if v_plate !~ '^[0-9A-ZА-ЯЁ]{2,15}$'
      or v_at > now() + interval '10 minutes' or v_at < now() - interval '35 days'
      or (v_confidence is not null and v_confidence not between 0 and 100)
      or (v_type is not null and v_type not in ('car', 'truck', 'bus', 'van', 'moto', 'other'))
      or (v_ref is not null and char_length(v_ref) > 80)
      or char_length(v_meta::text) > 2000
    then
      raise exception 'EVENT_INVALID %', v_index using errcode = '22023';
    end if;

    -- Bir kamera bir mashinani 3 daqiqa ichida qayta ko'rsa — bitta tashrif
    if exists (
      select 1 from public.camera_events e
      where e.camera_id = v_camera_id
        and coalesce(e.corrected_plate, e.detected_plate) = v_plate
        and e.occurred_at between v_at - interval '3 minutes' and v_at + interval '3 minutes'
    ) then
      continue;
    end if;

    insert into public.camera_events (
      camera_name, event_type, source, status, occurred_at, detected_plate, plate_confidence,
      camera_id, device_ref, vehicle_type, metadata
    )
    values (
      v_camera_name, 'vehicle_arrival', 'camera', 'new', v_at, v_plate, v_confidence,
      v_camera_id, v_ref, v_type, v_meta
    )
    on conflict (camera_id, device_ref) where camera_id is not null and device_ref is not null do nothing;
    get diagnostics v_rows = row_count;
    v_saved := v_saved + v_rows;
  end loop;

  update private.camera_device_keys set last_seen_at = now() where camera_id = v_camera_id;

  return jsonb_build_object(
    'ok', true, 'camera', v_camera_name, 'received', v_index,
    'saved', v_saved, 'duplicates', v_index - v_saved
  );
end;
$$;

-- Rasm yuborilganda Claude'ga (pullik) uzatishdan oldin kalitni tekshirish
create or replace function public.camera_key_check(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_active boolean;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  select c.name, c.is_active into v_name, v_active
  from private.camera_device_keys k
  join public.cameras c on c.id = k.camera_id
  where k.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if v_name is null then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_active then
    raise exception 'CAMERA_INACTIVE' using errcode = '42501';
  end if;
  return jsonb_build_object('ok', true, 'camera', v_name);
end;
$$;

-- Mashina tashriflari: vaqt, raqam, nechanchi marta kelgani, shu paytda kolonka bergan
-- yoqilg'i (kameraga biriktirilgan kolonka, keyingi 20 daqiqa) va kassada shu raqamli sotuv
create or replace function public.camera_visits(
  p_from timestamptz,
  p_to timestamptz,
  p_plate text default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with ev as (
    select
      e.id, e.occurred_at, e.camera_id, coalesce(c.name, e.camera_name) as camera_name,
      c.pump_id, coalesce(e.corrected_plate, e.detected_plate) as plate,
      e.plate_confidence, e.vehicle_type, e.status, e.source
    from public.camera_events e
    left join public.cameras c on c.id = e.camera_id
    where private.can('cameras', 'view')
      and e.event_type = 'vehicle_arrival'
      and coalesce(e.corrected_plate, e.detected_plate) is not null
      and e.status <> 'dismissed'
      and e.occurred_at >= p_from and e.occurred_at < p_to
      and (
        p_plate is null
        or coalesce(e.corrected_plate, e.detected_plate)
          = upper(regexp_replace(p_plate, '[^0-9A-Za-zА-Яа-яЁё]', '', 'g'))
      )
    order by e.occurred_at desc
    limit 500
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ev.id,
    'at', ev.occurred_at,
    'camera_id', ev.camera_id,
    'camera', ev.camera_name,
    'plate', ev.plate,
    'confidence', ev.plate_confidence,
    'vehicle_type', ev.vehicle_type,
    'status', ev.status,
    'source', ev.source,
    -- Shu raqam bilan nechanchi tashrif va jami nechta
    'visit_no', (
      select count(*) from public.camera_events x
      where coalesce(x.corrected_plate, x.detected_plate) = ev.plate
        and x.event_type = 'vehicle_arrival' and x.status <> 'dismissed'
        and x.occurred_at <= ev.occurred_at
    ),
    'visits_total', (
      select count(*) from public.camera_events x
      where coalesce(x.corrected_plate, x.detected_plate) = ev.plate
        and x.event_type = 'vehicle_arrival' and x.status <> 'dismissed'
    ),
    'pump_id', ev.pump_id,
    'device_volume', (
      select sum(r.volume) from public.pump_readings r
      where ev.pump_id is not null and r.pump_id = ev.pump_id and r.source = 'device'
        and r.recorded_at >= ev.occurred_at and r.recorded_at < ev.occurred_at + interval '20 minutes'
    ),
    'device_amount', (
      select sum(r.amount) from public.pump_readings r
      where ev.pump_id is not null and r.pump_id = ev.pump_id and r.source = 'device'
        and r.recorded_at >= ev.occurred_at and r.recorded_at < ev.occurred_at + interval '20 minutes'
    ),
    'sale', (
      select jsonb_build_object(
        'quantity', t.quantity, 'amount', t.amount, 'fuel_category_id', t.fuel_category_id,
        'sold_at', t.sold_at
      )
      from public.fuel_transactions t
      join public.vehicles v on v.id = t.vehicle_id
      where v.plate_number = ev.plate
        and t.sold_at between ev.occurred_at - interval '10 minutes' and ev.occurred_at + interval '40 minutes'
      order by abs(extract(epoch from t.sold_at - ev.occurred_at))
      limit 1
    )
  ) order by ev.occurred_at desc), '[]'::jsonb)
  from ev
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Terminal pulini qabul qilish: /api/terminal (kalit bilan) va bank ko'chirmasi
-- ────────────────────────────────────────────────────────────────────────────

-- Bitta yozuvni tekshirib, jadvalga qo'shadi; true — yangi qo'shildi, false — takror
create or replace function private.terminal_add(
  p_item jsonb,
  p_index integer,
  p_origin text,
  p_source_id uuid,
  p_default_kind text,
  p_file text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
  v_amount numeric;
  v_kind text;
  v_direction text;
  v_ref text;
  v_card text;
  v_desc text;
  v_dedup text;
  v_rows integer;
begin
  if jsonb_typeof(p_item) is distinct from 'object' then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end if;
  begin
    v_at := coalesce((p_item ->> 'time')::timestamptz, now());
    v_amount := (p_item ->> 'amount')::numeric;
  exception when others then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end;
  v_kind := lower(btrim(coalesce(p_item ->> 'kind', p_default_kind)));
  v_direction := case lower(btrim(coalesce(p_item ->> 'type', p_item ->> 'direction', 'payment')))
    when 'payment' then 'in' when 'in' then 'in' when 'income' then 'in'
    when 'refund' then 'out' when 'out' then 'out' when 'withdrawal' then 'out' when 'expense' then 'out'
  end;
  -- Manfiy summa — chiqim
  if v_amount is not null and v_amount < 0 then
    v_amount := -v_amount;
    v_direction := 'out';
  end if;
  v_ref := nullif(btrim(coalesce(p_item ->> 'id', p_item ->> 'rrn', p_item ->> 'reference', '')), '');
  v_card := nullif(btrim(coalesce(p_item ->> 'card', '')), '');
  v_desc := nullif(btrim(coalesce(p_item ->> 'description', '')), '');

  if v_amount is null or v_amount <= 0 or v_amount > 10000000000
    or v_direction is null
    or v_kind not in ('uzcard', 'humo', 'click', 'payme', 'other')
    or v_at > now() + interval '10 minutes' or v_at < now() - interval '400 days'
    or (v_ref is not null and char_length(v_ref) > 80)
    or (v_card is not null and v_card !~ '^[0-9*xX ]{4,24}$')
    or (v_desc is not null and char_length(v_desc) > 300)
  then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end if;

  v_dedup := case
    when v_ref is not null then 'ref:' || v_kind || ':' || v_ref
    else 'h:' || md5(v_kind || '|' || v_direction || '|' || v_amount::text || '|'
      || to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS'))
  end;

  insert into public.terminal_transactions (
    origin, source_id, kind, direction, amount, occurred_at, reference, card_mask, description,
    dedup_key, import_file
  )
  values (
    p_origin, p_source_id, v_kind, v_direction, round(v_amount, 2), v_at, v_ref, v_card, v_desc,
    v_dedup, p_file
  )
  on conflict (dedup_key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

create or replace function public.terminal_ingest(p_key text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_source_id uuid;
  v_name text;
  v_kind text;
  v_active boolean;
  v_items jsonb;
  v_item jsonb;
  v_index integer := 0;
  v_saved integer := 0;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    raise exception 'TERMINAL_KEY_INVALID' using errcode = '28000';
  end if;
  select s.id, s.name, s.default_kind, s.is_active into v_source_id, v_name, v_kind, v_active
  from private.terminal_source_keys k
  join public.terminal_sources s on s.id = k.source_id
  where k.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if v_source_id is null then
    raise exception 'TERMINAL_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_active then
    raise exception 'TERMINAL_INACTIVE' using errcode = '42501';
  end if;

  v_items := case jsonb_typeof(p_items)
    when 'array' then p_items
    when 'object' then jsonb_build_array(p_items)
  end;
  if v_items is null or jsonb_array_length(v_items) = 0 then
    raise exception 'TRANSACTIONS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 500 then
    raise exception 'TOO_MANY_TRANSACTIONS' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_index := v_index + 1;
    if private.terminal_add(v_item, v_index, 'device', v_source_id, v_kind, null) then
      v_saved := v_saved + 1;
    end if;
  end loop;

  update private.terminal_source_keys set last_seen_at = now() where source_id = v_source_id;

  return jsonb_build_object(
    'ok', true, 'source', v_name, 'received', v_index,
    'saved', v_saved, 'duplicates', v_index - v_saved
  );
end;
$$;

-- Bank ko'chirmasi (Excel) — sahifa faylni o'qib, qatorlarni shu yerga yuboradi
create or replace function public.terminal_import(p_rows jsonb, p_file text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_index integer := 0;
  v_saved integer := 0;
begin
  if not private.can('terminal', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'TRANSACTIONS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'TOO_MANY_TRANSACTIONS' using errcode = '22023';
  end if;
  if p_file is not null and char_length(p_file) > 200 then
    raise exception 'TRANSACTION_INVALID 0' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_rows) loop
    v_index := v_index + 1;
    if private.terminal_add(v_item, v_index, 'bank_file', null, 'other', p_file) then
      v_saved := v_saved + 1;
    end if;
  end loop;

  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'insert', 'terminal_transactions', null, null,
    jsonb_build_object('file', p_file, 'received', v_index, 'saved', v_saved));

  return jsonb_build_object('ok', true, 'received', v_index, 'saved', v_saved, 'duplicates', v_index - v_saved);
end;
$$;

-- Kun va to'lov turi bo'yicha: kassir kiritgani, avtomatik kelgani, Z-hisobot, bankdan tushgani
create or replace function public.terminal_reconcile(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  span as (
    select least(p_from, p_to) as d_from, greatest(p_from, p_to) as d_to
  ),
  manual as (
    select private.tashkent_date(p.paid_at) as day, p.kind,
      sum(p.amount) filter (where not p.is_refund) as manual_in,
      sum(p.amount) filter (where p.is_refund) as manual_refund,
      count(*) filter (where not p.is_refund) as manual_count
    from public.terminal_payments p, span s
    where p.paid_at >= private.tashkent_day_start(s.d_from)
      and p.paid_at < private.tashkent_day_start(s.d_to + 1)
    group by 1, 2
  ),
  auto as (
    select private.tashkent_date(t.occurred_at) as day, t.kind,
      sum(t.amount) filter (where t.direction = 'in') as auto_in,
      sum(t.amount) filter (where t.direction = 'out') as auto_out,
      count(*) filter (where t.direction = 'in') as auto_count
    from public.terminal_transactions t, span s
    where t.occurred_at >= private.tashkent_day_start(s.d_from)
      and t.occurred_at < private.tashkent_day_start(s.d_to + 1)
    group by 1, 2
  ),
  z as (
    select z.day, z.kind, z.z_total
    from public.terminal_zreports z, span s
    where z.day between s.d_from and s.d_to
  ),
  bank as (
    select b.sales_day as day, b.kind, sum(b.amount) as bank
    from public.terminal_bank_arrivals b, span s
    where b.sales_day between s.d_from and s.d_to
    group by 1, 2
  ),
  keys as (
    select day, kind from manual union select day, kind from auto
    union select day, kind from z union select day, kind from bank
  )
  select case when not private.can('terminal', 'view') then '[]'::jsonb else coalesce(jsonb_agg(
    jsonb_build_object(
      'day', k.day, 'kind', k.kind,
      'manual_in', coalesce(m.manual_in, 0), 'manual_refund', coalesce(m.manual_refund, 0),
      'manual_count', coalesce(m.manual_count, 0),
      'auto_in', coalesce(a.auto_in, 0), 'auto_out', coalesce(a.auto_out, 0),
      'auto_count', coalesce(a.auto_count, 0),
      'z_total', z.z_total, 'bank', b.bank
    ) order by k.day desc, k.kind
  ), '[]'::jsonb) end
  from keys k
  left join manual m on m.day = k.day and m.kind = k.kind
  left join auto a on a.day = k.day and a.kind = k.kind
  left join z on z.day = k.day and z.kind = k.kind
  left join bank b on b.day = k.day and b.kind = k.kind
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 9. AI tekshiruvlari
-- ────────────────────────────────────────────────────────────────────────────

-- Gaz bosimini 15 °C ga keltiradi (bosim haroratga bog'liq: sovuqda tushadi, issiqda oshadi).
-- Manometr ortiqcha bosimni ko'rsatadi, hisob mutlaq bosimda: +1.013 bar.
create or replace function private.pressure_at_15c(p_pressure numeric, p_temperature numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_pressure is null then null
    when p_temperature is null then p_pressure
    else round((p_pressure + 1.013) * 288.15 / (p_temperature + 273.15) - 1.013, 1)
  end
$$;

-- Berilgan paytdagi havo harorati (eng yaqin o'lchov, 90 daqiqa ichida)
create or replace function private.air_temperature_at(p_at timestamptz)
returns numeric
language sql
stable
set search_path = ''
as $$
  select w.temperature
  from public.weather_readings w
  where w.observed_at between p_at - interval '90 minutes' and p_at + interval '90 minutes'
  order by abs(extract(epoch from w.observed_at - p_at))
  limit 1
$$;

-- Bitta topilmani saqlaydi (yangi bo'lsa true)
create or replace function private.ai_upsert(
  p_key text,
  p_kind text,
  p_severity text,
  p_entity uuid,
  p_params jsonb
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_inserted boolean;
begin
  insert into public.ai_alerts as a (key, kind, severity, entity_id, params, first_seen_at, last_seen_at)
  values (p_key, p_kind, p_severity, p_entity, coalesce(p_params, '{}'::jsonb), now(), now())
  on conflict (key) do update set
    kind = excluded.kind,
    params = excluded.params,
    last_seen_at = now(),
    -- Muammo qaytib kelsa yoki og'irlashsa — yangidek: tushuntirish va "ko'rdim" qayta
    explanation = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.explanation end,
    explained_at = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.explained_at end,
    acknowledged_at = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.acknowledged_at end,
    acknowledged_by = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.acknowledged_by end,
    first_seen_at = case when a.resolved_at is not null then now() else a.first_seen_at end,
    severity = excluded.severity,
    resolved_at = null
  returning (xmax = 0) into v_inserted;
  return coalesce(v_inserted, false);
end;
$$;

-- Kunning taxminiy foydasi: yoqilg'i tushumi − tannarx (yetkazib berishlarning o'rtacha narxi)
-- + boshqa kirim − xarajat. Tannarxi noma'lum yoqilg'i bo'lsa — null (hisoblab bo'lmaydi).
create or replace function private.day_profit(p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day jsonb := private.finance_days(p_day, p_day) -> 0;
  v_fuel jsonb;
  v_cost numeric := 0;
  v_unit numeric;
  v_known boolean := true;
  v_revenue numeric;
  v_income numeric;
  v_expense numeric;
begin
  if v_day is null then
    return null;
  end if;
  v_revenue := coalesce((v_day ->> 'fuel_total')::numeric, 0);
  v_income := coalesce((v_day ->> 'income_total')::numeric, 0);
  v_expense := coalesce((v_day ->> 'expense_total')::numeric, 0);

  for v_fuel in select value from jsonb_array_elements(coalesce(v_day -> 'fuels', '[]'::jsonb)) loop
    select sum(coalesce(d.total_cost, d.unit_cost * d.quantity)) / nullif(sum(d.quantity), 0)
      into v_unit
    from public.fuel_deliveries d
    where d.fuel_category_id = (v_fuel ->> 'fuel_category_id')::uuid
      and (d.total_cost is not null or d.unit_cost is not null)
      and d.delivered_at < private.tashkent_day_start(p_day + 1);
    if v_unit is null then
      v_known := false;
    else
      v_cost := v_cost + coalesce((v_fuel ->> 'quantity')::numeric, 0) * v_unit;
    end if;
  end loop;

  return jsonb_build_object(
    'day', p_day,
    'revenue', v_revenue,
    'cost', case when v_known then round(v_cost, 0) end,
    'income', v_income,
    'expense', v_expense,
    'profit', case when v_known then round(v_revenue - v_cost + v_income - v_expense, 0) end
  );
end;
$$;

create or replace function private.ai_run_checks()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_keys text[] := '{}';
  v_new integer := 0;
  v_key text;
  r record;
  v_today date := private.tashkent_date(now());
  v_yesterday date := private.tashkent_date(now()) - 1;
  v_profit jsonb;
  v_avg numeric;
  v_today_exp numeric;
  v_temp numeric;
  v_resolved integer;
begin
  -- 1) Kolonka qurilmasi 30 daqiqadan beri jim
  for r in
    select p.id, p.name, k.last_seen_at
    from private.pump_device_keys k
    join public.pumps p on p.id = k.pump_id and p.is_active
    where k.last_seen_at is not null and k.last_seen_at < now() - interval '30 minutes'
  loop
    v_key := 'pump_silent:' || r.id;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'pump_silent',
      case when r.last_seen_at < now() - interval '3 hours' then 'critical' else 'warn' end,
      r.id, jsonb_build_object('pump', r.name, 'since', r.last_seen_at,
        'minutes', floor(extract(epoch from now() - r.last_seen_at) / 60)))
    then v_new := v_new + 1; end if;
  end loop;

  -- 2) Bosim: oxirgi qiymat so'nggi 24 soatdagi odatiy (mediana) qiymatdan qancha past.
  --    Ikkalasi ham 15 °C ga keltiriladi: faqat sovuq sababli tushgan bo'lsa — "pressure_cold" (ma'lumot),
  --    haroratni hisobga olganda ham tushgan bo'lsa — "pressure_drop" (sizib chiqish, kompressor...).
  for r in
    with recent as (
      select rd.pump_id, rd.recorded_at, rd.pressure,
        coalesce(private.air_temperature_at(rd.recorded_at), rd.temperature) as temp
      from public.pump_readings rd
      join public.pumps p on p.id = rd.pump_id and p.is_active
      where rd.pressure is not null and rd.recorded_at > now() - interval '24 hours'
    ),
    comp as (
      select recent.*, private.pressure_at_15c(pressure, temp) as p15 from recent
    ),
    latest as (
      select distinct on (pump_id) pump_id, recorded_at, pressure, temp, p15
      from comp order by pump_id, recorded_at desc
    ),
    base as (
      select c.pump_id,
        percentile_cont(0.5) within group (order by c.pressure) as base_raw,
        percentile_cont(0.5) within group (order by c.p15) as base_p15,
        percentile_cont(0.5) within group (order by c.temp) as base_temp,
        count(*) as n
      from comp c
      join latest l on l.pump_id = c.pump_id
      where c.recorded_at < l.recorded_at - interval '30 minutes'
      group by c.pump_id
    )
    select l.pump_id, p.name, l.pressure, l.temp, l.p15, l.recorded_at,
      b.base_raw, b.base_p15, b.base_temp,
      round(((b.base_raw - l.pressure) / nullif(b.base_raw, 0) * 100)::numeric, 1) as raw_drop,
      round(((b.base_p15 - l.p15) / nullif(b.base_p15, 0) * 100)::numeric, 1) as comp_drop
    from latest l
    join base b on b.pump_id = l.pump_id and b.n >= 3
    join public.pumps p on p.id = l.pump_id
  loop
    if r.comp_drop >= 10 then
      v_key := 'pressure_drop:' || r.pump_id;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'pressure_drop',
        case when r.comp_drop >= 20 then 'critical' else 'warn' end, r.pump_id,
        jsonb_build_object('pump', r.name, 'pressure', r.pressure, 'baseline', round(r.base_raw::numeric, 1),
          'drop_pct', r.comp_drop, 'raw_drop_pct', r.raw_drop, 'temperature', r.temp,
          'baseline_temperature', round(r.base_temp::numeric, 1), 'at', r.recorded_at))
      then v_new := v_new + 1; end if;
    elsif r.raw_drop >= 10 and r.temp is not null then
      v_key := 'pressure_cold:' || r.pump_id;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'pressure_cold', 'info', r.pump_id,
        jsonb_build_object('pump', r.name, 'pressure', r.pressure, 'baseline', round(r.base_raw::numeric, 1),
          'raw_drop_pct', r.raw_drop, 'drop_pct', r.comp_drop, 'temperature', r.temp,
          'baseline_temperature', round(r.base_temp::numeric, 1), 'at', r.recorded_at))
      then v_new := v_new + 1; end if;
    end if;
  end loop;

  -- 3) Kecha: qurilma bergan hajm va kassir kiritgan miqdor farqi (5% dan va 5 birlikdan ko'p)
  for r in
    with dev as (
      select rd.pump_id, sum(rd.volume) as device, count(*) as n
      from public.pump_readings rd
      where rd.source = 'device' and rd.volume is not null
        and rd.recorded_at >= private.tashkent_day_start(v_yesterday)
        and rd.recorded_at < private.tashkent_day_start(v_today)
      group by 1
    ),
    kas as (
      select t.pump_id, sum(t.quantity) as kassa
      from public.fuel_transactions t
      where t.pump_id is not null
        and t.sold_at >= private.tashkent_day_start(v_yesterday)
        and t.sold_at < private.tashkent_day_start(v_today)
      group by 1
    )
    select p.id, p.name, d.device, k.kassa, d.device - k.kassa as diff
    from dev d
    join kas k on k.pump_id = d.pump_id
    join public.pumps p on p.id = d.pump_id
    where d.n >= 3
      and abs(d.device - k.kassa) > greatest(5, 0.05 * greatest(d.device, k.kassa))
  loop
    v_key := 'kassa_device_gap:' || r.id || ':' || v_yesterday;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'kassa_device_gap',
      case when abs(r.diff) > 0.15 * greatest(r.device, r.kassa) then 'critical' else 'warn' end, r.id,
      jsonb_build_object('pump', r.name, 'day', v_yesterday, 'device', round(r.device, 2),
        'kassa', round(r.kassa, 2), 'diff', round(r.diff, 2)))
    then v_new := v_new + 1; end if;
  end loop;

  -- 4) Kecha va bugun: terminal — kassir kiritgani va avtomatik kelgani, kecha uchun Z-hisobot
  for r in
    select (x ->> 'day')::date as day, x ->> 'kind' as kind,
      (x ->> 'manual_in')::numeric as manual_in, (x ->> 'auto_in')::numeric as auto_in,
      (x ->> 'auto_count')::integer as auto_count, (x ->> 'z_total')::numeric as z_total
    from jsonb_array_elements(private.terminal_reconcile_all(v_yesterday, v_today)) as x
  loop
    if r.auto_count > 0 and r.manual_in > 0 and abs(r.auto_in - r.manual_in) > 1000
      and (r.day < v_today or now() - private.tashkent_day_start(v_today) > interval '20 hours')
    then
      v_key := 'terminal_gap:' || r.kind || ':' || r.day;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'terminal_gap', 'warn', null,
        jsonb_build_object('kind', r.kind, 'day', r.day, 'manual', r.manual_in, 'auto', r.auto_in,
          'diff', r.auto_in - r.manual_in))
      then v_new := v_new + 1; end if;
    end if;
    if r.day = v_yesterday and r.z_total is not null and abs(r.z_total - r.manual_in) > 1000 then
      v_key := 'zreport_gap:' || r.kind || ':' || r.day;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'zreport_gap', 'warn', null,
        jsonb_build_object('kind', r.kind, 'day', r.day, 'manual', r.manual_in, 'z', r.z_total,
          'diff', r.z_total - r.manual_in))
      then v_new := v_new + 1; end if;
    end if;
  end loop;

  -- 5) Kecha zarar bilan yopildi
  v_profit := private.day_profit(v_yesterday);
  if v_profit is not null and (v_profit ->> 'profit') is not null
    and ((v_profit ->> 'revenue')::numeric > 0 or (v_profit ->> 'expense')::numeric > 0)
    and (v_profit ->> 'profit')::numeric < 0
  then
    v_key := 'day_loss:' || v_yesterday;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'day_loss', 'warn', null, v_profit) then v_new := v_new + 1; end if;
  end if;

  -- 6) Bugungi xarajat oxirgi 14 kun o'rtachasidan 2 baravar ko'p (va 200 ming so'mdan oshiq)
  select avg((d ->> 'expense_total')::numeric) into v_avg
  from jsonb_array_elements(private.finance_days(v_today - 14, v_yesterday)) as d;
  select (private.finance_days(v_today, v_today) -> 0 ->> 'expense_total')::numeric into v_today_exp;
  if coalesce(v_today_exp, 0) > 200000 and v_today_exp > 2 * coalesce(v_avg, 0) then
    v_key := 'expense_spike:' || v_today;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'expense_spike', 'info', null,
      jsonb_build_object('day', v_today, 'expense', v_today_exp, 'average', round(coalesce(v_avg, 0), 0)))
    then v_new := v_new + 1; end if;
  end if;

  -- 7) Kamera 3 soatdan beri jim
  for r in
    select c.id, c.name, k.last_seen_at
    from private.camera_device_keys k
    join public.cameras c on c.id = k.camera_id and c.is_active
    where k.last_seen_at is not null and k.last_seen_at < now() - interval '3 hours'
  loop
    v_key := 'camera_silent:' || r.id;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'camera_silent', 'warn', r.id,
      jsonb_build_object('camera', r.name, 'since', r.last_seen_at,
        'minutes', floor(extract(epoch from now() - r.last_seen_at) / 60)))
    then v_new := v_new + 1; end if;
  end loop;

  -- 8) Havo juda sovuq yoki issiq (oxirgi 3 soatdagi o'lchov)
  select w.temperature into v_temp
  from public.weather_readings w
  where w.observed_at > now() - interval '3 hours'
  order by w.observed_at desc
  limit 1;
  if v_temp is not null and v_temp <= -5 then
    v_keys := v_keys || 'weather_cold'::text;
    if private.ai_upsert('weather_cold', 'weather_cold', 'info', null,
      jsonb_build_object('temperature', v_temp)) then v_new := v_new + 1; end if;
  elsif v_temp is not null and v_temp >= 38 then
    v_keys := v_keys || 'weather_hot'::text;
    if private.ai_upsert('weather_hot', 'weather_hot', 'info', null,
      jsonb_build_object('temperature', v_temp)) then v_new := v_new + 1; end if;
  end if;

  -- Yoqilg'i qoldig'i: oxirgi 7 kunlik o'rtacha sotuv bilan necha kunga yetadi.
  -- Faqat qabul yoki o'lchov kiritilgan yoqilg'ilar (aks holda qoldiq noma'lum)
  for r in
    select fc.id, fc.name_uz, fc.name_ru, fc.unit,
      private.fuel_book_stock(fc.id, now()) as stock,
      (
        select coalesce(sum(ft.quantity), 0) / 7.0
        from public.fuel_transactions ft
        where ft.fuel_category_id = fc.id and ft.sold_at >= now() - interval '7 days'
      ) as per_day
    from public.fuel_categories fc
    where fc.is_active
      and (
        exists (select 1 from public.fuel_deliveries d where d.fuel_category_id = fc.id)
        or exists (select 1 from public.fuel_stock_counts c where c.fuel_category_id = fc.id)
      )
  loop
    if r.per_day > 0 and greatest(r.stock, 0) / r.per_day < 2 then
      v_key := 'stock_low:' || r.id;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'stock_low',
        case when greatest(r.stock, 0) / r.per_day < 1 then 'critical' else 'warn' end, r.id,
        jsonb_build_object('fuel', r.name_uz, 'fuel_ru', r.name_ru, 'unit', r.unit,
          'stock', round(greatest(r.stock, 0), 1), 'per_day', round(r.per_day, 1),
          'days', round(greatest(r.stock, 0) / r.per_day, 1)))
      then v_new := v_new + 1; end if;
    end if;
  end loop;

  -- Endi topilmagan muammolar hal bo'lgan
  update public.ai_alerts
  set resolved_at = now()
  where resolved_at is null and not (key = any (v_keys));
  get diagnostics v_resolved = row_count;

  return jsonb_build_object(
    'active', cardinality(v_keys), 'new', v_new, 'resolved', v_resolved, 'checked_at', now()
  );
end;
$$;

-- Tekshiruv ichida ruxsatsiz (to'liq) solishtirish — terminal_reconcile bilan bir xil, lekin RLS'siz
create or replace function private.terminal_reconcile_all(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  manual as (
    select private.tashkent_date(p.paid_at) as day, p.kind,
      sum(p.amount) filter (where not p.is_refund) as manual_in
    from public.terminal_payments p
    where p.paid_at >= private.tashkent_day_start(p_from)
      and p.paid_at < private.tashkent_day_start(p_to + 1)
    group by 1, 2
  ),
  auto as (
    select private.tashkent_date(t.occurred_at) as day, t.kind,
      sum(t.amount) filter (where t.direction = 'in') as auto_in,
      count(*) filter (where t.direction = 'in') as auto_count
    from public.terminal_transactions t
    where t.occurred_at >= private.tashkent_day_start(p_from)
      and t.occurred_at < private.tashkent_day_start(p_to + 1)
    group by 1, 2
  ),
  keys as (select day, kind from manual union select day, kind from auto)
  select coalesce(jsonb_agg(jsonb_build_object(
    'day', k.day, 'kind', k.kind,
    'manual_in', coalesce(m.manual_in, 0), 'auto_in', coalesce(a.auto_in, 0),
    'auto_count', coalesce(a.auto_count, 0),
    'z_total', (select z.z_total from public.terminal_zreports z where z.day = k.day and z.kind = k.kind)
  )), '[]'::jsonb)
  from keys k
  left join manual m on m.day = k.day and m.kind = k.kind
  left join auto a on a.day = k.day and a.kind = k.kind
$$;

-- Sahifadagi "Hozir tekshirish" tugmasi
create or replace function public.ai_run_now()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('ai', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return private.ai_run_checks();
end;
$$;

-- "Ko'rdim" belgisi
create or replace function public.ai_alert_ack(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('ai', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.ai_alerts set acknowledged_at = now(), acknowledged_by = auth.uid()
  where id = p_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 10. /api/ai uchun: ob-havo joyi, ob-havoni saqlash, Claude uchun ma'lumot, natijani saqlash.
--     Har biri "tick" kaliti bilan (bazaning o'zi chaqirganda) yoki ruxsati bor odam bilan.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.ai_targets(p_secret text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Ob-havo — koordinatasi bor faol filiallar uchun, asosiysi birinchi
  return coalesce((
    select jsonb_agg(jsonb_build_object('branch_id', b.id, 'latitude', b.latitude, 'longitude', b.longitude)
      order by b.is_main desc, b.sort_order)
    from public.branches b
    where b.latitude is not null and b.longitude is not null and b.is_active
  ), '[]'::jsonb);
end;
$$;

create or replace function public.ai_weather_save(p_secret text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_saved integer := 0;
  v_rows integer;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'WEATHER_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      insert into public.weather_readings (branch_id, observed_at, temperature, humidity, wind_speed)
      values (
        nullif(v_item ->> 'branch_id', '')::uuid,
        (v_item ->> 'time')::timestamptz,
        (v_item ->> 'temperature')::numeric,
        (v_item ->> 'humidity')::numeric,
        (v_item ->> 'wind_speed')::numeric
      )
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_saved := v_saved + v_rows;
    exception when others then
      raise exception 'WEATHER_INVALID' using errcode = '22023';
    end;
  end loop;
  -- Yangi harorat bilan tekshiruvlar qayta
  return jsonb_build_object('saved', v_saved, 'checks', private.ai_run_checks());
end;
$$;

-- Claude uchun kunning qisqa manzarasi (shaxsiy ma'lumotsiz: raqamlar, ism va mashina raqamlarisiz)
create or replace function public.ai_snapshot(p_secret text, p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_start timestamptz;
  v_end timestamptz;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_start := private.tashkent_day_start(v_day);
  v_end := private.tashkent_day_start(v_day + 1);

  return jsonb_build_object(
    'day', v_day,
    'generated_at', now(),
    'finance', private.finance_days(v_day, v_day) -> 0,
    'finance_last_7_days', private.finance_days(v_day - 7, v_day - 1),
    'profit', private.day_profit(v_day),
    'profit_previous_day', private.day_profit(v_day - 1),
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name_uz, 'kind', f.kind, 'unit', f.unit,
        'price', f.price_per_unit))
      from public.fuel_categories f
    ), '[]'::jsonb),
    'pumps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', p.name,
        'fuel_category_id', p.fuel_category_id,
        'active', p.is_active,
        'device_connected', k.pump_id is not null,
        'device_last_seen_at', k.last_seen_at,
        'device_volume', (select sum(r.volume) from public.pump_readings r
          where r.pump_id = p.id and r.source = 'device' and r.recorded_at >= v_start and r.recorded_at < v_end),
        'kassa_quantity', (select sum(t.quantity) from public.fuel_transactions t
          where t.pump_id = p.id and t.sold_at >= v_start and t.sold_at < v_end),
        'pressure', (
          select jsonb_build_object(
            'first', (array_agg(r.pressure order by r.recorded_at))[1],
            'last', (array_agg(r.pressure order by r.recorded_at desc))[1],
            'min', min(r.pressure), 'max', max(r.pressure), 'count', count(*),
            'first_at_15c', (array_agg(private.pressure_at_15c(r.pressure,
              coalesce(private.air_temperature_at(r.recorded_at), r.temperature)) order by r.recorded_at))[1],
            'last_at_15c', (array_agg(private.pressure_at_15c(r.pressure,
              coalesce(private.air_temperature_at(r.recorded_at), r.temperature)) order by r.recorded_at desc))[1]
          )
          from public.pump_readings r
          where r.pump_id = p.id and r.pressure is not null and r.recorded_at >= v_start and r.recorded_at < v_end
        )
      ) order by p.sort_order, p.name)
      from public.pumps p
      left join private.pump_device_keys k on k.pump_id = p.id
    ), '[]'::jsonb),
    'weather', (
      select jsonb_build_object('min', min(w.temperature), 'max', max(w.temperature),
        'last', (array_agg(w.temperature order by w.observed_at desc))[1], 'count', count(*))
      from public.weather_readings w
      where w.observed_at >= v_start and w.observed_at < v_end
    ),
    'terminal', private.terminal_reconcile_all(v_day, v_day),
    'cameras', jsonb_build_object(
      'cars_seen', (select count(*) from public.camera_events e
        where e.event_type = 'vehicle_arrival' and e.status <> 'dismissed'
          and e.occurred_at >= v_start and e.occurred_at < v_end),
      'unique_plates', (select count(distinct coalesce(e.corrected_plate, e.detected_plate))
        from public.camera_events e
        where e.event_type = 'vehicle_arrival' and e.status <> 'dismissed'
          and e.occurred_at >= v_start and e.occurred_at < v_end),
      'returning_plates', (select count(*) from (
        select coalesce(e.corrected_plate, e.detected_plate) as plate
        from public.camera_events e
        where e.event_type = 'vehicle_arrival' and e.status <> 'dismissed'
          and e.occurred_at >= v_start and e.occurred_at < v_end
        group by 1
        having exists (
          select 1 from public.camera_events x
          where coalesce(x.corrected_plate, x.detected_plate) = coalesce(e.corrected_plate, e.detected_plate)
            and x.occurred_at < v_start
        )
      ) q)
    ),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity,
        'params', a.params, 'since', a.first_seen_at) order by a.severity desc, a.last_seen_at desc)
      from public.ai_alerts a
      where a.resolved_at is null
    ), '[]'::jsonb)
  );
end;
$$;

-- Hali tushuntirilmagan faol muammolar (bir martada 10 tagacha)
create or replace function public.ai_pending(p_secret text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity,
      'params', a.params, 'since', a.first_seen_at))
    from (
      select * from public.ai_alerts a
      where a.resolved_at is null and a.explanation is null
      order by case a.severity when 'critical' then 0 when 'warn' then 1 else 2 end, a.first_seen_at
      limit 10
    ) a
  ), '[]'::jsonb);
end;
$$;

create or replace function public.ai_explain_save(p_secret text, p_items jsonb, p_model text default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_saved integer := 0;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 20 then
    raise exception 'AI_RESULT_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if char_length(coalesce(v_item ->> 'uz', '')) not between 1 and 2000
      or char_length(coalesce(v_item ->> 'ru', '')) not between 1 and 2000
    then
      raise exception 'AI_RESULT_INVALID' using errcode = '22023';
    end if;
    update public.ai_alerts
    set explanation = jsonb_build_object('uz', v_item ->> 'uz', 'ru', v_item ->> 'ru', 'model', p_model),
        explained_at = now()
    where id = (v_item ->> 'id')::uuid and resolved_at is null;
    if found then v_saved := v_saved + 1; end if;
  end loop;
  return v_saved;
end;
$$;

create or replace function public.ai_summary_save(p_secret text, p_day date, p_content jsonb, p_model text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_content) is distinct from 'object' or char_length(p_content::text) > 20000
    or jsonb_typeof(p_content -> 'uz') is distinct from 'object'
    or jsonb_typeof(p_content -> 'ru') is distinct from 'object'
    or p_day is null or p_day > private.tashkent_date(now())
  then
    raise exception 'AI_RESULT_INVALID' using errcode = '22023';
  end if;
  insert into public.ai_summaries (day, content, model, created_by, created_at)
  values (p_day, p_content, p_model, auth.uid(), now())
  on conflict (day) do update
    set content = excluded.content, model = excluded.model, created_by = excluded.created_by,
        created_at = excluded.created_at;
end;
$$;

-- Xulosa yozish vaqti keldimi: avtomatik — kechqurun, kuniga bir marta;
-- qo'lda (p_force) — oxirgi xulosadan 10 daqiqa o'tgan bo'lsa (Claude pullik, tugma qayta-qayta bosilmasin)
create or replace function public.ai_summary_due(p_secret text default null, p_force boolean default false)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_force then
    return not exists (select 1 from public.ai_summaries s where s.created_at > now() - interval '10 minutes');
  end if;
  -- Toshkent vaqti bilan 21:00 dan keyin va bugun hali yozilmagan bo'lsa
  return now() >= private.tashkent_day_start(private.tashkent_date(now())) + interval '21 hours'
    and not exists (
      select 1 from public.ai_summaries s where s.day = private.tashkent_date(now())
    );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 11. Ruxsatlar (RLS)
-- ────────────────────────────────────────────────────────────────────────────

alter table public.ai_alerts enable row level security;
alter table public.ai_summaries enable row level security;
alter table public.weather_readings enable row level security;
alter table public.cameras enable row level security;
alter table public.terminal_sources enable row level security;
alter table public.terminal_transactions enable row level security;

drop policy if exists "ai_alerts_select" on public.ai_alerts;
create policy "ai_alerts_select" on public.ai_alerts for select to authenticated
  using (private.can('ai', 'view'));

drop policy if exists "ai_summaries_select" on public.ai_summaries;
create policy "ai_summaries_select" on public.ai_summaries for select to authenticated
  using (private.can('ai', 'view'));

drop policy if exists "weather_readings_select" on public.weather_readings;
create policy "weather_readings_select" on public.weather_readings for select to authenticated
  using (private.can('ai', 'view') or private.can('kolonka', 'view'));

drop policy if exists "cameras_select" on public.cameras;
create policy "cameras_select" on public.cameras for select to authenticated
  using (private.can('cameras', 'view'));
drop policy if exists "cameras_insert" on public.cameras;
create policy "cameras_insert" on public.cameras for insert to authenticated
  with check (private.can('cameras', 'create'));
drop policy if exists "cameras_update" on public.cameras;
create policy "cameras_update" on public.cameras for update to authenticated
  using (private.can('cameras', 'edit')) with check (private.can('cameras', 'edit'));
drop policy if exists "cameras_delete" on public.cameras;
create policy "cameras_delete" on public.cameras for delete to authenticated
  using (private.can('cameras', 'delete'));

drop policy if exists "terminal_sources_select" on public.terminal_sources;
create policy "terminal_sources_select" on public.terminal_sources for select to authenticated
  using (private.can('terminal', 'view'));
drop policy if exists "terminal_sources_insert" on public.terminal_sources;
create policy "terminal_sources_insert" on public.terminal_sources for insert to authenticated
  with check (private.has_role('admin'));
drop policy if exists "terminal_sources_update" on public.terminal_sources;
create policy "terminal_sources_update" on public.terminal_sources for update to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
drop policy if exists "terminal_sources_delete" on public.terminal_sources;
create policy "terminal_sources_delete" on public.terminal_sources for delete to authenticated
  using (private.has_role('admin'));

drop policy if exists "terminal_transactions_select" on public.terminal_transactions;
create policy "terminal_transactions_select" on public.terminal_transactions for select to authenticated
  using (private.can('terminal', 'view'));
drop policy if exists "terminal_transactions_delete" on public.terminal_transactions;
create policy "terminal_transactions_delete" on public.terminal_transactions for delete to authenticated
  using (private.can('terminal', 'delete'));

-- ────────────────────────────────────────────────────────────────────────────
-- 12. Avtomatik ishga tushirish: pg_cron (tekshiruvlar) va pg_net (/api/ai — ob-havo va Claude)
-- ────────────────────────────────────────────────────────────────────────────

-- Bazaning o'zi saytdagi /api/ai ni chaqiradi (pg_net bo'lsa). Kalit sarlavhada.
create or replace function private.ai_call_site()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cfg record;
begin
  select site_url, tick_secret into v_cfg from private.ai_config where id;
  perform net.http_post(
    url := v_cfg.site_url || '/api/ai?task=tick',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-AI-Secret', v_cfg.tick_secret),
    timeout_milliseconds := 60000
  );
end;
$$;

do $cron$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron yoʻq: AI tekshiruvlari faqat sahifadagi "Hozir tekshirish" tugmasi bilan ishlaydi';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('zapravka-ai-checks', '*/10 * * * *', 'select private.ai_run_checks()');
  exception when others then
    raise notice 'AI tekshiruv vazifasini qoʻshib boʻlmadi (%)', sqlerrm;
  end;

  if not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_net yoʻq: ob-havo va Claude xulosasi faqat sahifadagi tugma bilan';
    return;
  end if;
  begin
    create extension if not exists pg_net with schema extensions;
    perform cron.schedule('zapravka-ai-site', '*/15 * * * *', 'select private.ai_call_site()');
  exception when others then
    raise notice 'pg_net vazifasini qoʻshib boʻlmadi (%). Database → Extensions dan pg_net ni yoqing', sqlerrm;
  end;
end;
$cron$;

-- ────────────────────────────────────────────────────────────────────────────
-- 13. Huquqlar (grant) — jonli bazada avtomatik berilmaydi
-- ────────────────────────────────────────────────────────────────────────────

-- Avval hammasini olib tashlaymiz (standart huquqlar TRUNCATE ham berishi mumkin), keyin keragini beramiz
revoke all on public.ai_alerts, public.ai_summaries, public.weather_readings,
  public.cameras, public.terminal_sources, public.terminal_transactions from public, anon, authenticated;
grant select on public.ai_alerts, public.ai_summaries, public.weather_readings to authenticated;
grant select, insert, update, delete on public.cameras to authenticated;
grant select, insert, update, delete on public.terminal_sources to authenticated;
grant select, delete on public.terminal_transactions to authenticated;
grant all on public.ai_alerts, public.ai_summaries, public.weather_readings,
  public.cameras, public.terminal_sources, public.terminal_transactions to service_role;

revoke all on function private.ai_allowed(text, text) from public, anon;
revoke all on function private.new_device_key(text) from public, anon, authenticated;
revoke all on function private.terminal_add(jsonb, integer, text, uuid, text, text) from public, anon, authenticated;
revoke all on function private.pressure_at_15c(numeric, numeric) from public, anon;
revoke all on function private.air_temperature_at(timestamptz) from public, anon;
revoke all on function private.ai_upsert(text, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.day_profit(date) from public, anon, authenticated;
revoke all on function private.ai_run_checks() from public, anon, authenticated;
revoke all on function private.terminal_reconcile_all(date, date) from public, anon, authenticated;
revoke all on function private.ai_call_site() from public, anon, authenticated;
grant execute on function private.ai_allowed(text, text) to authenticated, service_role;
grant execute on function private.pressure_at_15c(numeric, numeric) to authenticated, service_role;
grant execute on function private.air_temperature_at(timestamptz) to authenticated, service_role;

revoke all on function public.camera_key_issue(uuid) from public, anon;
revoke all on function public.camera_key_revoke(uuid) from public, anon;
revoke all on function public.terminal_key_issue(uuid) from public, anon;
revoke all on function public.terminal_key_revoke(uuid) from public, anon;
revoke all on function public.device_keys_overview() from public, anon;
revoke all on function public.camera_visits(timestamptz, timestamptz, text) from public, anon;
revoke all on function public.terminal_import(jsonb, text) from public, anon;
revoke all on function public.terminal_reconcile(date, date) from public, anon;
revoke all on function public.ai_run_now() from public, anon;
revoke all on function public.ai_alert_ack(uuid) from public, anon;
grant execute on function public.camera_key_issue(uuid) to authenticated, service_role;
grant execute on function public.camera_key_revoke(uuid) to authenticated, service_role;
grant execute on function public.terminal_key_issue(uuid) to authenticated, service_role;
grant execute on function public.terminal_key_revoke(uuid) to authenticated, service_role;
grant execute on function public.device_keys_overview() to authenticated, service_role;
grant execute on function public.camera_visits(timestamptz, timestamptz, text) to authenticated, service_role;
grant execute on function public.terminal_import(jsonb, text) to authenticated, service_role;
grant execute on function public.terminal_reconcile(date, date) to authenticated, service_role;
grant execute on function public.ai_run_now() to authenticated, service_role;
grant execute on function public.ai_alert_ack(uuid) to authenticated, service_role;

-- Qurilmalar va bazaning o'zi (kalit bilan) — tizimga kirmasdan chaqiradi
revoke all on function public.camera_ingest(text, jsonb) from public;
revoke all on function public.camera_key_check(text) from public;
revoke all on function public.terminal_ingest(text, jsonb) from public;
revoke all on function public.ai_targets(text) from public;
revoke all on function public.ai_weather_save(text, jsonb) from public;
revoke all on function public.ai_snapshot(text, date) from public;
revoke all on function public.ai_pending(text) from public;
revoke all on function public.ai_explain_save(text, jsonb, text) from public;
revoke all on function public.ai_summary_save(text, date, jsonb, text) from public;
revoke all on function public.ai_summary_due(text, boolean) from public;
grant execute on function public.camera_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.camera_key_check(text) to anon, authenticated, service_role;
grant execute on function public.terminal_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_targets(text) to anon, authenticated, service_role;
grant execute on function public.ai_weather_save(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_snapshot(text, date) to anon, authenticated, service_role;
grant execute on function public.ai_pending(text) to anon, authenticated, service_role;
grant execute on function public.ai_explain_save(text, jsonb, text) to anon, authenticated, service_role;
grant execute on function public.ai_summary_save(text, date, jsonb, text) to anon, authenticated, service_role;
grant execute on function public.ai_summary_due(text, boolean) to anon, authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- C. H bosqich: bir nechta shoxobcha, har birining ma'lumoti alohida
--   (manba: supabase/migrations/20261216120000_shoxobchalar.sql)
-- ════════════════════════════════════════════════════════════════════════════

create schema if not exists data;
comment on schema data is 'Shoxobchalarga bo''lingan ish jadvallari (API faqat public''dagi ko''rinishlar orqali ko''radi)';
revoke all on schema data from public, anon;
grant usage on schema data to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Asosiy shoxobcha
-- ────────────────────────────────────────────────────────────────────────────

insert into public.branches (name_uz, name_ru, address_uz, phone, is_main)
select left(btrim(s.station_name), 80), left(btrim(s.station_name), 80), s.address, s.phone, true
from public.station_settings s
where s.id = 1 and not exists (select 1 from public.branches);

insert into public.branches (name_uz, name_ru, is_main)
select 'Asosiy shoxobcha', 'Основной филиал', true
where not exists (select 1 from public.branches);

update public.branches set is_main = true
where id = (select b.id from public.branches b order by b.sort_order, b.created_at limit 1)
  and not exists (select 1 from public.branches b where b.is_main);

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Xodim ↔ shoxobcha va tanlangan shoxobcha
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.branch_staff (
  branch_id uuid not null references public.branches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (branch_id, user_id)
);
comment on table public.branch_staff is 'Qaysi xodim qaysi shoxobchada ishlaydi (admin va ega — hammasida)';
create index if not exists branch_staff_user_idx on public.branch_staff (user_id);

create or replace trigger branch_staff_audit after insert or update or delete on public.branch_staff
  for each row execute function private.write_audit_log();

-- Kirishda tanlangan shoxobcha (profilga yozilmaydi — har kirishda faollik jurnali to'lmasin)
create table if not exists private.branch_choice (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  branch_id uuid not null references public.branches (id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- Asosiy shoxobcha (bo'lmasa — birinchisi)
create or replace function private.main_branch()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id from public.branches b order by b.is_main desc, b.sort_order, b.created_at limit 1
$$;

-- Bu odam shu shoxobchaga kira oladimi
create or replace function private.branch_allowed(p_user uuid, p_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and p_branch is not null
    and exists (select 1 from public.branches b where b.id = p_branch)
    and exists (
      select 1 from public.profiles p
      where p.id = p_user
        and p.is_active
        and (
          p.role in ('admin', 'owner')
          or exists (
            select 1 from public.branch_staff s where s.user_id = p_user and s.branch_id = p_branch
          )
        )
    )
$$;

-- Hozirgi so'rov qaysi shoxobcha uchun:
--   1) bazaning o'z funksiyalari qo'ygan "app.branch_id" (qurilma, server vazifasi) —
--      tizimga kirgan odam uchun faqat o'zi kira oladigan shoxobcha bo'lsa;
--   2) qurilma yoki server (tizimga kirmagan) — asosiy shoxobcha;
--   3) odam kirishda tanlagani; bo'lmasa — kira oladigan birinchisi; umuman bo'lmasa — null.
create or replace function private.current_branch()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_setting text := nullif(current_setting('app.branch_id', true), '');
  v_uid uuid := auth.uid();
  v_branch uuid;
begin
  if v_setting is not null then
    v_branch := v_setting::uuid;
    if v_uid is null or private.branch_allowed(v_uid, v_branch) then
      return v_branch;
    end if;
  end if;
  if v_uid is null then
    return private.main_branch();
  end if;
  select c.branch_id into v_branch from private.branch_choice c where c.user_id = v_uid;
  if v_branch is not null and private.branch_allowed(v_uid, v_branch) then
    return v_branch;
  end if;
  select b.id into v_branch
  from public.branches b
  where private.branch_allowed(v_uid, b.id)
  order by b.is_main desc, b.sort_order, b.created_at
  limit 1;
  return v_branch;
end;
$$;

-- Bazaning o'z funksiyalari ichida shoxobchani almashtirish (tranzaksiya oxirigacha)
create or replace function private.use_branch(p_branch uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_branch is null then
    perform set_config('app.branch_id', '', true);
    return private.current_branch();
  end if;
  if not exists (select 1 from public.branches b where b.id = p_branch) then
    raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  if auth.uid() is not null and not private.branch_allowed(auth.uid(), p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  perform set_config('app.branch_id', p_branch::text, true);
  return p_branch;
end;
$$;

-- Hozir bor xodimlar — asosiy shoxobchada
insert into public.branch_staff (branch_id, user_id)
select private.main_branch(), p.id
from public.profiles p
where p.role not in ('admin', 'owner')
on conflict do nothing;

-- Shoxobcha bitta bo'lsa, yangi xodim avtomatik o'shanga biriktiriladi
create or replace function private.profile_default_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role not in ('admin', 'owner') and (select count(*) from public.branches) = 1 then
    insert into public.branch_staff (branch_id, user_id)
    select b.id, new.id from public.branches b
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create or replace trigger profiles_default_branch after insert on public.profiles
  for each row execute function private.profile_default_branch();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Ish jadvallari → data sxemasi + branch_id + public'da ko'rinish
-- ────────────────────────────────────────────────────────────────────────────

-- Shoxobcha o'chirilganda: sozlamalar (yoqilg'i turlari, kolonka, kamera ...) birga o'chadi;
-- sotuv, kassa, hisobot kabi yozuvlar bo'lsa — shoxobchani o'chirib bo'lmaydi.
create table if not exists private.branch_tables (
  name text primary key,
  on_branch_delete text not null check (on_branch_delete in ('cascade', 'restrict'))
);
insert into private.branch_tables (name, on_branch_delete) values
  ('employees', 'cascade'),
  ('shifts', 'restrict'),
  ('fuel_categories', 'cascade'),
  ('vehicles', 'restrict'),
  ('fuel_transactions', 'restrict'),
  ('fuel_deliveries', 'restrict'),
  ('income', 'restrict'),
  ('expenses', 'restrict'),
  ('cash_records', 'restrict'),
  ('camera_events', 'restrict'),
  ('reports', 'restrict'),
  ('fuel_stock_counts', 'restrict'),
  ('daily_closings', 'restrict'),
  ('pumps', 'cascade'),
  ('pump_readings', 'restrict'),
  ('pump_access', 'cascade'),
  ('terminal_payments', 'restrict'),
  ('terminal_zreports', 'restrict'),
  ('terminal_bank_arrivals', 'restrict'),
  ('cameras', 'cascade'),
  ('terminal_sources', 'cascade'),
  ('terminal_transactions', 'restrict'),
  ('ai_alerts', 'cascade'),
  ('ai_summaries', 'cascade'),
  ('weather_readings', 'cascade')
on conflict (name) do nothing;

do $move$
declare
  t record;
  v_main uuid := private.main_branch();
begin
  for t in select name, on_branch_delete from private.branch_tables order by name loop
    -- Jadval hali public'da bo'lsa — data'ga ko'chiramiz (indeks, trigger, RLS birga ko'chadi)
    if exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = t.name and c.relkind = 'r'
    ) then
      execute format('alter table public.%I set schema data', t.name);
    end if;

    -- weather_readings'da branch_id avvaldan bor (bo'sh bo'lishi mumkin edi)
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'data' and table_name = t.name and column_name = 'branch_id'
    ) then
      execute format(
        'alter table data.%I add column branch_id uuid references public.branches (id) on delete %s',
        t.name, t.on_branch_delete
      );
    end if;
    execute format('update data.%I set branch_id = $1 where branch_id is null', t.name) using v_main;
    execute format('alter table data.%I alter column branch_id set not null', t.name);
    execute format('alter table data.%I alter column branch_id set default private.current_branch()', t.name);
    execute format('create index if not exists %I on data.%I (branch_id)', t.name || '_branch_idx', t.name);
    execute format('revoke truncate, references, trigger on data.%I from anon, authenticated', t.name);
    execute format('revoke all on data.%I from anon', t.name);
  end loop;
end
$move$;

-- Bir xil nom/kun/kalit endi faqat bitta shoxobcha ichida takrorlanmaydi (nomlari o'sha-o'sha)
do $uniq$
declare
  u record;
begin
  for u in
    select * from (values
      ('ai_alerts', 'ai_alerts_key_key', 'branch_id, key'),
      ('ai_summaries', 'ai_summaries_day_key', 'branch_id, day'),
      ('cameras', 'cameras_name_key', 'branch_id, name'),
      ('daily_closings', 'daily_closings_day_key', 'branch_id, day'),
      ('employees', 'employees_profile_id_key', 'branch_id, profile_id'),
      ('fuel_categories', 'fuel_categories_name_uz_key', 'branch_id, name_uz'),
      ('pumps', 'pumps_name_key', 'branch_id, name'),
      ('terminal_sources', 'terminal_sources_name_key', 'branch_id, name'),
      ('terminal_transactions', 'terminal_transactions_dedup_key_key', 'branch_id, dedup_key'),
      ('terminal_zreports', 'terminal_zreports_day_kind_key', 'branch_id, day, kind')
    ) as list (tbl, con, cols)
  loop
    if exists (
      select 1 from pg_constraint c
      where c.conname = u.con and c.conrelid = format('data.%I', u.tbl)::regclass
        and pg_get_constraintdef(c.oid) like 'UNIQUE (branch_id,%'
    ) then
      continue;
    end if;
    if exists (
      select 1 from pg_constraint c
      where c.conname = u.con and c.conrelid = format('data.%I', u.tbl)::regclass
    ) then
      execute format('alter table data.%I drop constraint %I', u.tbl, u.con);
    else
      execute format('drop index if exists data.%I', u.con);
    end if;
    execute format('alter table data.%I add constraint %I unique (%s)', u.tbl, u.con, u.cols);
  end loop;
end
$uniq$;

-- AI'ga berilgan savollar va javoblar (har kim o'zinikini ko'radi; admin va ega — hammasini)
create table if not exists data.ai_questions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  question text not null check (char_length(btrim(question)) between 2 and 1000),
  answer text not null check (char_length(answer) between 1 and 8000),
  lang text not null default 'uz' check (lang in ('uz', 'ru')),
  model text check (model is null or char_length(model) <= 80),
  created_at timestamptz not null default now()
);
comment on table data.ai_questions is 'AI''ga berilgan savollar va javoblar';
create index if not exists ai_questions_branch_idx on data.ai_questions (branch_id, user_id, created_at desc);
create index if not exists ai_questions_user_day_idx on data.ai_questions (user_id, created_at);
alter table data.ai_questions enable row level security;
drop policy if exists "ai_questions_select" on data.ai_questions;
create policy "ai_questions_select" on data.ai_questions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('admin', 'owner')));
drop policy if exists "ai_questions_delete" on data.ai_questions;
create policy "ai_questions_delete" on data.ai_questions for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on data.ai_questions from public, anon, authenticated;
grant select, delete on data.ai_questions to authenticated;
grant all on data.ai_questions to service_role;
insert into private.branch_tables (name, on_branch_delete) values ('ai_questions', 'cascade')
on conflict (name) do nothing;

-- public'dagi ko'rinishlar: faqat hozirgi shoxobcha; yangi qatorga shoxobcha o'zi yoziladi;
-- boshqa shoxobchaga qator qo'shish yoki ko'chirish mumkin emas (check option)
do $views$
declare
  t record;
  g record;
begin
  for t in select name from private.branch_tables order by name loop
    execute format(
      'create or replace view public.%1$I with (security_invoker = true) as '
      'select * from data.%1$I where branch_id = (select private.current_branch()) '
      'with local check option',
      t.name
    );
    execute format(
      'alter view public.%I alter column branch_id set default private.current_branch()', t.name
    );
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t.name);
    -- Ko'rinishga jadvaldagi ruxsatlarning o'zi beriladi
    for g in
      select a.privilege_type, r.rolname
      from pg_class c
      cross join lateral aclexplode(c.relacl) a
      join pg_roles r on r.oid = a.grantee
      where c.oid = format('data.%I', t.name)::regclass
        and r.rolname in ('authenticated', 'service_role')
        and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
    loop
      execute format('grant %s on public.%I to %I', g.privilege_type, t.name, g.rolname);
    end loop;
  end loop;
end
$views$;

-- Qoldiq ko'rinishi endi shoxobchadagi yoqilg'i turlari bo'yicha
create or replace view public.fuel_stock
with (security_invoker = true)
as
select
  c.id as fuel_category_id,
  private.fuel_book_stock(c.id, 'infinity'::timestamptz) as stock,
  (
    select max(s.counted_at) from public.fuel_stock_counts s where s.fuel_category_id = c.id
  ) as last_counted_at
from public.fuel_categories c;
-- Eski standart ruxsatlardan qolgan keraksizlari
revoke all on public.fuel_stock from anon;
revoke truncate, references, trigger on public.fuel_stock from authenticated, service_role;

-- Yangi shoxobchaga asosiy shoxobchadagi yoqilg'i turlari (nomi, narxi, rangi) nusxalanadi
create or replace function private.branch_seed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid;
begin
  select b.id into v_from
  from public.branches b
  where b.id <> new.id
  order by b.is_main desc, b.sort_order, b.created_at
  limit 1;
  if v_from is not null then
    insert into data.fuel_categories (
      branch_id, kind, name_uz, name_ru, unit, price_per_unit, color_slot, sort_order, is_active
    )
    select new.id, f.kind, f.name_uz, f.name_ru, f.unit, f.price_per_unit, f.color_slot, f.sort_order, f.is_active
    from data.fuel_categories f
    where f.branch_id = v_from
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create or replace trigger branches_seed after insert on public.branches
  for each row execute function private.branch_seed();

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Avvalgi funksiyalarni shoxobchaga moslash
-- ────────────────────────────────────────────────────────────────────────────

-- Funksiya matnidagi bir bo'lakni almashtiradi (faqat shu migratsiya uchun yordamchi)
create or replace function private.patch_function(p_signature text, p_old text, p_new text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_def text := pg_get_functiondef(p_signature::regprocedure);
begin
  if position(p_old in v_def) = 0 then
    if position(p_new in v_def) > 0 then
      return;
    end if;
    raise exception 'PATCH_NOT_FOUND: % in %', p_old, p_signature;
  end if;
  execute replace(v_def, p_old, p_new);
end;
$$;

select private.patch_function(
  'private.close_day(date, uuid)', 'on conflict (day)', 'on conflict (branch_id, day)'
);
-- Topilma to'g'ridan-to'g'ri jadvalga (ko'rinish orqali "yangi yozuvmi" belgisi — xmax — ko'rinmaydi)
select private.patch_function(
  'private.ai_upsert(text, text, text, uuid, jsonb)',
  'insert into public.ai_alerts as a (key, kind,',
  'insert into data.ai_alerts as a (branch_id, key, kind,'
);
select private.patch_function(
  'private.ai_upsert(text, text, text, uuid, jsonb)',
  'values (p_key, p_kind,',
  'values (private.current_branch(), p_key, p_kind,'
);
select private.patch_function(
  'private.ai_upsert(text, text, text, uuid, jsonb)', 'on conflict (key)', 'on conflict (branch_id, key)'
);
select private.patch_function(
  'private.terminal_add(jsonb, integer, text, uuid, text, text)',
  'on conflict (dedup_key)', 'on conflict (branch_id, dedup_key)'
);
-- Mijoz hamma shoxobchadagi tashriflarini ko'radi
select private.patch_function('public.customer_dashboard()', 'public.vehicles ', 'data.vehicles ');
select private.patch_function(
  'public.customer_dashboard()', 'public.fuel_transactions ', 'data.fuel_transactions '
);
select private.patch_function(
  'public.customer_dashboard()', 'public.fuel_categories ', 'data.fuel_categories '
);
select private.patch_function('public.admin_customers()', 'public.vehicles ', 'data.vehicles ');
-- Havo harorati — shu shoxobchaniki
select private.patch_function(
  'private.air_temperature_at(timestamptz)',
  'where w.observed_at between',
  'where w.branch_id = (select private.current_branch()) and w.observed_at between'
);

drop function private.patch_function(text, text, text);

-- Kunni yopish: har bir shoxobcha alohida
create or replace function private.close_day_all(p_day date)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_prev text := current_setting('app.branch_id', true);
  v_count integer := 0;
  b record;
begin
  for b in select br.id from public.branches br order by br.is_main desc, br.sort_order, br.created_at loop
    perform set_config('app.branch_id', b.id::text, true);
    perform private.close_day(p_day, null);
    v_count := v_count + 1;
  end loop;
  perform set_config('app.branch_id', coalesce(v_prev, ''), true);
  return v_count;
end;
$$;

-- Qurilma funksiyalari: kalit qaysi shoxobchaniki bo'lsa, o'sha shoxobchada ishlaydi.
-- Eski funksiya private.<nom>_one bo'lib qoladi, yangisi avval shoxobchani tanlaydi.
do $rename$
begin
  if to_regprocedure('private.pump_ingest_one(text, jsonb)') is null then
    alter function public.pump_ingest(text, jsonb) rename to pump_ingest_one;
    alter function public.pump_ingest_one(text, jsonb) set schema private;
  end if;
  if to_regprocedure('private.camera_ingest_one(text, jsonb)') is null then
    alter function public.camera_ingest(text, jsonb) rename to camera_ingest_one;
    alter function public.camera_ingest_one(text, jsonb) set schema private;
  end if;
  if to_regprocedure('private.camera_key_check_one(text)') is null then
    alter function public.camera_key_check(text) rename to camera_key_check_one;
    alter function public.camera_key_check_one(text) set schema private;
  end if;
  if to_regprocedure('private.terminal_ingest_one(text, jsonb)') is null then
    alter function public.terminal_ingest(text, jsonb) rename to terminal_ingest_one;
    alter function public.terminal_ingest_one(text, jsonb) set schema private;
  end if;
  if to_regprocedure('private.ai_snapshot_one(text, date)') is null then
    alter function public.ai_snapshot(text, date) rename to ai_snapshot_one;
    alter function public.ai_snapshot_one(text, date) set schema private;
  end if;
  if to_regprocedure('private.ai_run_checks_one()') is null then
    alter function private.ai_run_checks() rename to ai_run_checks_one;
  end if;
end
$rename$;

revoke all on function private.pump_ingest_one(text, jsonb) from public, anon, authenticated;
revoke all on function private.camera_ingest_one(text, jsonb) from public, anon, authenticated;
revoke all on function private.camera_key_check_one(text) from public, anon, authenticated;
revoke all on function private.terminal_ingest_one(text, jsonb) from public, anon, authenticated;
revoke all on function private.ai_snapshot_one(text, date) from public, anon, authenticated;
revoke all on function private.ai_run_checks_one() from public, anon, authenticated;

create or replace function private.key_hash(p_key text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select case when p_key is not null and char_length(p_key) between 20 and 200
    then sha256(convert_to(p_key, 'UTF8')) end
$$;

-- Qurilma kalitining shoxobchasi (topilmasa — hech narsa qilinmaydi, eski funksiya "kalit xato" deydi)
create or replace function private.use_device_branch(p_branch uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_branch is not null then
    perform set_config('app.branch_id', p_branch::text, true);
  end if;
end;
$$;

create or replace function public.pump_ingest(p_key text, p_readings jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select p.branch_id from private.pump_device_keys k
    join data.pumps p on p.id = k.pump_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.pump_ingest_one(p_key, p_readings);
end;
$$;

create or replace function public.camera_ingest(p_key text, p_events jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select c.branch_id from private.camera_device_keys k
    join data.cameras c on c.id = k.camera_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.camera_ingest_one(p_key, p_events);
end;
$$;

create or replace function public.camera_key_check(p_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select c.branch_id from private.camera_device_keys k
    join data.cameras c on c.id = k.camera_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.camera_key_check_one(p_key);
end;
$$;

create or replace function public.terminal_ingest(p_key text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select s.branch_id from private.terminal_source_keys k
    join data.terminal_sources s on s.id = k.source_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.terminal_ingest_one(p_key, p_items);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. AI: har bir shoxobcha alohida
-- ────────────────────────────────────────────────────────────────────────────

-- Server vazifasi: hamma shoxobchalarni tekshiradi (tizimga kirgan odam — faqat o'zinikilarni)
create or replace function private.ai_run_checks()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_prev text := current_setting('app.branch_id', true);
  v_uid uuid := auth.uid();
  v_one jsonb;
  v_branches integer := 0;
  v_active integer := 0;
  v_new integer := 0;
  v_resolved integer := 0;
  b record;
begin
  for b in select br.id from public.branches br order by br.is_main desc, br.sort_order, br.created_at loop
    if v_uid is not null and not private.branch_allowed(v_uid, b.id) then
      continue;
    end if;
    perform set_config('app.branch_id', b.id::text, true);
    v_one := private.ai_run_checks_one();
    v_branches := v_branches + 1;
    v_active := v_active + coalesce((v_one ->> 'active')::integer, 0);
    v_new := v_new + coalesce((v_one ->> 'new')::integer, 0);
    v_resolved := v_resolved + coalesce((v_one ->> 'resolved')::integer, 0);
  end loop;
  perform set_config('app.branch_id', coalesce(v_prev, ''), true);
  return jsonb_build_object(
    'branches', v_branches, 'active', v_active, 'new', v_new, 'resolved', v_resolved, 'checked_at', now()
  );
end;
$$;

-- Sahifadagi "Hozir tekshirish" — faqat tanlangan shoxobcha
create or replace function public.ai_run_now()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('ai', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if private.current_branch() is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  return private.ai_run_checks_one();
end;
$$;

-- Kim chaqiryapti: baza (maxfiy kalit) — hamma shoxobcha; odam — faqat tanlangani
create or replace function private.ai_is_tick(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_secret is not null
    and char_length(p_secret) between 32 and 200
    and exists (select 1 from private.ai_config c where c.tick_secret = p_secret)
$$;

create or replace function public.ai_weather_save(p_secret text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_saved integer := 0;
  v_rows integer;
  v_branch uuid;
  v_tick boolean := private.ai_is_tick(p_secret);
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'WEATHER_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_branch := coalesce(nullif(v_item ->> 'branch_id', '')::uuid, private.main_branch());
      -- Odam faqat o'zi kira oladigan shoxobchaning havosini yozadi
      if not v_tick and not private.branch_allowed(auth.uid(), v_branch) then
        continue;
      end if;
      insert into data.weather_readings (branch_id, observed_at, temperature, humidity, wind_speed)
      values (
        v_branch,
        (v_item ->> 'time')::timestamptz,
        (v_item ->> 'temperature')::numeric,
        (v_item ->> 'humidity')::numeric,
        (v_item ->> 'wind_speed')::numeric
      )
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_saved := v_saved + v_rows;
    exception when others then
      raise exception 'WEATHER_INVALID' using errcode = '22023';
    end;
  end loop;
  return jsonb_build_object('saved', v_saved, 'checks', private.ai_run_checks());
end;
$$;

-- Hali tushuntirilmagan faol muammolar (bir martada 10 tagacha)
create or replace function public.ai_pending(p_secret text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tick boolean := private.ai_is_tick(p_secret);
  v_branch uuid := private.current_branch();
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity,
      'params', a.params, 'since', a.first_seen_at, 'branch', a.branch_name))
    from (
      select a.*, b.name_uz as branch_name
      from data.ai_alerts a
      join public.branches b on b.id = a.branch_id
      where a.resolved_at is null and a.explanation is null
        and (v_tick or a.branch_id = v_branch)
      order by case a.severity when 'critical' then 0 when 'warn' then 1 else 2 end, a.first_seen_at
      limit 10
    ) a
  ), '[]'::jsonb);
end;
$$;

create or replace function public.ai_explain_save(p_secret text, p_items jsonb, p_model text default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_saved integer := 0;
  v_tick boolean := private.ai_is_tick(p_secret);
  v_branch uuid := private.current_branch();
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 20 then
    raise exception 'AI_RESULT_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if char_length(coalesce(v_item ->> 'uz', '')) not between 1 and 2000
      or char_length(coalesce(v_item ->> 'ru', '')) not between 1 and 2000
    then
      raise exception 'AI_RESULT_INVALID' using errcode = '22023';
    end if;
    update data.ai_alerts
    set explanation = jsonb_build_object('uz', v_item ->> 'uz', 'ru', v_item ->> 'ru', 'model', p_model),
        explained_at = now()
    where id = (v_item ->> 'id')::uuid and resolved_at is null
      and (v_tick or branch_id = v_branch);
    if found then v_saved := v_saved + 1; end if;
  end loop;
  return v_saved;
end;
$$;

-- Kunning qisqa manzarasi — berilgan shoxobcha uchun (bo'lmasa — hozirgisi)
create or replace function public.ai_snapshot(p_secret text, p_day date default null, p_branch uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_branch uuid;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_branch := private.use_branch(p_branch);
  return private.ai_snapshot_one(p_secret, p_day) || jsonb_build_object(
    'branch', (select b.name_uz from public.branches b where b.id = v_branch),
    'branch_id', v_branch
  );
end;
$$;

-- Xulosa yozish kerak bo'lgan shoxobchalar:
--   baza (kalit) — kechqurun 21:00 dan keyin, bugun hali yozilmaganlar;
--   tugma (p_force) — tanlangan shoxobcha, oxirgi xulosadan 10 daqiqa o'tgan bo'lsa.
drop function if exists public.ai_summary_due(text, boolean);
create or replace function public.ai_summary_due(p_secret text default null, p_force boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_branch uuid;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_force then
    v_branch := private.current_branch();
    if v_branch is null or exists (
      select 1 from data.ai_summaries s
      where s.branch_id = v_branch and s.created_at > now() - interval '10 minutes'
    ) then
      return '[]'::jsonb;
    end if;
    return jsonb_build_array(v_branch);
  end if;
  if now() < private.tashkent_day_start(v_today) + interval '21 hours' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(b.id order by b.is_main desc, b.sort_order, b.created_at)
    from public.branches b
    where (private.ai_is_tick(p_secret) or b.id = private.current_branch())
      and not exists (select 1 from data.ai_summaries s where s.branch_id = b.id and s.day = v_today)
  ), '[]'::jsonb);
end;
$$;

drop function if exists public.ai_summary_save(text, date, jsonb, text);
create or replace function public.ai_summary_save(
  p_secret text,
  p_day date,
  p_content jsonb,
  p_model text default null,
  p_branch uuid default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_branch uuid;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_content) is distinct from 'object' or char_length(p_content::text) > 20000
    or jsonb_typeof(p_content -> 'uz') is distinct from 'object'
    or jsonb_typeof(p_content -> 'ru') is distinct from 'object'
    or p_day is null or p_day > private.tashkent_date(now())
  then
    raise exception 'AI_RESULT_INVALID' using errcode = '22023';
  end if;
  v_branch := private.use_branch(p_branch);
  if v_branch is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into data.ai_summaries (branch_id, day, content, model, created_by, created_at)
  values (v_branch, p_day, p_content, p_model, auth.uid(), now())
  on conflict (branch_id, day) do update
    set content = excluded.content, model = excluded.model, created_by = excluded.created_by,
        created_at = excluded.created_at;
end;
$$;

-- AI'ga savol: kerakli raqamlar (shaxsiy ma'lumotsiz) va oxirgi savol-javoblar.
-- Kuniga bir odamdan 30 tagacha savol (Claude pullik).
create or replace function public.ai_ask_context(p_question text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := private.tashkent_date(now());
  v_branch uuid := private.current_branch();
begin
  if v_uid is null or not private.can('ai', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 2 and 1000 then
    raise exception 'AI_QUESTION_INVALID' using errcode = '22023';
  end if;
  if (
    select count(*) from data.ai_questions q
    where q.user_id = v_uid and q.created_at >= private.tashkent_day_start(v_today)
  ) >= 30 then
    raise exception 'AI_ASK_LIMIT' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'branch', (select b.name_uz from public.branches b where b.id = v_branch),
    'today', private.ai_snapshot_one(null, v_today),
    'last_30_days', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d ->> 'day',
        'vehicles', d -> 'vehicles',
        'fuel_total', d -> 'fuel_total',
        'income_total', d -> 'income_total',
        'expense_total', d -> 'expense_total',
        'fuels', d -> 'fuels'
      )), '[]'::jsonb)
      from jsonb_array_elements(private.finance_days(v_today - 29, v_today)) d
    ),
    'stock', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'fuel', f.name_uz, 'unit', f.unit, 'stock', round(s.stock, 1), 'price', f.price_per_unit
      )), '[]'::jsonb)
      from public.fuel_stock s join public.fuel_categories f on f.id = s.fuel_category_id
      where f.is_active
    ),
    'open_alerts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'kind', a.kind, 'severity', a.severity, 'params', a.params, 'since', a.first_seen_at
      )), '[]'::jsonb)
      from public.ai_alerts a where a.resolved_at is null
    ),
    'history', (
      select coalesce(jsonb_agg(jsonb_build_object('q', h.question, 'a', h.answer) order by h.created_at), '[]'::jsonb)
      from (
        select q.question, q.answer, q.created_at from public.ai_questions q
        where q.user_id = v_uid order by q.created_at desc limit 4
      ) h
    )
  );
end;
$$;

create or replace function public.ai_ask_save(
  p_question text,
  p_answer text,
  p_lang text default 'uz',
  p_model text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.can('ai', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if private.current_branch() is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into public.ai_questions (question, answer, lang, model, user_id)
  values (btrim(p_question), btrim(p_answer), coalesce(p_lang, 'uz'), p_model, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Kirish va shoxobcha tanlash
-- ────────────────────────────────────────────────────────────────────────────

-- Kirish sahifasidagi ro'yxat (faqat nomlari)
create or replace function public.login_branches()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('id', b.id, 'name_uz', b.name_uz, 'name_ru', b.name_ru, 'is_main', b.is_main)
    order by b.is_main desc, b.sort_order, b.name_uz
  ), '[]'::jsonb)
  from public.branches b
$$;

-- Men kira oladigan shoxobchalar (hozirgisi belgilangan)
create or replace function public.my_branches()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_current uuid;
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;
  v_current := private.current_branch();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id, 'name_uz', b.name_uz, 'name_ru', b.name_ru, 'is_main', b.is_main,
      'current', b.id = v_current
    ) order by b.is_main desc, b.sort_order, b.name_uz)
    from public.branches b
    where private.branch_allowed(v_uid, b.id)
  ), '[]'::jsonb);
end;
$$;

-- Shoxobchani tanlash (kirishda va yuqoridagi tugmadan). Mijoz yoki nofaol xodim uchun — hech narsa.
create or replace function public.select_branch(p_branch uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.is_active) then
    return null;
  end if;
  if p_branch is null or not private.branch_allowed(v_uid, p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into private.branch_choice (user_id, branch_id, updated_at)
  values (v_uid, p_branch, now())
  on conflict (user_id) do update set branch_id = excluded.branch_id, updated_at = excluded.updated_at;
  return p_branch;
end;
$$;

-- Admin (yoki ega): xodim qaysi shoxobchalarda ishlaydi
create or replace function public.admin_set_user_branches(p_user uuid, p_branches uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list uuid[] := coalesce(p_branches, '{}');
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from unnest(v_list) x where not exists (select 1 from public.branches b where b.id = x)
  ) then
    raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  delete from public.branch_staff where user_id = p_user and not (branch_id = any (v_list));
  insert into public.branch_staff (branch_id, user_id, created_by)
  select distinct x, p_user, auth.uid() from unnest(v_list) x
  on conflict do nothing;
end;
$$;

-- Shoxobchalarni solishtirish (admin va ega): tanlangan davr bo'yicha asosiy raqamlar
create or replace function public.branches_overview(p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_prev text := current_setting('app.branch_id', true);
  v_rows jsonb := '[]'::jsonb;
  v_days jsonb;
  v_profit numeric;
  v_known boolean;
  v_day_profit jsonb;
  d date;
  b record;
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'RANGE_INVALID' using errcode = '22023';
  end if;
  for b in
    select br.* from public.branches br order by br.is_main desc, br.sort_order, br.name_uz
  loop
    perform set_config('app.branch_id', b.id::text, true);
    v_days := private.finance_days(p_from, p_to);
    v_profit := 0;
    v_known := true;
    for d in select generate_series(p_from, p_to, interval '1 day')::date loop
      v_day_profit := private.day_profit(d);
      if v_day_profit is null or v_day_profit ->> 'profit' is null then
        v_known := false;
      else
        v_profit := v_profit + (v_day_profit ->> 'profit')::numeric;
      end if;
    end loop;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object(
      'id', b.id,
      'name_uz', b.name_uz,
      'name_ru', b.name_ru,
      'is_main', b.is_main,
      'vehicles', (select coalesce(sum((x ->> 'vehicles')::numeric), 0) from jsonb_array_elements(v_days) x),
      'fuel_total', (select coalesce(sum((x ->> 'fuel_total')::numeric), 0) from jsonb_array_elements(v_days) x),
      'income_total', (select coalesce(sum((x ->> 'income_total')::numeric), 0) from jsonb_array_elements(v_days) x),
      'expense_total', (select coalesce(sum((x ->> 'expense_total')::numeric), 0) from jsonb_array_elements(v_days) x),
      'profit', case when v_known then v_profit end,
      'staff', (select count(*) from public.branch_staff s where s.branch_id = b.id),
      'open_alerts', (select count(*) from data.ai_alerts a where a.branch_id = b.id and a.resolved_at is null),
      'critical_alerts', (
        select count(*) from data.ai_alerts a
        where a.branch_id = b.id and a.resolved_at is null and a.severity = 'critical'
      ),
      'last_sale_at', (select max(t.sold_at) from data.fuel_transactions t where t.branch_id = b.id),
      'days', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'day', x ->> 'day',
          'total', coalesce((x ->> 'fuel_total')::numeric, 0) + coalesce((x ->> 'income_total')::numeric, 0)
        ) order by x ->> 'day'), '[]'::jsonb)
        from jsonb_array_elements(v_days) x
      )
    ));
  end loop;
  perform set_config('app.branch_id', coalesce(v_prev, ''), true);
  return v_rows;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

alter table public.branch_staff enable row level security;
drop policy if exists "branch_staff_select" on public.branch_staff;
create policy "branch_staff_select" on public.branch_staff for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('admin', 'owner')));

revoke all on public.branch_staff from public, anon, authenticated;
grant select on public.branch_staff to authenticated;
grant all on public.branch_staff to service_role;
revoke all on private.branch_choice, private.branch_tables from public, anon, authenticated;

revoke all on function private.main_branch() from public, anon;
revoke all on function private.branch_allowed(uuid, uuid) from public, anon;
revoke all on function private.current_branch() from public, anon;
revoke all on function private.use_branch(uuid) from public, anon, authenticated;
revoke all on function private.use_device_branch(uuid) from public, anon, authenticated;
revoke all on function private.key_hash(text) from public, anon, authenticated;
revoke all on function private.profile_default_branch() from public, anon, authenticated;
revoke all on function private.branch_seed() from public, anon, authenticated;
revoke all on function private.close_day_all(date) from public, anon, authenticated;
revoke all on function private.ai_run_checks() from public, anon, authenticated;
revoke all on function private.ai_is_tick(text) from public, anon, authenticated;
-- Ko'rinishlar (view) har so'rovda shularni chaqiradi
grant execute on function private.main_branch() to authenticated, service_role;
grant execute on function private.branch_allowed(uuid, uuid) to authenticated, service_role;
grant execute on function private.current_branch() to authenticated, service_role;

revoke all on function public.pump_ingest(text, jsonb) from public;
revoke all on function public.camera_ingest(text, jsonb) from public;
revoke all on function public.camera_key_check(text) from public;
revoke all on function public.terminal_ingest(text, jsonb) from public;
revoke all on function public.ai_weather_save(text, jsonb) from public;
revoke all on function public.ai_pending(text) from public;
revoke all on function public.ai_explain_save(text, jsonb, text) from public;
revoke all on function public.ai_snapshot(text, date, uuid) from public;
revoke all on function public.ai_summary_due(text, boolean) from public;
revoke all on function public.ai_summary_save(text, date, jsonb, text, uuid) from public;
revoke all on function public.login_branches() from public;
grant execute on function public.pump_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.camera_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.camera_key_check(text) to anon, authenticated, service_role;
grant execute on function public.terminal_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_weather_save(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_pending(text) to anon, authenticated, service_role;
grant execute on function public.ai_explain_save(text, jsonb, text) to anon, authenticated, service_role;
grant execute on function public.ai_snapshot(text, date, uuid) to anon, authenticated, service_role;
grant execute on function public.ai_summary_due(text, boolean) to anon, authenticated, service_role;
grant execute on function public.ai_summary_save(text, date, jsonb, text, uuid) to anon, authenticated, service_role;
grant execute on function public.login_branches() to anon, authenticated, service_role;

revoke all on function public.ai_run_now() from public, anon;
revoke all on function public.ai_ask_context(text) from public, anon;
revoke all on function public.ai_ask_save(text, text, text, text) from public, anon;
revoke all on function public.my_branches() from public, anon;
revoke all on function public.select_branch(uuid) from public, anon;
revoke all on function public.admin_set_user_branches(uuid, uuid[]) from public, anon;
revoke all on function public.branches_overview(date, date) from public, anon;
grant execute on function public.ai_run_now() to authenticated, service_role;
grant execute on function public.ai_ask_context(text) to authenticated, service_role;
grant execute on function public.ai_ask_save(text, text, text, text) to authenticated, service_role;
grant execute on function public.my_branches() to authenticated, service_role;
grant execute on function public.select_branch(uuid) to authenticated, service_role;
grant execute on function public.admin_set_user_branches(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.branches_overview(date, date) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Server vazifasi: kunni yopish endi har bir shoxobcha uchun
-- ────────────────────────────────────────────────────────────────────────────

do $cron$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  begin
    perform cron.schedule(
      'zapravka-close-day',
      '5 19 * * *',
      'select private.close_day_all(private.tashkent_date(now()) - 1)'
    );
  exception when others then
    raise notice 'Kun yopish vazifasini yangilab boʻlmadi (%)', sqlerrm;
  end;
end
$cron$;

-- ════════════════════════════════════════════════════════════════════════════
-- D. I bosqich: har bir zapravka alohida (STIR bilan), ichida o'z shoxobchalari
--   (manba: supabase/migrations/20261217120000_zapravkalar.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Zapravkalar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.stations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- STIR: 9 ta raqam. Xodim kirishda shuni yozadi. Bo'sh bo'lishi faqat eski (birinchi)
  -- zapravkada mumkin — admin kiritguncha xodimlardan STIR so'ralmaydi.
  tax_id text constraint stations_tax_id_format check (tax_id is null or tax_id ~ '^[0-9]{9}$'),
  address text check (address is null or char_length(address) <= 300),
  -- Zapravkaning o'z telefoni
  phone text check (phone is null or char_length(phone) <= 30),
  owner_first_name text not null default '' check (char_length(owner_first_name) <= 60),
  owner_last_name text not null default '' check (char_length(owner_last_name) <= 60),
  owner_phone text check (owner_phone is null or char_length(owner_phone) <= 30),
  -- Ishchilar soni (admin yozgan son; saytdagi akkauntlar soni alohida sanaladi)
  staff_count integer check (staff_count is null or staff_count between 0 and 100000),
  currency_code text not null default 'UZS' check (currency_code ~ '^[A-Z]{3}$'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stations_tax_id_key unique (tax_id)
);
comment on table public.stations is 'Zapravkalar (har biri alohida korxona: o''z STIRi, egasi, shoxobchalari, xodimlari)';
create index if not exists stations_created_by_idx on public.stations (created_by);

create or replace trigger stations_set_updated_at before update on public.stations
  for each row execute function private.set_updated_at();
create or replace trigger stations_set_creator before insert or update on public.stations
  for each row execute function private.set_creator();

-- Hozirgi sozlamalar (station_settings) → birinchi zapravka
do $first$
begin
  if exists (
    select 1 from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname = 'station_settings' and c.relkind = 'r'
  ) then
    execute $sql$
      insert into public.stations (name, tax_id, address, phone, currency_code)
      select s.station_name, s.tax_id, s.address, s.phone, s.currency_code
      from public.station_settings s
      where s.id = 1 and not exists (select 1 from public.stations)
    $sql$;
    -- Ma'lumoti yuqorida ko'chirildi; o'rniga pastda shu nomli ko'rinish (view) yaratiladi
    drop table public.station_settings;
  end if;
  if not exists (select 1 from public.stations) then
    insert into public.stations (name) values ('Zapravka');
  end if;
end
$first$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Shoxobcha va xodim qaysi zapravkaniki
-- ────────────────────────────────────────────────────────────────────────────

alter table public.branches add column if not exists station_id uuid
  references public.stations (id) on delete cascade;
alter table public.profiles add column if not exists station_id uuid
  references public.stations (id) on delete restrict;
comment on column public.profiles.station_id is 'Xodim ishlaydigan zapravka (admin uchun bo''sh — u hammasini ko''radi)';

-- Hozir bor shoxobcha va xodimlar — birinchi (yagona) zapravkada
update public.branches set station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1)
where station_id is null;
update public.profiles set station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1)
where station_id is null and role <> 'admin' and (select count(*) from public.stations) = 1;

alter table public.branches alter column station_id set not null;
create index if not exists branches_station_idx on public.branches (station_id);
create index if not exists profiles_station_idx on public.profiles (station_id);

-- Shoxobcha nomi va "asosiy" belgisi endi bitta zapravka ichida takrorlanmaydi
drop index if exists public.branches_name_uz_key;
create unique index branches_name_uz_key on public.branches (station_id, lower(btrim(name_uz)));
drop index if exists public.branches_single_main_idx;
create unique index branches_single_main_idx on public.branches (station_id) where is_main;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Kim qayerga kira oladi
-- ────────────────────────────────────────────────────────────────────────────

-- Asosiy shoxobcha (tizimga kirmagan server vazifalari uchun): birinchi zapravkaniki
create or replace function private.main_branch()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.branches b
  join public.stations s on s.id = b.station_id
  order by s.created_at, s.id, b.is_main desc, b.sort_order, b.created_at
  limit 1
$$;

-- Bu odam shu shoxobchaga kira oladimi:
--   admin — hammasiga; ega — faqat o'z zapravkasining hamma shoxobchasiga;
--   boshqa xodim — o'z zapravkasida o'zi biriktirilgan shoxobchaga.
create or replace function private.branch_allowed(p_user uuid, p_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.branches b on b.id = p_branch
    where p.id = p_user
      and p.is_active
      and (
        p.role = 'admin'
        or (
          p.station_id = b.station_id
          and (
            p.role = 'owner'
            or exists (
              select 1 from public.branch_staff s where s.user_id = p_user and s.branch_id = p_branch
            )
          )
        )
      )
  )
$$;

create or replace function private.current_branch()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_setting text := nullif(current_setting('app.branch_id', true), '');
  v_uid uuid := auth.uid();
  v_branch uuid;
begin
  if v_setting is not null then
    v_branch := v_setting::uuid;
    if v_uid is null or private.branch_allowed(v_uid, v_branch) then
      return v_branch;
    end if;
  end if;
  if v_uid is null then
    return private.main_branch();
  end if;
  select c.branch_id into v_branch from private.branch_choice c where c.user_id = v_uid;
  if v_branch is not null and private.branch_allowed(v_uid, v_branch) then
    return v_branch;
  end if;
  select b.id into v_branch
  from public.branches b
  join public.stations s on s.id = b.station_id
  where private.branch_allowed(v_uid, b.id)
  order by s.created_at, s.id, b.is_main desc, b.sort_order, b.created_at
  limit 1;
  return v_branch;
end;
$$;

-- Hozirgi so'rov qaysi zapravka uchun: xodim — o'zi ishlaydigani; admin, qurilma va server
-- vazifasi — hozirgi shoxobchaning zapravkasi; mijoz — hech qaysi (null).
create or replace function private.current_station()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_station uuid;
begin
  if v_uid is not null then
    select p.station_id into v_station
    from public.profiles p
    where p.id = v_uid and p.is_active and p.role <> 'admin';
    if found then
      return v_station;
    end if;
  end if;
  select b.station_id into v_station from public.branches b where b.id = private.current_branch();
  return v_station;
end;
$$;

-- Shoxobcha menga tegishli zapravkadami (admin uchun — har doim)
create or replace function private.branch_in_scope(p_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('admin') or exists (
    select 1 from public.branches b
    where b.id = p_branch and b.station_id = private.current_station()
  )
$$;

revoke all on function private.current_station() from public, anon;
revoke all on function private.branch_in_scope(uuid) from public, anon;
grant execute on function private.current_station() to authenticated, service_role;
grant execute on function private.branch_in_scope(uuid) to authenticated, service_role;

alter table public.branches alter column station_id set default private.current_station();

-- Shoxobchani boshqa zapravkaga ko'chirib bo'lmaydi (ma'lumotlari aralashib ketmasin)
create or replace function private.guard_branch_station()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.station_id is distinct from old.station_id then
    raise exception 'BRANCH_STATION_IMMUTABLE' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger branches_station_guard before update on public.branches
  for each row execute function private.guard_branch_station();

-- Xodim faqat o'z zapravkasining shoxobchasiga biriktiriladi
create or replace function private.guard_branch_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    join public.branches b on b.station_id = p.station_id
    where p.id = new.user_id and b.id = new.branch_id
  ) then
    raise exception 'BRANCH_OTHER_STATION' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger branch_staff_guard before insert or update on public.branch_staff
  for each row execute function private.guard_branch_staff();

-- Kolonkaga ham faqat shu zapravkaning xodimi biriktiriladi
create or replace function private.check_pump_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = new.user_id and p.role = any (private.panel_roles('kolonka'))
  ) then
    raise exception 'PUMP_ACCESS_ROLE' using errcode = 'P0001',
      hint = 'Kolonkaga faqat ega, kassir yoki operator biriktiriladi';
  end if;
  if not exists (
    select 1 from public.profiles p
    join public.branches b on b.station_id = p.station_id
    where p.id = new.user_id and b.id = new.branch_id
  ) then
    raise exception 'BRANCH_OTHER_STATION' using errcode = '42501';
  end if;
  if current_user in ('authenticated', 'anon') then
    new.created_by := auth.uid();
    new.created_at := now();
  end if;
  return new;
end;
$$;

-- Zapravka bitta bo'lsa, yangi xodim avtomatik o'shaniki; shoxobchasi ham bitta bo'lsa — biriktiriladi
create or replace function private.profile_default_station()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.station_id is null and new.role <> 'admin' and (select count(*) from public.stations) = 1 then
    select s.id into new.station_id from public.stations s;
  end if;
  return new;
end;
$$;
create or replace trigger profiles_default_station before insert on public.profiles
  for each row execute function private.profile_default_station();

create or replace function private.profile_default_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role not in ('admin', 'owner') and new.station_id is not null
    and (select count(*) from public.branches b where b.station_id = new.station_id) = 1
  then
    insert into public.branch_staff (branch_id, user_id)
    select b.id, new.id from public.branches b where b.station_id = new.station_id
    on conflict do nothing;
  end if;
  return new;
end;
$$;

-- Xodim boshqa zapravkaga o'tkazilsa — eski zapravkadagi hamma biriktirishlar olib tashlanadi
create or replace function private.profile_station_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.branch_staff s
  using public.branches b
  where s.user_id = new.id and b.id = s.branch_id and b.station_id is distinct from new.station_id;
  delete from private.branch_choice c
  using public.branches b
  where c.user_id = new.id and b.id = c.branch_id and b.station_id is distinct from new.station_id;
  delete from data.pump_access a
  using public.branches b
  where a.user_id = new.id and b.id = a.branch_id and b.station_id is distinct from new.station_id;
  return null;
end;
$$;
create or replace trigger profiles_station_changed after update of station_id on public.profiles
  for each row when (old.station_id is distinct from new.station_id)
  execute function private.profile_station_changed();

-- Zapravkani faqat admin o'zgartiradi (o'zini boshqa zapravkaga o'tkazib bo'lmaydi)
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
    if new.station_id is distinct from old.station_id and not private.has_role('admin') then
      raise exception 'ONLY_ADMIN' using errcode = '42501';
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

-- STIR va ega ma'lumotlarini faqat admin o'zgartiradi (ega — nomi, manzili va telefonini)
create or replace function private.guard_station_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and not private.has_role('admin') and (
    new.tax_id is distinct from old.tax_id
    or new.owner_first_name is distinct from old.owner_first_name
    or new.owner_last_name is distinct from old.owner_last_name
    or new.owner_phone is distinct from old.owner_phone
    or new.staff_count is distinct from old.staff_count
    or new.currency_code is distinct from old.currency_code
  ) then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  -- STIR bir marta yozilgandan keyin o'chirib tashlanmaydi (kirishda kerak)
  if old.tax_id is not null and new.tax_id is null then
    raise exception 'STATION_TAX_ID_REQUIRED' using errcode = '23514';
  end if;
  return new;
end;
$$;
create or replace trigger stations_guard before update on public.stations
  for each row execute function private.guard_station_update();

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kirim/xarajat turkumlari — har bir zapravkada o'ziniki
-- ────────────────────────────────────────────────────────────────────────────

do $finance$
begin
  if exists (
    select 1 from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname = 'finance_categories' and c.relkind = 'r'
  ) then
    alter table public.finance_categories set schema data;
  end if;
end
$finance$;

alter table data.finance_categories add column if not exists station_id uuid
  references public.stations (id) on delete cascade;
update data.finance_categories
set station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1)
where station_id is null;
alter table data.finance_categories alter column station_id set not null;
alter table data.finance_categories alter column station_id set default private.current_station();
alter table data.finance_categories drop constraint if exists finance_categories_code_key;
alter table data.finance_categories add constraint finance_categories_code_key unique (station_id, code);
alter table data.finance_categories drop constraint if exists finance_categories_type_name_uz_key;
alter table data.finance_categories
  add constraint finance_categories_type_name_uz_key unique (station_id, type, name_uz);
revoke all on data.finance_categories from anon;
revoke truncate, references, trigger on data.finance_categories from authenticated;

create or replace view public.finance_categories with (security_invoker = true) as
  select * from data.finance_categories where station_id = (select private.current_station())
  with local check option;
alter view public.finance_categories alter column station_id set default private.current_station();
revoke all on public.finance_categories from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.finance_categories to authenticated, service_role;

-- Yangi zapravka: tizimning tayyor turkumlari (boshqa zapravka qo'shganlari ko'chmaydi)
create or replace function private.station_seed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into data.finance_categories (station_id, type, code, name_uz, name_ru, sort_order)
  select new.id, d.type::public.finance_category_type, d.code, d.name_uz, d.name_ru, d.sort_order
  from (values
    ('expense', 'salary', 'Ish haqi', 'Заработная плата', 10),
    ('expense', 'fuel_purchase', 'Yoqilgʻi xaridi', 'Закупка топлива', 20),
    ('expense', 'electricity', 'Elektr energiyasi', 'Электроэнергия', 30),
    ('expense', 'utilities', 'Kommunal xizmatlar', 'Коммунальные услуги', 40),
    ('expense', 'rent', 'Ijara', 'Аренда', 50),
    ('expense', 'maintenance', 'Taʼmirlash va xizmat koʻrsatish', 'Ремонт и обслуживание', 60),
    ('expense', 'taxes', 'Soliqlar va toʻlovlar', 'Налоги и сборы', 70),
    ('expense', 'other_expense', 'Boshqa xarajatlar', 'Прочие расходы', 100),
    ('income', 'car_wash', 'Avtomoyka', 'Автомойка', 10),
    ('income', 'shop', 'Doʻkon', 'Магазин', 20),
    ('income', 'services', 'Xizmatlar', 'Услуги', 30),
    ('income', 'other_income', 'Boshqa kirimlar', 'Прочие доходы', 100)
  ) as d (type, code, name_uz, name_ru, sort_order)
  on conflict do nothing;
  return null;
end;
$$;
create or replace trigger stations_seed after insert on public.stations
  for each row execute function private.station_seed();

-- Yangi shoxobchaga yoqilg'i turlari faqat O'Z zapravkasining asosiy shoxobchasidan nusxalanadi
create or replace function private.branch_seed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid;
begin
  select b.id into v_from
  from public.branches b
  where b.id <> new.id and b.station_id = new.station_id
  order by b.is_main desc, b.sort_order, b.created_at
  limit 1;
  if v_from is not null then
    insert into data.fuel_categories (
      branch_id, kind, name_uz, name_ru, unit, price_per_unit, color_slot, sort_order, is_active
    )
    select new.id, f.kind, f.name_uz, f.name_ru, f.unit, f.price_per_unit, f.color_slot, f.sort_order, f.is_active
    from data.fuel_categories f
    where f.branch_id = v_from
    on conflict do nothing;
  end if;
  return new;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Zapravka sozlamalari — hozirgi zapravkaniki (ilova avvalgidek station_settings'dan o'qiydi)
-- ────────────────────────────────────────────────────────────────────────────

create or replace view public.station_settings with (security_invoker = true) as
  select
    1::smallint as id,
    s.name as station_name,
    s.address,
    s.phone,
    s.tax_id,
    s.currency_code,
    s.updated_at
  from public.stations s
  where s.id = (select private.current_station())
  with local check option;
revoke all on public.station_settings from public, anon, authenticated, service_role;
grant select, update on public.station_settings to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Faollik jurnali: yozuv qaysi zapravka va shoxobchaga tegishli
-- ────────────────────────────────────────────────────────────────────────────

-- Havola (foreign key) ataylab yo'q: zapravka o'chirilsa ham jurnal qoladi
alter table public.audit_logs add column if not exists station_id uuid;
alter table public.audit_logs add column if not exists branch_id uuid;

update public.audit_logs l
set
  station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1),
  branch_id = case
    when l.table_name in ('profiles', 'station_settings', 'finance_categories', 'user_permissions') then null
    when l.table_name = 'branches' then nullif(l.record_id, '')::uuid
    else coalesce(
      nullif(coalesce(l.new_data, l.old_data) ->> 'branch_id', '')::uuid,
      private.main_branch()
    )
  end
where l.station_id is null
  and l.table_name not in ('role_permissions', 'security_settings')
  and (select count(*) from public.stations) = 1;

create index if not exists audit_logs_station_idx on public.audit_logs (station_id, occurred_at desc);
create index if not exists audit_logs_branch_idx on public.audit_logs (branch_id, occurred_at desc);

create or replace function private.audit_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := coalesce(new.new_data, new.old_data, '{}'::jsonb);
begin
  if new.table_name in ('role_permissions', 'security_settings') then
    -- Butun tizimga tegishli — faqat admin ko'radi
    return new;
  elsif new.table_name = 'stations' then
    new.station_id := nullif(v_row ->> 'id', '')::uuid;
  elsif new.table_name in ('profiles', 'finance_categories') then
    new.station_id := nullif(v_row ->> 'station_id', '')::uuid;
  elsif new.table_name = 'user_permissions' then
    select p.station_id into new.station_id
    from public.profiles p where p.id = nullif(v_row ->> 'user_id', '')::uuid;
  elsif new.table_name = 'branches' then
    new.branch_id := nullif(v_row ->> 'id', '')::uuid;
    new.station_id := nullif(v_row ->> 'station_id', '')::uuid;
  else
    new.branch_id := coalesce(nullif(v_row ->> 'branch_id', '')::uuid, private.current_branch());
    select b.station_id into new.station_id from public.branches b where b.id = new.branch_id;
    new.station_id := coalesce(new.station_id, private.current_station());
  end if;
  return new;
end;
$$;
create or replace trigger audit_logs_scope before insert on public.audit_logs
  for each row execute function private.audit_scope();

create or replace trigger stations_audit after insert or update or delete on public.stations
  for each row execute function private.write_audit_log();

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Ko'rish va o'zgartirish qoidalari (RLS)
-- ────────────────────────────────────────────────────────────────────────────

alter table public.stations enable row level security;
drop policy if exists "stations_select" on public.stations;
create policy "stations_select" on public.stations for select to authenticated
  using (
    (select private.has_role('admin'))
    or ((select private.is_active_user()) and id = (select private.current_station()))
  );
drop policy if exists "stations_update" on public.stations;
create policy "stations_update" on public.stations for update to authenticated
  using (
    (select private.has_role('admin'))
    or ((select private.has_role('owner')) and id = (select private.current_station()))
  )
  with check (
    (select private.has_role('admin'))
    or ((select private.has_role('owner')) and id = (select private.current_station()))
  );
drop policy if exists "stations_delete" on public.stations;
create policy "stations_delete" on public.stations for delete to authenticated
  using ((select private.has_role('admin')));
-- Qo'shish — faqat admin_create_station orqali (shoxobcha va yoqilg'ilari bilan birga)
revoke all on public.stations from public, anon, authenticated;
grant select, update, delete on public.stations to authenticated;
grant select, insert, update, delete on public.stations to service_role;

-- Xodimlar ro'yxati: admin — hammani, xodim — faqat o'z zapravkasidagilarni
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.has_role('admin'))
    or ((select private.is_active_user()) and station_id = (select private.current_station()))
  );
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (
    (id = (select auth.uid()) and (select private.is_active_user()))
    or (select private.has_role('admin'))
    or (
      (select private.has_role('owner'))
      and role not in ('admin', 'owner')
      and station_id = (select private.current_station())
    )
  )
  with check (
    id = (select auth.uid())
    or (select private.has_role('admin'))
    or (
      (select private.has_role('owner'))
      and role not in ('admin', 'owner')
      and station_id = (select private.current_station())
    )
  );

-- Shoxobchalar: mijoz — hamma faol shoxobchani; xodim — faqat o'z zapravkasinikini; admin — hammasini
drop policy if exists "branches_select" on public.branches;
create policy "branches_select" on public.branches for select to authenticated
  using (
    (select private.has_role('admin'))
    or (is_active and not (select private.is_active_user()))
    or (
      station_id = (select private.current_station())
      and (is_active or (select private.can('branches', 'view')))
    )
  );
drop policy if exists "branches_insert" on public.branches;
create policy "branches_insert" on public.branches for insert to authenticated
  with check (
    (select private.can('branches', 'create'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  );
drop policy if exists "branches_update" on public.branches;
create policy "branches_update" on public.branches for update to authenticated
  using (
    (select private.can('branches', 'edit'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  )
  with check (
    (select private.can('branches', 'edit'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  );
drop policy if exists "branches_delete" on public.branches;
create policy "branches_delete" on public.branches for delete to authenticated
  using (
    (select private.can('branches', 'delete'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  );

drop policy if exists "branch_fuels_insert" on public.branch_fuels;
create policy "branch_fuels_insert" on public.branch_fuels for insert to authenticated
  with check ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id));
drop policy if exists "branch_fuels_update" on public.branch_fuels;
create policy "branch_fuels_update" on public.branch_fuels for update to authenticated
  using ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id))
  with check ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id));
drop policy if exists "branch_fuels_delete" on public.branch_fuels;
create policy "branch_fuels_delete" on public.branch_fuels for delete to authenticated
  using ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id));

drop policy if exists "branch_staff_select" on public.branch_staff;
create policy "branch_staff_select" on public.branch_staff for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.has_role('admin'))
    or ((select private.has_role('owner')) and private.branch_in_scope(branch_id))
  );

-- Faollik jurnali: admin — hammasi; ega — o'z zapravkasi; boshqalar (ruxsat berilsa) — o'z shoxobchasi
drop policy if exists "audit_logs_select" on public.audit_logs;
create policy "audit_logs_select" on public.audit_logs for select to authenticated
  using (
    (select private.can('audit', 'view'))
    and (
      (select private.has_role('admin'))
      or (
        station_id = (select private.current_station())
        and (
          (select private.has_role('owner'))
          or branch_id = (select private.current_branch())
        )
      )
    )
  );

-- Ish jadvallariga qo'shimcha qulf: ko'rinishni (view) chetlab o'tilsa ham, boshqa shoxobcha yopiq
do $lock$
declare
  t record;
begin
  for t in select name from private.branch_tables order by name loop
    execute format('drop policy if exists %I on data.%I', t.name || '_only_branch', t.name);
    execute format(
      'create policy %I on data.%I as restrictive for all to authenticated '
      'using (branch_id = (select private.current_branch())) '
      'with check (branch_id = (select private.current_branch()))',
      t.name || '_only_branch', t.name
    );
  end loop;
end
$lock$;
drop policy if exists "finance_categories_only_station" on data.finance_categories;
create policy "finance_categories_only_station" on data.finance_categories as restrictive for all to authenticated
  using (station_id = (select private.current_station()))
  with check (station_id = (select private.current_station()));

-- Mijozlar bo'limi berilgan xodim faqat o'z zapravkasiga kelgan mijozlarni ko'radi (admin — hammasini)
create or replace function private.customer_in_scope(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('admin') or exists (
    select 1
    from public.customer_vehicles cv
    join data.vehicles v on v.plate_number = cv.plate_number
    join public.branches b on b.id = v.branch_id
    where cv.customer_id = p_customer and b.station_id = private.current_station()
  )
$$;
revoke all on function private.customer_in_scope(uuid) from public, anon;
grant execute on function private.customer_in_scope(uuid) to authenticated, service_role;

drop policy if exists "customers_select" on public.customers;
create policy "customers_select" on public.customers for select to authenticated
  using (
    id = (select auth.uid())
    or ((select private.can('customers', 'view')) and private.customer_in_scope(id))
  );
drop policy if exists "customer_vehicles_select" on public.customer_vehicles;
create policy "customer_vehicles_select" on public.customer_vehicles for select to authenticated
  using (
    customer_id = (select auth.uid())
    or ((select private.can('customers', 'view')) and private.customer_in_scope(customer_id))
  );
drop policy if exists "customer_vehicles_delete" on public.customer_vehicles;
create policy "customer_vehicles_delete" on public.customer_vehicles for delete to authenticated
  using (
    customer_id = (select auth.uid())
    or ((select private.can('customers', 'delete')) and private.customer_in_scope(customer_id))
  );

create or replace function public.admin_customers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := private.has_role('admin');
  v_station uuid := private.current_station();
begin
  if not private.can('customers', 'view') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'email', c.email,
        'full_name', c.full_name,
        'phone', c.phone,
        'created_at', c.created_at,
        'plates', (
          select coalesce(
            jsonb_agg(
              jsonb_build_object('id', cv.id, 'plate_number', cv.plate_number, 'label', cv.label)
              order by cv.created_at
            ),
            '[]'::jsonb
          )
          from public.customer_vehicles cv where cv.customer_id = c.id
        ),
        'visits', seen.visits,
        'last_visit', seen.last_visit
      )
      order by c.created_at desc
    ), '[]'::jsonb)
    from public.customers c
    cross join lateral (
      select count(*) as visits, max(v.recorded_at) as last_visit
      from public.customer_vehicles cv
      join data.vehicles v on v.plate_number = cv.plate_number
      join public.branches b on b.id = v.branch_id
      where cv.customer_id = c.id and (v_admin or b.station_id = v_station)
    ) seen
    where v_admin or seen.visits > 0
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Hamma shoxobchani aylanib chiqadigan funksiyalar — endi zapravka ichida
-- ────────────────────────────────────────────────────────────────────────────

-- Funksiya matnidagi bir bo'lakni almashtiradi (faqat shu migratsiya uchun yordamchi)
create or replace function private.patch_function(p_signature text, p_old text, p_new text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_def text := pg_get_functiondef(p_signature::regprocedure);
begin
  if position(p_new in v_def) > 0 then
    return;
  end if;
  if position(p_old in v_def) = 0 then
    raise exception 'PATCH_NOT_FOUND: % in %', p_old, p_signature;
  end if;
  execute replace(v_def, p_old, p_new);
end;
$$;

-- Shoxobchalarni solishtirish: faqat hozirgi zapravkaning shoxobchalari
select private.patch_function(
  'public.branches_overview(date, date)',
  'v_rows jsonb := ''[]''::jsonb;',
  'v_rows jsonb := ''[]''::jsonb; v_station uuid := private.current_station();'
);
select private.patch_function(
  'public.branches_overview(date, date)',
  'select br.* from public.branches br order by',
  'select br.* from public.branches br where br.station_id = v_station order by'
);
-- Ob-havo manzillari: baza (kalit) — hammasi; odam — faqat o'zi kira oladiganlari
select private.patch_function(
  'public.ai_targets(text)',
  'and b.longitude is not null and b.is_active',
  'and b.longitude is not null and b.is_active and (private.ai_is_tick(p_secret) or private.branch_allowed(auth.uid(), b.id))'
);
-- Admin bosh sahifasi: foydalanuvchilar va o'zgarishlar ham hozirgi zapravkaniki
-- (hali zapravkaga biriktirilmaganlar ham ko'rinadi — admin ularni biriktirishi kerak)
select private.patch_function(
  'public.admin_overview()',
  'v_result jsonb;',
  'v_result jsonb; v_station uuid := private.current_station();'
);
select private.patch_function(
  'public.admin_overview()',
  'where l.occurred_at >= v_since',
  'where (l.station_id = v_station or l.station_id is null) and l.occurred_at >= v_since'
);
select private.patch_function(
  'public.admin_overview()',
  'where p2.is_active',
  'where (p2.station_id = v_station or p2.station_id is null) and p2.is_active'
);
select private.patch_function(
  'public.admin_overview()',
  'from public.profiles p' || chr(10),
  'from public.profiles p where p.station_id = v_station or p.station_id is null' || chr(10)
);
select private.patch_function(
  'public.admin_overview()',
  '(select count(*) from public.audit_logs)',
  '(select count(*) from public.audit_logs l where l.station_id = v_station or l.station_id is null)'
);
select private.patch_function(
  'public.admin_overview()',
  '(select max(l.occurred_at) from public.audit_logs l)',
  '(select max(l.occurred_at) from public.audit_logs l where l.station_id = v_station or l.station_id is null)'
);

drop function private.patch_function(text, text, text);

-- ────────────────────────────────────────────────────────────────────────────
-- 9. Kirish: STIR orqali o'z zapravkasiga
-- ────────────────────────────────────────────────────────────────────────────

-- Kirmagan odamga zapravkalar ro'yxati endi umuman ko'rsatilmaydi
drop function if exists public.login_branches();

-- Men ishlaydigan zapravka. Admin, mijoz yoki biriktirilmagan xodim uchun — null.
create or replace function public.my_station()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'needs_tax_id', s.tax_id is not null)
  from public.profiles p
  join public.stations s on s.id = p.station_id
  where p.id = auth.uid() and p.is_active and p.role <> 'admin'
$$;

-- Parol to'g'ri kiritilgandan keyin: yozilgan STIR xodimning O'Z zapravkasinikimi?
--   to'g'ri    → zapravka ma'lumoti (admin STIR yozsa — o'sha zapravkaga o'tadi);
--   noto'g'ri  → STATION_TAX_ID_WRONG (boshqa zapravkaning STIRi ham — noto'g'ri);
--   mijoz yoki faol bo'lmagan xodim → null (ularga STIR kerak emas).
create or replace function public.enter_station(p_tax_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tax_id text := regexp_replace(coalesce(p_tax_id, ''), '[^0-9]', '', 'g');
  v_role public.app_role;
  v_station public.stations%rowtype;
  v_branch uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  select p.role into v_role from public.profiles p where p.id = v_uid and p.is_active;
  if not found then
    return null;
  end if;

  if v_role = 'admin' then
    if v_tax_id = '' then
      return null;
    end if;
    select s.* into v_station from public.stations s where s.tax_id = v_tax_id;
    if not found then
      raise exception 'STATION_TAX_ID_WRONG' using errcode = 'P0001';
    end if;
    select b.id into v_branch
    from public.branches b
    where b.station_id = v_station.id
    order by b.is_main desc, b.sort_order, b.created_at
    limit 1;
    if v_branch is not null then
      insert into private.branch_choice (user_id, branch_id, updated_at)
      values (v_uid, v_branch, now())
      on conflict (user_id) do update set branch_id = excluded.branch_id, updated_at = excluded.updated_at;
    end if;
  else
    select s.* into v_station
    from public.stations s join public.profiles p on p.station_id = s.id
    where p.id = v_uid;
    if not found then
      raise exception 'STATION_NOT_ASSIGNED' using errcode = 'P0001';
    end if;
    if v_station.tax_id is not null and v_station.tax_id <> v_tax_id then
      raise exception 'STATION_TAX_ID_WRONG' using errcode = 'P0001';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_station.id, 'name', v_station.name, 'needs_tax_id', v_station.tax_id is not null
  );
end;
$$;

-- Men kira oladigan shoxobchalar — zapravkasi bilan (admin yuqoridagi tugmada guruhlab ko'radi)
create or replace function public.my_branches()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_current uuid;
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;
  v_current := private.current_branch();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id, 'name_uz', b.name_uz, 'name_ru', b.name_ru, 'is_main', b.is_main,
      'station_id', s.id, 'station_name', s.name,
      'current', b.id = v_current
    ) order by s.created_at, s.id, b.is_main desc, b.sort_order, b.name_uz)
    from public.branches b
    join public.stations s on s.id = b.station_id
    where private.branch_allowed(v_uid, b.id)
  ), '[]'::jsonb);
end;
$$;

-- Shoxobcha kartasida zapravka nomi (mijoz sahifasi uchun): branches?select=*,station_title
create or replace function public.station_title(public.branches)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.name from public.stations s where s.id = $1.station_id
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 10. Admin: zapravka qo'shish, xodimni biriktirish
-- ────────────────────────────────────────────────────────────────────────────

-- Yangi zapravka bitta amalda: zapravka + birinchi (asosiy) shoxobcha + yoqilg'ilari.
-- Biror joyi xato bo'lsa — hech narsa yaratilmaydi.
--   p_data:  {name, tax_id, address, owner_first_name, owner_last_name, owner_phone, staff_count}
--   p_fuels: [{kind, name_uz, name_ru, unit, price}]  (narx noma'lum bo'lsa — 0)
create or replace function public.admin_create_station(p_data jsonb, p_fuels jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_station uuid;
  v_branch uuid;
  v_name text := btrim(coalesce(p_data ->> 'name', ''));
  v_tax_id text := regexp_replace(coalesce(p_data ->> 'tax_id', ''), '[^0-9]', '', 'g');
  v_address text := btrim(coalesce(p_data ->> 'address', ''));
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if v_name = '' or v_address = '' or v_tax_id !~ '^[0-9]{9}$'
    or btrim(coalesce(p_data ->> 'owner_first_name', '')) = ''
    or btrim(coalesce(p_data ->> 'owner_last_name', '')) = ''
    or btrim(coalesce(p_data ->> 'owner_phone', '')) = ''
  then
    raise exception 'STATION_INVALID' using errcode = '22023';
  end if;
  if jsonb_typeof(p_fuels) is distinct from 'array'
    or jsonb_array_length(p_fuels) not between 1 and 20
  then
    raise exception 'STATION_FUELS_INVALID' using errcode = '22023';
  end if;

  insert into public.stations (
    name, tax_id, address, owner_first_name, owner_last_name, owner_phone, staff_count, created_by
  ) values (
    v_name,
    v_tax_id,
    v_address,
    btrim(p_data ->> 'owner_first_name'),
    btrim(p_data ->> 'owner_last_name'),
    btrim(p_data ->> 'owner_phone'),
    nullif(p_data ->> 'staff_count', '')::integer,
    auth.uid()
  ) returning id into v_station;

  -- Eganing telefoni shaxsiy — mijozlar ko'radigan shoxobcha kartasiga yozilmaydi
  insert into public.branches (station_id, name_uz, name_ru, address_uz, is_main, created_by)
  values (v_station, left(v_name, 80), left(v_name, 80), v_address, true, auth.uid())
  returning id into v_branch;

  -- Kassa va hisobotlar uchun yoqilg'i turlari
  insert into data.fuel_categories (
    branch_id, kind, name_uz, name_ru, unit, price_per_unit, color_slot, sort_order, created_by
  )
  select
    v_branch,
    (f.value ->> 'kind')::public.fuel_kind,
    btrim(f.value ->> 'name_uz'),
    coalesce(nullif(btrim(f.value ->> 'name_ru'), ''), btrim(f.value ->> 'name_uz')),
    (f.value ->> 'unit')::public.fuel_unit,
    coalesce(nullif(f.value ->> 'price', '')::numeric, 0),
    ((f.ordinality - 1) % 8 + 1)::smallint,
    f.ordinality::integer * 10,
    auth.uid()
  from jsonb_array_elements(p_fuels) with ordinality as f;

  -- Mijozlar sahifasi uchun narxlar (narxi kiritilmagani — hozircha "yo'q")
  insert into public.branch_fuels (branch_id, kind, name_uz, name_ru, unit, price, is_available, sort_order, created_by)
  select c.branch_id, c.kind, c.name_uz, c.name_ru, c.unit, c.price_per_unit, c.price_per_unit > 0, c.sort_order, auth.uid()
  from data.fuel_categories c
  where c.branch_id = v_branch;

  return jsonb_build_object('station_id', v_station, 'branch_id', v_branch);
end;
$$;

-- Xodim qaysi zapravkada (va uning qaysi shoxobchalarida) ishlaydi. Faqat admin.
-- Boshqa zapravkaga o'tkazilsa, eski zapravkadagi biriktirishlar o'zi o'chadi.
create or replace function public.admin_set_user_station(p_user uuid, p_station uuid, p_branches uuid[] default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_list uuid[] := coalesce(p_branches, '{}');
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  select p.role into v_role from public.profiles p where p.id = p_user for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_role = 'admin' then
    raise exception 'ADMIN_HAS_NO_STATION' using errcode = '22023';
  end if;
  if p_station is null or not exists (select 1 from public.stations s where s.id = p_station) then
    raise exception 'STATION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from unnest(v_list) x
    where not exists (select 1 from public.branches b where b.id = x and b.station_id = p_station)
  ) then
    raise exception 'BRANCH_OTHER_STATION' using errcode = '42501';
  end if;
  update public.profiles set station_id = p_station where id = p_user and station_id is distinct from p_station;
  delete from public.branch_staff where user_id = p_user and not (branch_id = any (v_list));
  insert into public.branch_staff (branch_id, user_id, created_by)
  select distinct x, p_user, auth.uid() from unnest(v_list) x
  on conflict do nothing;
end;
$$;

-- Admin yoki ega: xodim o'z zapravkasining qaysi shoxobchalarida ishlaydi.
-- Ega faqat o'z zapravkasidagi oddiy xodimlarni biriktiradi.
create or replace function public.admin_set_user_branches(p_user uuid, p_branches uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list uuid[] := coalesce(p_branches, '{}');
  v_admin boolean := private.has_role('admin');
  v_target public.profiles%rowtype;
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  select p.* into v_target from public.profiles p where p.id = p_user;
  -- Ega uchun boshqa zapravkaning xodimi "umuman yo'q"
  if not found or (not v_admin and v_target.station_id is distinct from private.current_station()) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not v_admin and v_target.role in ('admin', 'owner') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(v_list) x
    where not exists (
      select 1 from public.branches b where b.id = x and (v_admin or b.station_id = v_target.station_id)
    )
  ) then
    raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  delete from public.branch_staff where user_id = p_user and not (branch_id = any (v_list));
  insert into public.branch_staff (branch_id, user_id, created_by)
  select distinct x, p_user, auth.uid() from unnest(v_list) x
  on conflict do nothing;
end;
$$;

-- Shoxobcha kartasidagi "Yoqilg'i turlaridan olish": faqat SHU shoxobchaning o'z turlari va narxlari
create or replace function public.branch_fuels_import(p_branch uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.can('branches', 'edit') or not private.branch_in_scope(p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into public.branch_fuels (branch_id, kind, name_uz, name_ru, unit, price, is_available, sort_order, created_by)
  select f.branch_id, f.kind, f.name_uz, f.name_ru, f.unit, f.price_per_unit, f.price_per_unit > 0, f.sort_order, auth.uid()
  from data.fuel_categories f
  where f.branch_id = p_branch and f.is_active
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 11. Funksiyalarga ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.guard_branch_station() from public, anon, authenticated;
revoke all on function private.guard_branch_staff() from public, anon, authenticated;
revoke all on function private.profile_default_station() from public, anon, authenticated;
revoke all on function private.profile_station_changed() from public, anon, authenticated;
revoke all on function private.guard_station_update() from public, anon, authenticated;
revoke all on function private.station_seed() from public, anon, authenticated;
revoke all on function private.audit_scope() from public, anon, authenticated;

revoke all on function public.my_station() from public, anon;
revoke all on function public.enter_station(text) from public, anon;
revoke all on function public.station_title(public.branches) from public, anon;
revoke all on function public.admin_create_station(jsonb, jsonb) from public, anon;
revoke all on function public.admin_set_user_station(uuid, uuid, uuid[]) from public, anon;
revoke all on function public.branch_fuels_import(uuid) from public, anon;
grant execute on function public.my_station() to authenticated, service_role;
grant execute on function public.enter_station(text) to authenticated, service_role;
grant execute on function public.station_title(public.branches) to authenticated, service_role;
grant execute on function public.admin_create_station(jsonb, jsonb) to authenticated, service_role;
grant execute on function public.admin_set_user_station(uuid, uuid, uuid[]) to authenticated, service_role;
grant execute on function public.branch_fuels_import(uuid) to authenticated, service_role;

-- API yangi ustun va funksiyalarni darhol ko'rsin

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
