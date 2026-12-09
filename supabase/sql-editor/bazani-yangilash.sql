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
--     20261214120000_kolonkalar
--
-- Qayta ishga tushirsa ham zarar qilmaydi: bor narsa qaytadan yaratilmaydi, faqat
--   yangilanadi.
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

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
