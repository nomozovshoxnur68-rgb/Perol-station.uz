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
--     20261225120000_davomat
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
  if to_regprocedure('public.calc_audit(date)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261224120000_hisob.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.attendance_month(date)') is not null then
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
-- A. R bosqich: davomat (kelish-ketish), oylik paneli va tekshiruv
--   (manba: supabase/migrations/20261225120000_davomat.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Vaqtinchalik yordamchi: mavjud funksiyaning bir qatorini almashtiradi (oxirida o'chiriladi)
create or replace function private.patch_function(p_signature text, p_old text, p_new text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  -- Windows'dan joylangan funksiyalarda satr oxiri CRLF bo'ladi — chr(13) olib tashlanadi
  v_def text := replace(pg_get_functiondef(p_signature::regprocedure), chr(13), '');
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

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Smena: tanaffus, kim yozgani, tuzatish
-- ────────────────────────────────────────────────────────────────────────────

alter table data.shifts
  add column if not exists break_minutes integer not null default 0,
  add column if not exists break_started_at timestamptz,
  add column if not exists open_source text,
  add column if not exists close_source text,
  add column if not exists opened_by uuid references public.profiles (id) on delete set null,
  add column if not exists closed_by uuid references public.profiles (id) on delete set null,
  add column if not exists fixed_at timestamptz,
  add column if not exists fixed_by uuid references public.profiles (id) on delete set null,
  add column if not exists fix_reason text;
alter table data.shifts drop constraint if exists shifts_attendance_check;
alter table data.shifts add constraint shifts_attendance_check check (
  break_minutes between 0 and 1440
  and (open_source is null or open_source in ('self', 'manager', 'auto'))
  and (close_source is null or close_source in ('self', 'manager', 'auto'))
  and (fix_reason is null or char_length(fix_reason) <= 300)
  and (break_started_at is null or status = 'open')
);
comment on column data.shifts.break_minutes is 'Tanaffus, daqiqa (ishlagan soatdan ayiriladi)';
comment on column data.shifts.break_started_at is 'Hozir tanaffusda: qachondan beri';
comment on column data.shifts.open_source is 'Kelgan vaqtini kim yozdi: self — xodim, manager — rahbar, auto — tizim';
comment on column data.shifts.close_source is 'Ketgan vaqtini kim yozdi: self — xodim, manager — rahbar, auto — tizim';
comment on column data.shifts.fix_reason is 'Rahbar vaqtni tuzatgan bo''lsa — sababi';

-- Yangi ustunlar ko'rinishga ham chiqadi (ustunlar oxiriga qo'shiladi)
create or replace view public.shifts with (security_invoker = true) as
  select * from data.shifts where branch_id = (select private.current_branch())
  with local check option;
alter view public.shifts alter column branch_id set default private.current_branch();

-- Tanaffussiz ishlagan soat (smena ochiq bo'lsa — hozirgacha, hozirgi tanaffus ham ayiriladi)
create or replace function private.shift_hours(
  p_opened timestamptz,
  p_closed timestamptz,
  p_break integer,
  p_break_since timestamptz default null
)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case when p_opened is not null then round(greatest(0,
    extract(epoch from coalesce(p_closed, now()) - p_opened)
    - coalesce(p_break, 0) * 60
    - case when p_closed is null and p_break_since is not null
        then greatest(0, extract(epoch from now() - p_break_since)) else 0 end
  )::numeric / 3600, 2) end
$$;

-- Kelish-ketish vaqtlarini himoya qilish:
--   * xodim o'zi faqat "hozir" deb yozadi (kelgan vaqtini orqaga sura olmaydi, tanaffus va
--     tuzatishga tegolmaydi);
--   * rahbar jadvalni to'g'ridan-to'g'ri o'zgartirsa (admin panel) — "tuzatilgan" deb belgilanadi;
--   * smena tanaffusda yopilsa, tanaffus o'sha paytda tugagan hisoblanadi.
create or replace function private.guard_shift_times()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check boolean := auth.uid() is not null
    and coalesce(current_setting('app.shift_rpc', true), '') <> 'on';
  v_manager boolean := false;
  v_times boolean;
begin
  if v_check then
    v_manager := private.can('shifts', case when tg_op = 'INSERT' then 'create' else 'edit' end);
  end if;

  if v_check and tg_op = 'INSERT' then
    if v_manager then
      if new.opened_at is not null then
        new.open_source := coalesce(new.open_source, 'manager');
        new.opened_by := coalesce(new.opened_by, auth.uid());
      end if;
      if new.closed_at is not null then
        new.close_source := coalesce(new.close_source, 'manager');
        new.closed_by := coalesce(new.closed_by, auth.uid());
      end if;
    else
      if (new.opened_at is not null and abs(extract(epoch from new.opened_at - now())) > 120)
        or new.closed_at is not null or new.break_minutes <> 0 or new.break_started_at is not null
        or new.fixed_at is not null or new.fix_reason is not null
      then
        raise exception 'SHIFT_TIMES_LOCKED' using errcode = '42501';
      end if;
      if new.opened_at is not null then
        new.open_source := 'self';
        new.opened_by := auth.uid();
      end if;
    end if;
  elsif v_check then
    v_times := (new.opened_at, new.closed_at, new.break_minutes, new.break_started_at)
      is distinct from (old.opened_at, old.closed_at, old.break_minutes, old.break_started_at);
    if v_manager then
      if v_times then
        new.fixed_at := now();
        new.fixed_by := auth.uid();
        if new.fix_reason is not distinct from old.fix_reason then
          new.fix_reason := null;
        end if;
        if new.opened_at is distinct from old.opened_at then
          new.open_source := 'manager';
          new.opened_by := auth.uid();
        end if;
        if new.closed_at is distinct from old.closed_at and new.closed_at is not null then
          new.close_source := 'manager';
          new.closed_by := auth.uid();
        end if;
      end if;
    else
      if new.opened_at is distinct from old.opened_at
        or (new.break_minutes, new.break_started_at, new.fixed_at, new.fixed_by, new.fix_reason,
            new.open_source, new.opened_by, new.close_source, new.closed_by)
          is distinct from (old.break_minutes, old.break_started_at, old.fixed_at, old.fixed_by, old.fix_reason,
            old.open_source, old.opened_by, old.close_source, old.closed_by)
        or (new.closed_at is distinct from old.closed_at
          and (new.closed_at is null or abs(extract(epoch from new.closed_at - now())) > 120))
      then
        raise exception 'SHIFT_TIMES_LOCKED' using errcode = '42501';
      end if;
      if new.closed_at is distinct from old.closed_at then
        new.close_source := 'self';
        new.closed_by := auth.uid();
      end if;
    end if;
  end if;

  -- Tanaffusda yopilgan smena: tanaffus yopilgan paytda tugaydi
  if new.status <> 'open' and new.break_started_at is not null then
    new.break_minutes := least(1440, new.break_minutes + greatest(0, round(
      extract(epoch from coalesce(new.closed_at, now()) - new.break_started_at) / 60))::integer);
    new.break_started_at := null;
  end if;
  return new;
end;
$$;
create or replace trigger shifts_times_guard before insert or update on data.shifts
  for each row execute function private.guard_shift_times();

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Keldim / Tanaffus / Ketdim va rahbar tuzatishi
-- ────────────────────────────────────────────────────────────────────────────

-- Smenani boshlash ("Keldim"): xodim o'zi (p_employee bo'sh) yoki smenalarni yurituvchi odam.
-- Rejada yaqin smena bo'lsa (6 soat oldin — tugashigacha), o'sha ochiladi; bo'lmasa — yangisi yaratiladi.
create or replace function public.shift_start(p_employee uuid default null, p_post text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e record;
  v_id uuid;
  v_source text;
begin
  if p_employee is null then
    select x.* into e from public.employees x where x.profile_id = auth.uid() and x.is_active;
    if not found then
      raise exception 'EMPLOYEE_NOT_LINKED' using errcode = 'P0001';
    end if;
  else
    select x.* into e from public.employees x where x.id = p_employee and x.is_active;
    if not found then
      raise exception 'EMPLOYEE_NOT_FOUND' using errcode = '23503';
    end if;
  end if;
  if e.profile_id is distinct from auth.uid() and not private.can('shifts', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if exists (select 1 from public.shifts s where s.employee_id = e.id and s.status = 'open') then
    raise exception 'SHIFT_ALREADY_OPEN' using errcode = 'P0001';
  end if;
  v_source := case when e.profile_id = auth.uid() then 'self' else 'manager' end;
  perform set_config('app.shift_rpc', 'on', true);
  select s.id into v_id
  from public.shifts s
  where s.employee_id = e.id and s.status = 'scheduled'
    and s.scheduled_start < now() + interval '6 hours' and s.scheduled_end > now()
  order by s.scheduled_start
  limit 1;
  if v_id is not null then
    update public.shifts
    set status = 'open', opened_at = now(), post = coalesce(p_post, post),
      open_source = v_source, opened_by = auth.uid()
    where id = v_id;
  else
    insert into public.shifts (employee_id, status, opened_at, post, created_by, open_source, opened_by)
    values (e.id, 'open', now(), coalesce(p_post, private.default_post(e.position_key)), auth.uid(),
      v_source, auth.uid())
    returning id into v_id;
  end if;
  perform set_config('app.shift_rpc', '', true);
  return v_id;
end;
$$;

-- Smenani tugatish ("Ketdim"). Tanaffusda bo'lsa — tanaffus ham shu paytda tugaydi.
create or replace function public.shift_finish(p_shift uuid, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not (private.owns_shift(p_shift) or private.can('shifts', 'edit')) or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform set_config('app.shift_rpc', 'on', true);
  update public.shifts
  set status = 'closed', closed_at = greatest(now(), opened_at + interval '1 second'),
    close_source = case when private.owns_shift(p_shift) then 'self' else 'manager' end,
    closed_by = auth.uid(),
    notes = left(concat_ws(E'\n', notes, v_note), 500)
  where id = p_shift and status = 'open';
  if not found then
    raise exception 'SHIFT_NOT_OPEN' using errcode = 'P0001';
  end if;
  perform set_config('app.shift_rpc', '', true);
end;
$$;

-- Tanaffus: p_on = true — boshlandi, false — tugadi (daqiqalar smenaga qo'shiladi)
create or replace function public.shift_break(p_shift uuid, p_on boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
begin
  if not (private.owns_shift(p_shift) or private.can('shifts', 'edit')) or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.* into s from public.shifts x where x.id = p_shift for update;
  if not found or s.status <> 'open' then
    raise exception 'SHIFT_NOT_OPEN' using errcode = 'P0001';
  end if;
  perform set_config('app.shift_rpc', 'on', true);
  if p_on then
    if s.break_started_at is not null then
      raise exception 'BREAK_ALREADY' using errcode = 'P0001';
    end if;
    update public.shifts set break_started_at = now() where id = p_shift;
  else
    if s.break_started_at is null then
      raise exception 'BREAK_NOT_STARTED' using errcode = 'P0001';
    end if;
    update public.shifts
    set break_minutes = least(1440, break_minutes
        + greatest(0, round(extract(epoch from now() - break_started_at) / 60))::integer),
      break_started_at = null
    where id = p_shift;
  end if;
  perform set_config('app.shift_rpc', '', true);
  select x.* into s from public.shifts x where x.id = p_shift;
  return jsonb_build_object('on_break', s.break_started_at is not null,
    'break_minutes', s.break_minutes, 'break_started_at', s.break_started_at);
end;
$$;

-- Rahbar kelish-ketish vaqtini tuzatadi — faqat sabab bilan (jurnalga ham tushadi).
--   p_shift bor   — o'sha smena: vaqtlar, tanaffus. Kelmagan deb turgan smenani "keldi" qiladi.
--   p_shift bo'sh — p_employee uchun yangi yozuv (umuman yozilmagan ish).
--   p_closed bo'sh — hali ishlayapti (smena ochiq qoladi).
create or replace function public.shift_fix(
  p_shift uuid,
  p_opened timestamptz,
  p_closed timestamptz,
  p_break integer,
  p_reason text,
  p_employee uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
  e record;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_break integer;
  v_id uuid := p_shift;
begin
  if not private.can('shifts', 'edit') or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  if p_opened is null or p_opened > now() + interval '5 minutes'
    or (p_closed is not null and (p_closed <= p_opened or p_closed > now() + interval '5 minutes'
      or p_closed > p_opened + interval '36 hours'))
    or (p_closed is null and p_opened < now() - interval '36 hours')
  then
    raise exception 'TIMES_INVALID' using errcode = '22023';
  end if;

  if v_id is not null then
    select x.* into s from public.shifts x where x.id = v_id for update;
    if not found then
      raise exception 'SHIFT_NOT_FOUND' using errcode = '23503';
    end if;
    if s.status = 'cancelled' then
      raise exception 'SHIFT_CANCELLED' using errcode = 'P0001';
    end if;
    select x.* into e from public.employees x where x.id = s.employee_id;
  else
    select x.* into e from public.employees x where x.id = p_employee;
    if not found then
      raise exception 'EMPLOYEE_NOT_FOUND' using errcode = '23503';
    end if;
  end if;

  if v_id is null then
    v_break := coalesce(p_break, 0);
  else
    v_break := coalesce(p_break, s.break_minutes, 0);
  end if;
  if v_break < 0 or v_break > 1440
    or (p_closed is not null and v_break * 60 >= extract(epoch from p_closed - p_opened))
  then
    raise exception 'BREAK_INVALID' using errcode = '22023';
  end if;
  -- Bitta odam bir vaqtda ikki joyda ishlay olmaydi
  if exists (
    select 1 from public.shifts x
    where x.employee_id = e.id and x.id is distinct from v_id and x.status in ('open', 'closed')
      and x.opened_at < coalesce(p_closed, now()) and coalesce(x.closed_at, now()) > p_opened
  ) then
    raise exception 'SHIFT_OVERLAP' using errcode = '23P01';
  end if;
  if p_closed is null and exists (
    select 1 from public.shifts x where x.employee_id = e.id and x.status = 'open' and x.id is distinct from v_id
  ) then
    raise exception 'SHIFT_ALREADY_OPEN' using errcode = 'P0001';
  end if;

  perform set_config('app.shift_rpc', 'on', true);
  if v_id is null then
    insert into public.shifts (
      employee_id, status, opened_at, closed_at, break_minutes, post, created_by,
      open_source, opened_by, close_source, closed_by, fixed_at, fixed_by, fix_reason
    )
    values (
      e.id, case when p_closed is null then 'open' else 'closed' end::public.shift_status,
      p_opened, p_closed, v_break, private.default_post(e.position_key), auth.uid(),
      'manager', auth.uid(), case when p_closed is not null then 'manager' end,
      case when p_closed is not null then auth.uid() end, now(), auth.uid(), v_reason
    )
    returning id into v_id;
  else
    update public.shifts set
      status = case when p_closed is null then 'open' else 'closed' end::public.shift_status,
      opened_at = p_opened,
      closed_at = p_closed,
      break_minutes = v_break,
      break_started_at = case when p_closed is null then s.break_started_at end,
      open_source = case when p_opened is distinct from s.opened_at then 'manager' else s.open_source end,
      opened_by = case when p_opened is distinct from s.opened_at then auth.uid() else s.opened_by end,
      close_source = case
        when p_closed is null then null
        when p_closed is distinct from s.closed_at then 'manager'
        else s.close_source end,
      closed_by = case
        when p_closed is null then null
        when p_closed is distinct from s.closed_at then auth.uid()
        else s.closed_by end,
      fixed_at = now(),
      fixed_by = auth.uid(),
      fix_reason = v_reason
    where id = v_id;
  end if;
  perform set_config('app.shift_rpc', '', true);
  return v_id;
end;
$$;

-- Vaqti o'tib ketgan smenani tizim yopsa — "tizim yopdi" deb belgilanadi
select private.patch_function('private.auto_shift_close()',
  'set status = ''closed'', closed_at = greatest(s.scheduled_end, s.opened_at + interval ''1 second''),',
  'set status = ''closed'', close_source = ''auto'', closed_at = greatest(s.scheduled_end, s.opened_at + interval ''1 second''),');

-- "Mening ishim": o'z smenasi kartasida tanaffus tugmasi uchun
select private.patch_function('public.my_work()',
  '''scheduled_start'', s.scheduled_start, ''scheduled_end'', s.scheduled_end)',
  '''scheduled_start'', s.scheduled_start, ''scheduled_end'', s.scheduled_end, ''break_minutes'', s.break_minutes, ''break_started_at'', s.break_started_at)');

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Smenalar ro'yxati: davomat ma'lumoti bilan
-- ────────────────────────────────────────────────────────────────────────────

--   state: planned | late (hali kelmagan) | now | done | absent (kelmagan) | cancelled
--   hours — tanaffussiz; planned_hours — rejadagi uzunligi; overtime_hours — rejadan ortig'i
create or replace function private.shift_rows(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id, 'employee_id', s.employee_id, 'employee', e.full_name, 'position_key', e.position_key,
      'job_title', e.job_title, 'mine', coalesce(e.profile_id = auth.uid(), false),
      'status', s.status, 'post', s.post, 'template_id', s.template_id,
      'scheduled_start', s.scheduled_start, 'scheduled_end', s.scheduled_end,
      'opened_at', s.opened_at, 'closed_at', s.closed_at, 'notes', s.notes,
      'state', case
        when s.status = 'cancelled' then 'cancelled'
        when s.status = 'closed' then 'done'
        when s.status = 'open' then 'now'
        when s.scheduled_end <= now() then 'absent'
        when s.scheduled_start < now() - interval '15 minutes' then 'late'
        else 'planned'
      end,
      'late_minutes', case
        when s.opened_at > s.scheduled_start + interval '15 minutes'
          then floor(extract(epoch from s.opened_at - s.scheduled_start) / 60)
        when s.status = 'scheduled' and s.scheduled_start < now() - interval '15 minutes' and s.scheduled_end > now()
          then floor(extract(epoch from now() - s.scheduled_start) / 60)
      end,
      'early_minutes', case
        when s.closed_at < s.scheduled_end - interval '15 minutes'
          then floor(extract(epoch from s.scheduled_end - s.closed_at) / 60)
      end,
      'hours', private.shift_hours(s.opened_at, s.closed_at, s.break_minutes, s.break_started_at),
      'planned_hours', w.planned,
      'overtime_hours', case when s.status = 'closed' and w.planned is not null
        then greatest(0, private.shift_hours(s.opened_at, s.closed_at, s.break_minutes) - w.planned) end,
      'break_minutes', s.break_minutes,
      'break_started_at', s.break_started_at,
      'open_source', s.open_source,
      'close_source', s.close_source,
      'fixed_at', s.fixed_at,
      'fix_reason', s.fix_reason,
      'fixed_by', (select p.full_name from public.profiles p where p.id = s.fixed_by),
      'sales_count', x.n, 'sales_amount', x.amount,
      'income_amount', (select coalesce(sum(i.amount), 0) from public.income i where i.shift_id = s.id),
      'work', case when private.can('shifts', 'edit') or e.profile_id = auth.uid() then (
        select jsonb_agg(jsonb_build_object('activity', w2.activity, 'minutes', w2.minutes) order by w2.minutes desc)
        from (
          select l.activity, round(sum(extract(epoch from l.ended_at - l.started_at)) / 60) as minutes
          from public.work_logs l where l.shift_id = s.id and l.source = 'camera' group by l.activity
        ) w2
      ) end,
      'has_report', exists (select 1 from public.shift_reports r where r.shift_id = s.id)
    )
    order by coalesce(s.scheduled_start, s.opened_at), e.full_name
  ), '[]'::jsonb)
  from public.shifts s
  join public.employees e on e.id = s.employee_id
  cross join lateral (
    select case when s.scheduled_start is not null and s.scheduled_end is not null
      then round(extract(epoch from s.scheduled_end - s.scheduled_start)::numeric / 3600, 2) end as planned
  ) w
  cross join lateral (
    select count(*) as n, coalesce(sum(t.amount), 0) as amount
    from public.fuel_transactions t where t.shift_id = s.id
  ) x
  where coalesce(s.scheduled_start, s.opened_at, s.created_at) >= private.tashkent_day_start(p_from)
    and coalesce(s.scheduled_start, s.opened_at, s.created_at) < private.tashkent_day_start(p_to + 1)
    -- Kechagi tungi smena bugun ham davom etayotgan bo'lsa, u ham kerak
    or (s.status = 'open' and s.opened_at < private.tashkent_day_start(p_to + 1)
      and private.tashkent_date(now()) between p_from and p_to)
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Oylik: rejadan ortiq soat uchun ustama va bitta joyda hisob
-- ────────────────────────────────────────────────────────────────────────────

alter table data.pay_rates add column if not exists overtime_rate numeric(14, 2);
alter table data.pay_rates drop constraint if exists pay_rates_overtime_check;
alter table data.pay_rates add constraint pay_rates_overtime_check check (
  overtime_rate is null or overtime_rate between 0 and 10000000
);
comment on column data.pay_rates.overtime_rate is
  'Rejadan ortiq ishlangan har bir soat uchun qo''shimcha (so''m). Bo''sh — ustama yo''q';
create or replace view public.pay_rates with (security_invoker = true) as
  select * from data.pay_rates where branch_id = (select private.current_branch())
  with local check option;
alter view public.pay_rates alter column branch_id set default private.current_branch();

select private.patch_function('public.employee_save(uuid, jsonb, jsonb, text, jsonb)',
  'sales_percent = coalesce((p_rate ->> ''sales_percent'')::numeric, 0),',
  'sales_percent = coalesce((p_rate ->> ''sales_percent'')::numeric, 0), overtime_rate = nullif((p_rate ->> ''overtime_rate'')::numeric, 0),');
select private.patch_function('public.employee_save(uuid, jsonb, jsonb, text, jsonb)',
  'insert into public.pay_rates (employee_id, starts_on, kind, amount, sales_percent, note)',
  'insert into public.pay_rates (employee_id, starts_on, kind, amount, sales_percent, note, overtime_rate)');
select private.patch_function('public.employee_save(uuid, jsonb, jsonb, text, jsonb)',
  'coalesce((p_rate ->> ''sales_percent'')::numeric, 0), p_rate ->> ''note''',
  'coalesce((p_rate ->> ''sales_percent'')::numeric, 0), p_rate ->> ''note'', nullif((p_rate ->> ''overtime_rate'')::numeric, 0)');

-- Bitta xodimning yopilgan smenalari va har birining puli (o'sha kuni amal qilgan stavka bilan).
-- Oylik jadvali, batafsil oyna va tekshiruv shu bitta hisobdan oladi.
create or replace function private.pay_shift_rows(p_employee uuid, p_from date, p_to date)
returns table (
  shift_id uuid,
  day date,
  opened_at timestamptz,
  closed_at timestamptz,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  break_minutes integer,
  hours numeric,
  planned numeric,
  overtime numeric,
  kind text,
  amount numeric,
  overtime_rate numeric,
  pay numeric,
  overtime_pay numeric,
  late_minutes integer,
  early_minutes integer,
  fixed boolean,
  fix_reason text,
  open_source text,
  close_source text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, private.tashkent_date(s.opened_at), s.opened_at, s.closed_at,
    s.scheduled_start, s.scheduled_end, s.break_minutes, w.hours, w.planned, w.overtime,
    p.kind, p.amount, p.overtime_rate,
    round(case p.kind when 'shift' then p.amount when 'hour' then p.amount * w.hours else 0 end),
    round(w.overtime * coalesce(p.overtime_rate, 0)),
    case when s.opened_at > s.scheduled_start + interval '15 minutes'
      then floor(extract(epoch from s.opened_at - s.scheduled_start) / 60)::integer end,
    case when s.closed_at < s.scheduled_end - interval '15 minutes'
      then floor(extract(epoch from s.scheduled_end - s.closed_at) / 60)::integer end,
    s.fixed_at is not null, s.fix_reason, s.open_source, s.close_source
  from public.shifts s
  cross join lateral (
    select h.hours, h.planned,
      case when h.planned is null then 0 else greatest(0, h.hours - h.planned) end as overtime
    from (
      select private.shift_hours(s.opened_at, s.closed_at, s.break_minutes) as hours,
        case when s.scheduled_start is not null and s.scheduled_end is not null
          then round(extract(epoch from s.scheduled_end - s.scheduled_start)::numeric / 3600, 2) end as planned
    ) h
  ) w
  left join lateral (
    select x.kind, x.amount, x.overtime_rate from public.pay_rates x
    where x.employee_id = p_employee and x.starts_on <= private.tashkent_date(s.opened_at)
    order by x.starts_on desc limit 1
  ) p on true
  where s.employee_id = p_employee and s.status = 'closed' and s.opened_at is not null
    and s.opened_at >= private.tashkent_day_start(p_from) and s.opened_at < private.tashkent_day_start(p_to + 1)
  order by s.opened_at
$$;

-- Bitta xodimning bitta oydagi hisobi. Stavka oy o'rtasida o'zgarsa, har bir kun (smena, sotuv)
-- o'sha kuni amal qilgan stavka bilan hisoblanadi. "now" — bugungacha, "full" — oy oxirigacha.
create or replace function private.pay_month(p_employee uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
  r record;
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  v_today date := private.tashkent_date(now());
  v_first date;
  v_last date;
  v_month_full numeric;
  v_month_now numeric;
  v_shifts integer;
  v_hours numeric;
  v_late integer;
  v_shift_pay numeric;
  v_ot_hours numeric;
  v_ot_pay numeric;
  v_open integer;
  v_sales numeric;
  v_percent numeric;
  v_bonus numeric;
  v_allowance numeric;
  v_fine numeric;
  v_paid numeric;
  v_rest numeric;
begin
  select * into e from public.employees x where x.id = p_employee;
  if not found then
    return null;
  end if;
  v_first := greatest(v_from, coalesce(e.hired_on, v_from));
  v_last := least(v_to, coalesce(e.left_on, v_to));

  select coalesce(sum(p.amount), 0) / extract(day from v_to)::numeric,
    coalesce(sum(p.amount) filter (where d.day::date <= v_today), 0) / extract(day from v_to)::numeric
    into v_month_full, v_month_now
  from generate_series(v_first::timestamp, v_last::timestamp, interval '1 day') as d (day)
  cross join lateral (
    select x.kind, x.amount from public.pay_rates x
    where x.employee_id = p_employee and x.starts_on <= d.day::date
    order by x.starts_on desc limit 1
  ) p
  where p.kind = 'month';

  select count(*), coalesce(sum(x.hours), 0), count(*) filter (where x.late_minutes is not null),
    coalesce(sum(x.pay), 0), coalesce(sum(x.overtime), 0), coalesce(sum(x.overtime_pay), 0)
    into v_shifts, v_hours, v_late, v_shift_pay, v_ot_hours, v_ot_pay
  from private.pay_shift_rows(p_employee, v_from, v_to) x;

  -- Hali yopilmagan smena oylikka tushmaydi (ketgan vaqti yozilgach qo'shiladi)
  select count(*) into v_open from public.shifts s where s.employee_id = p_employee and s.status = 'open';

  select coalesce(sum(t.amount), 0), coalesce(sum(t.amount * coalesce(p.sales_percent, 0) / 100), 0)
    into v_sales, v_percent
  from public.fuel_transactions t
  left join lateral (
    select x.sales_percent from public.pay_rates x
    where x.employee_id = p_employee and x.starts_on <= private.tashkent_date(t.sold_at)
    order by x.starts_on desc limit 1
  ) p on true
  where t.employee_id = p_employee
    and t.sold_at >= private.tashkent_day_start(v_from) and t.sold_at < private.tashkent_day_start(v_to + 1);

  select coalesce(sum(i.amount) filter (where i.kind = 'bonus'), 0),
    coalesce(sum(i.amount) filter (where i.kind = 'allowance'), 0),
    coalesce(sum(i.amount) filter (where i.kind = 'fine'), 0)
    into v_bonus, v_allowance, v_fine
  from public.pay_items i where i.employee_id = p_employee and i.month = v_from;

  select coalesce(sum(x.amount), 0) into v_paid
  from public.expenses x
  join public.finance_categories c on c.id = x.category_id and c.code = 'salary'
  where x.employee_id = p_employee
    and coalesce(x.period_month, date_trunc('month', private.tashkent_date(x.spent_at))::date) = v_from;

  -- Oy oxirida amal qiladigan stavka
  select x.* into r from public.pay_rates x
  where x.employee_id = p_employee and x.starts_on <= v_to
  order by x.starts_on desc limit 1;

  v_rest := v_shift_pay + v_ot_pay + round(v_percent) + v_bonus + v_allowance - v_fine;
  return jsonb_build_object(
    'employee_id', p_employee, 'month', v_from,
    'rate', case when r.id is not null then jsonb_build_object(
      'kind', r.kind, 'amount', r.amount, 'sales_percent', r.sales_percent, 'starts_on', r.starts_on,
      'overtime_rate', r.overtime_rate) end,
    'shifts', v_shifts, 'hours', v_hours, 'late', v_late,
    'overtime_hours', v_ot_hours, 'overtime_pay', v_ot_pay, 'open_shifts', v_open,
    'month_now', round(v_month_now), 'month_full', round(v_month_full), 'shift_pay', v_shift_pay,
    'base_now', round(v_month_now) + v_shift_pay, 'base_full', round(v_month_full) + v_shift_pay,
    'sales', v_sales, 'percent', round(v_percent),
    'bonus', v_bonus, 'allowance', v_allowance, 'fine', v_fine,
    'total_now', round(v_month_now) + v_rest, 'total_full', round(v_month_full) + v_rest,
    'paid', v_paid, 'left_now', round(v_month_now) + v_rest - v_paid, 'left_full', round(v_month_full) + v_rest - v_paid
  );
end;
$$;

-- Bitta xodimning oyi kunma-kun: har bir smena (keldi, ketdi, tanaffus, soat, stavka, pul),
-- stavkalar tarixi, bonus/jarima va to'lovlar. "payroll" ruxsati yoki o'zi.
create or replace function public.payroll_detail(p_employee uuid, p_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.tashkent_date(now())))::date;
  v_to date;
  e record;
begin
  v_to := (v_month + interval '1 month')::date - 1;
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.* into e from public.employees x where x.id = p_employee;
  if not found then
    raise exception 'EMPLOYEE_NOT_FOUND' using errcode = '23503';
  end if;
  if not (private.can('payroll', 'view') or coalesce(e.profile_id = auth.uid(), false)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'month', v_month,
    'today', private.tashkent_date(now()),
    'employee_id', e.id,
    'full_name', e.full_name,
    'position_key', e.position_key,
    'job_title', e.job_title,
    'hired_on', e.hired_on,
    'left_on', e.left_on,
    'pay', private.pay_month(e.id, v_month),
    'rates', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'starts_on', r.starts_on, 'kind', r.kind,
        'amount', r.amount, 'sales_percent', r.sales_percent, 'overtime_rate', r.overtime_rate, 'note', r.note)
        order by r.starts_on desc)
      from public.pay_rates r where r.employee_id = e.id and r.starts_on <= v_to
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.opened_at)
      from private.pay_shift_rows(e.id, v_month, v_to) x
    ), '[]'::jsonb),
    'open', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'opened_at', s.opened_at,
        'hours', private.shift_hours(s.opened_at, null, s.break_minutes, s.break_started_at)))
      from public.shifts s where s.employee_id = e.id and s.status = 'open'
    ), '[]'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Tabel: oy bo'yicha xodim × kun
-- ────────────────────────────────────────────────────────────────────────────

-- Oy bo'yicha davomat jadvali. Smena boshlangan kunga yoziladi (tungi smena — boshlangan kuniga).
--   cells: {"1": {s: work|open|absent|plan, h: soat, p: rejadagi soat, late, early, fixed, n, id}}
-- "shifts / hammasi" yoki "payroll" ruxsati bo'lsa — hamma, aks holda — faqat o'zi.
create or replace function public.attendance_month(p_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.tashkent_date(now())))::date;
  v_to date;
  v_all boolean := private.can('shifts', 'all') or private.can('payroll', 'view');
begin
  v_to := (v_month + interval '1 month')::date - 1;
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'month', v_month,
    'today', private.tashkent_date(now()),
    'days', extract(day from v_to)::integer,
    'all', v_all,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'employee_id', e.id, 'full_name', e.full_name, 'position_key', e.position_key,
          'job_title', e.job_title, 'is_active', e.is_active,
          'mine', coalesce(e.profile_id = auth.uid(), false),
          'cells', coalesce(c.cells, '{}'::jsonb), 'totals', c.totals
        ) order by e.is_active desc, e.full_name)
      from public.employees e
      cross join lateral (
        with x as (
          select s.id, s.status, s.opened_at, s.fixed_at,
            private.tashkent_date(coalesce(s.opened_at, s.scheduled_start)) as day,
            case when s.opened_at is not null
              then private.shift_hours(s.opened_at, s.closed_at, s.break_minutes, s.break_started_at) end as hours,
            case when s.scheduled_start is not null and s.scheduled_end is not null
              then round(extract(epoch from s.scheduled_end - s.scheduled_start)::numeric / 3600, 2) end as planned,
            case when s.opened_at > s.scheduled_start + interval '15 minutes'
              then floor(extract(epoch from s.opened_at - s.scheduled_start) / 60)::integer end as late,
            case when s.closed_at < s.scheduled_end - interval '15 minutes'
              then floor(extract(epoch from s.scheduled_end - s.closed_at) / 60)::integer end as early,
            s.status = 'scheduled' and s.scheduled_end <= now() as absent,
            s.status = 'scheduled' and s.scheduled_end > now() as future
          from public.shifts s
          where s.employee_id = e.id and s.status <> 'cancelled'
            and coalesce(s.opened_at, s.scheduled_start) >= private.tashkent_day_start(v_month)
            and coalesce(s.opened_at, s.scheduled_start) < private.tashkent_day_start(v_to + 1)
        ), g as (
          select x.day, sum(x.hours) as hours, sum(x.planned) as planned,
            max(x.late) as late, max(x.early) as early,
            bool_or(x.status = 'open') as open, bool_or(x.absent) as absent, bool_or(x.future) as future,
            bool_or(x.opened_at is not null) as worked, bool_or(x.fixed_at is not null) as fixed,
            count(*) as n,
            (array_agg(x.id order by x.opened_at nulls last))[1] as first
          from x group by x.day
        )
        select jsonb_object_agg(extract(day from g.day)::integer::text, jsonb_strip_nulls(jsonb_build_object(
            's', case when g.open then 'open' when g.worked then 'work' when g.absent then 'absent'
              when g.future then 'plan' end,
            'h', g.hours, 'p', g.planned, 'late', g.late, 'early', g.early,
            'fixed', case when g.fixed then true end, 'n', g.n, 'id', g.first
          ))) as cells,
          jsonb_build_object(
            'days', count(*) filter (where g.worked),
            'hours', coalesce(sum(g.hours), 0),
            'planned', coalesce(sum(g.planned), 0),
            'late', count(*) filter (where g.late is not null),
            'late_minutes', coalesce(sum(g.late), 0),
            'early', count(*) filter (where g.early is not null),
            'absent', count(*) filter (where g.absent and not g.worked),
            'open', count(*) filter (where g.open)
          ) as totals
        from g
      ) c
      where (v_all or e.profile_id = auth.uid())
        and (e.hired_on is null or e.hired_on <= v_to)
        and (e.is_active or e.left_on >= v_month or c.cells is not null)
    ), '[]'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Tekshiruv: har bir smena va har bir xodim
-- ────────────────────────────────────────────────────────────────────────────

-- severity: critical (darhol), warn (tekshiring), info (bilib qo'ying).
-- Oylik bilan bog'liq tekshiruvlar (stavka, ortiqcha to'lov) — "payroll" ruxsati bo'lsa yoki o'zi.
create or replace function public.payroll_checks(p_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.tashkent_date(now())))::date;
  v_to date;
  v_all boolean := private.can('payroll', 'view') or private.can('shifts', 'all');
  v_pay boolean := private.can('payroll', 'view');
  v_start timestamptz;
  v_end timestamptz;
  v_items jsonb;
  v_counted jsonb;
begin
  v_to := (v_month + interval '1 month')::date - 1;
  v_start := private.tashkent_day_start(v_month);
  v_end := private.tashkent_day_start(v_to + 1);
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  with emp as (
    select e.id, e.full_name, e.profile_id, e.is_active from public.employees e
    where v_all or e.profile_id = auth.uid()
  ), sh as (
    select s.id, s.employee_id, s.status, s.opened_at, s.closed_at, s.scheduled_start, s.scheduled_end,
      s.break_minutes, s.fixed_at, s.fix_reason,
      private.tashkent_date(coalesce(s.opened_at, s.scheduled_start)) as day,
      private.shift_hours(s.opened_at, s.closed_at, s.break_minutes, s.break_started_at) as hours,
      case when s.scheduled_start is not null and s.scheduled_end is not null
        then round(extract(epoch from s.scheduled_end - s.scheduled_start)::numeric / 3600, 2) end as planned
    from public.shifts s join emp on emp.id = s.employee_id
    where s.status <> 'cancelled'
      and (
        (coalesce(s.opened_at, s.scheduled_start) >= v_start and coalesce(s.opened_at, s.scheduled_start) < v_end)
        -- O'tgan oydan qolib ketgan ochiq smena ham ko'rinsin
        or (s.status = 'open' and s.opened_at < v_end and v_to >= private.tashkent_date(now()))
      )
  ), issues as (
    -- Ketgan vaqti yozilmagan: 14 soatdan oshgan yoki reja tugaganiga 2 soat bo'lgan
    select sh.employee_id, 'open_long' as kind, 'critical' as severity, 1 as count,
      floor(extract(epoch from now() - sh.opened_at) / 60)::integer as minutes, null::numeric as amount,
      sh.id as shift_id, sh.day, null::jsonb as params
    from sh where sh.status = 'open'
      and (sh.opened_at < now() - interval '14 hours' or sh.scheduled_end < now() - interval '2 hours')
    union all
    -- Rejada bor edi, kelmadi
    select sh.employee_id, 'absent', 'warn', 1, null, null, sh.id, sh.day, null
    from sh where sh.status = 'scheduled' and sh.scheduled_end <= now()
    union all
    select sh.employee_id, 'long_shift', 'warn', 1, round(sh.hours * 60)::integer, null, sh.id, sh.day,
      jsonb_build_object('hours', sh.hours)
    from sh where sh.status = 'closed' and sh.hours > 16
    union all
    select sh.employee_id, 'short_shift', 'warn', 1, round(sh.hours * 60)::integer, null, sh.id, sh.day,
      jsonb_build_object('hours', sh.hours)
    from sh where sh.status = 'closed' and sh.hours < 0.5
    union all
    select sh.employee_id, 'break_long', 'info', 1, sh.break_minutes, null, sh.id, sh.day, null
    from sh where sh.break_minutes > 120
    union all
    -- Rahbar vaqtni tuzatgan: sababi bo'lsa — ma'lumot, sababsiz (admin paneldan) — tekshiring
    select sh.employee_id, case when sh.fix_reason is null then 'fixed_no_reason' else 'fixed' end,
      case when sh.fix_reason is null then 'warn' else 'info' end, 1, null, null, sh.id, sh.day,
      jsonb_build_object('reason', sh.fix_reason)
    from sh where sh.fixed_at is not null
    union all
    select sh.employee_id, 'late', 'info', count(*)::integer,
      sum(floor(extract(epoch from sh.opened_at - sh.scheduled_start) / 60))::integer, null,
      (array_agg(sh.id order by sh.opened_at))[1], min(sh.day), null
    from sh where sh.opened_at > sh.scheduled_start + interval '15 minutes'
    group by sh.employee_id
    union all
    select sh.employee_id, 'early', 'info', count(*)::integer,
      sum(floor(extract(epoch from sh.scheduled_end - sh.closed_at) / 60))::integer, null,
      (array_agg(sh.id order by sh.opened_at))[1], min(sh.day), null
    from sh where sh.closed_at < sh.scheduled_end - interval '15 minutes'
    group by sh.employee_id
    union all
    select sh.employee_id, 'unplanned', 'info', count(*)::integer, null, null,
      (array_agg(sh.id order by sh.opened_at))[1], min(sh.day), null
    from sh where sh.opened_at is not null and sh.scheduled_start is null
    group by sh.employee_id
    union all
    -- Haftasiga 60 soatdan ko'p
    select w.employee_id, 'week_hours', 'info', 1, round(w.hours * 60)::integer, null, null, w.week,
      jsonb_build_object('hours', w.hours, 'week', w.week)
    from (
      select sh.employee_id, sh.day - (extract(isodow from sh.day)::integer - 1) as week, sum(sh.hours) as hours
      from sh where sh.status = 'closed' group by 1, 2
    ) w where w.hours > 60
    union all
    -- Kamera smena paytida ish joyida hech kimni ko'rmagan vaqt (45 daqiqadan ko'p)
    select sh.employee_id, 'camera_absent', 'info', 1, c.minutes, null, sh.id, sh.day, null
    from sh
    cross join lateral (
      select round(sum(extract(epoch from l.ended_at - l.started_at)) / 60)::integer as minutes
      from public.work_logs l
      where l.shift_id = sh.id and l.source = 'camera' and l.activity = 'absent'
    ) c
    where c.minutes > 45
    union all
    -- Xodim nomidan sotuv bor, lekin o'sha paytda uning smenasi yo'q
    select t.employee_id, 'sales_no_shift', 'warn', count(*)::integer, null, sum(t.amount), null,
      min(private.tashkent_date(t.sold_at)), null
    from public.fuel_transactions t join emp on emp.id = t.employee_id
    where t.sold_at >= v_start and t.sold_at < v_end
      and not exists (
        select 1 from public.shifts s
        where s.employee_id = t.employee_id and s.status in ('open', 'closed')
          and t.sold_at >= s.opened_at - interval '15 minutes'
          and t.sold_at <= coalesce(s.closed_at, now()) + interval '15 minutes'
      )
    group by t.employee_id
    union all
    -- Stavka yo'q: ishlagan, lekin oylik hisoblanmaydi
    select emp.id, 'no_rate', 'warn', 1, null, null, null, null, null
    from emp
    where (v_pay or emp.profile_id = auth.uid())
      and (emp.is_active or exists (select 1 from sh where sh.employee_id = emp.id and sh.opened_at is not null))
      and not exists (select 1 from public.pay_rates r where r.employee_id = emp.id and r.starts_on <= v_to)
    union all
    -- Oylikdan ko'p to'langan
    select p.employee_id, 'overpaid', 'warn', 1, null, p.paid - p.total, null, null, null
    from (
      select emp.id as employee_id, (m ->> 'paid')::numeric as paid, (m ->> 'total_full')::numeric as total
      from emp
      cross join lateral (select private.pay_month(emp.id, v_month) as m) x
      where (v_pay or emp.profile_id = auth.uid())
        and exists (
          select 1 from public.expenses x2
          join public.finance_categories c on c.id = x2.category_id and c.code = 'salary'
          where x2.employee_id = emp.id
            and coalesce(x2.period_month, date_trunc('month', private.tashkent_date(x2.spent_at))::date) = v_month
        )
    ) p where p.paid > p.total
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'employee_id', i.employee_id, 'full_name', emp.full_name, 'kind', i.kind, 'severity', i.severity,
      'count', i.count, 'minutes', i.minutes, 'amount', i.amount, 'shift_id', i.shift_id, 'day', i.day,
      'params', i.params
    ) order by case i.severity when 'critical' then 0 when 'warn' then 1 else 2 end, emp.full_name, i.day), '[]'::jsonb)
    into v_items
  from issues i join emp on emp.id = i.employee_id;

  select jsonb_build_object(
      'employees', (select count(*) from public.employees e
        where (v_all or e.profile_id = auth.uid()) and e.is_active),
      'shifts', (select count(*) from public.shifts s
        join public.employees e on e.id = s.employee_id and (v_all or e.profile_id = auth.uid())
        where s.status <> 'cancelled'
          and coalesce(s.opened_at, s.scheduled_start) >= v_start
          and coalesce(s.opened_at, s.scheduled_start) < v_end)
    )
    into v_counted;

  return jsonb_build_object(
    'month', v_month,
    'today', private.tashkent_date(now()),
    'all', v_all,
    'checked', v_counted,
    'counts', jsonb_build_object(
      'critical', (select count(*) from jsonb_array_elements(v_items) x where x ->> 'severity' = 'critical'),
      'warn', (select count(*) from jsonb_array_elements(v_items) x where x ->> 'severity' = 'warn'),
      'info', (select count(*) from jsonb_array_elements(v_items) x where x ->> 'severity' = 'info')
    ),
    'items', v_items
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. AI xulosasi: ismsiz ma'lumot, saqlanadigan javob
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.payroll_ai_reports (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch() references public.branches (id) on delete cascade,
  month date not null,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  -- AI ko'rgan kodlar: {"X1": "<xodim id>"} — saytda ismga qaytariladi
  codes jsonb not null default '{}'::jsonb,
  model text check (model is null or char_length(model) <= 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table data.payroll_ai_reports is 'AI yozgan oylik va davomat xulosalari (ismsiz kodlar bilan)';
create index if not exists payroll_ai_reports_month_idx
  on data.payroll_ai_reports (branch_id, month, created_at desc);
alter table data.payroll_ai_reports enable row level security;
revoke all on data.payroll_ai_reports from public, anon, authenticated;
drop policy if exists payroll_ai_reports_only_branch on data.payroll_ai_reports;
create policy payroll_ai_reports_only_branch on data.payroll_ai_reports as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
insert into private.branch_tables (name, on_branch_delete) values ('payroll_ai_reports', 'cascade')
  on conflict (name) do nothing;

-- Oyda hisobga tushadigan xodimlar va ularning ismsiz kodi (har safar bir xil tartib)
create or replace function private.payroll_people(p_month date)
returns table (employee_id uuid, code text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, 'X' || row_number() over (order by e.id)
  from public.employees e
  where (e.hired_on is null or e.hired_on < (p_month + interval '1 month')::date)
    and (
      e.is_active or e.left_on >= p_month
      or exists (
        select 1 from public.shifts s
        where s.employee_id = e.id and s.opened_at >= private.tashkent_day_start(p_month)
          and s.opened_at < private.tashkent_day_start((p_month + interval '1 month')::date)
      )
    )
$$;

-- AI uchun: raqamlar, tabel va tekshiruv — ism, telefon, sabab matnlarisiz
create or replace function public.payroll_ai_context(p_month date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.tashkent_date(now())))::date;
  v_att jsonb;
  v_checks jsonb;
begin
  if not private.can('payroll', 'view') or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.ai_take('payroll', 10) then
    raise exception 'AI_TASK_LIMIT' using errcode = 'P0001';
  end if;
  v_att := public.attendance_month(v_month);
  v_checks := public.payroll_checks(v_month);
  return jsonb_build_object(
    'month', v_month,
    'today', private.tashkent_date(now()),
    'days_in_month', v_att -> 'days',
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
          'code', p.code,
          'position', e.position_key,
          'active', e.is_active,
          'rate', m -> 'rate',
          'shifts', m -> 'shifts', 'hours', m -> 'hours', 'overtime_hours', m -> 'overtime_hours',
          'open_shifts', m -> 'open_shifts', 'late', m -> 'late',
          'attendance', (select r -> 'totals' from jsonb_array_elements(v_att -> 'rows') r
            where (r ->> 'employee_id')::uuid = e.id),
          'sales', m -> 'sales', 'sales_percent_pay', m -> 'percent',
          'bonus', m -> 'bonus', 'allowance', m -> 'allowance', 'fine', m -> 'fine',
          'overtime_pay', m -> 'overtime_pay',
          'total_now', m -> 'total_now', 'total_full', m -> 'total_full',
          'paid', m -> 'paid', 'left_full', m -> 'left_full'
        ) order by p.code)
      from private.payroll_people(v_month) p
      join public.employees e on e.id = p.employee_id
      cross join lateral (select private.pay_month(e.id, v_month) as m) x
    ), '[]'::jsonb),
    'checks', coalesce((
      select jsonb_agg(jsonb_build_object(
          'code', p.code, 'kind', c ->> 'kind', 'severity', c ->> 'severity', 'count', c -> 'count',
          'minutes', c -> 'minutes', 'amount', c -> 'amount', 'day', c -> 'day',
          'hours', c #> '{params,hours}'
        ))
      from jsonb_array_elements(v_checks -> 'items') c
      join private.payroll_people(v_month) p on p.employee_id = (c ->> 'employee_id')::uuid
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.payroll_ai_save(p_month date, p_content jsonb, p_model text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.tashkent_date(now())))::date;
  v_id uuid;
begin
  if not private.can('payroll', 'view') or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_content) is distinct from 'object' or length(p_content::text) > 60000 then
    raise exception 'AI_CONTENT_INVALID' using errcode = '22023';
  end if;
  insert into data.payroll_ai_reports (month, content, codes, model, created_by)
  values (
    v_month, p_content,
    coalesce((select jsonb_object_agg(p.code, p.employee_id) from private.payroll_people(v_month) p), '{}'::jsonb),
    left(p_model, 100), auth.uid()
  )
  returning id into v_id;
  -- Har bir oy uchun oxirgi 5 tasi qoladi
  delete from data.payroll_ai_reports r
  where r.branch_id = private.current_branch() and r.month = v_month
    and r.id not in (
      select x.id from data.payroll_ai_reports x
      where x.branch_id = private.current_branch() and x.month = v_month
      order by x.created_at desc limit 5
    );
  return v_id;
end;
$$;

-- Oxirgi AI xulosasi: kodlar ismga qaytariladi
create or replace function public.payroll_ai_last(p_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.tashkent_date(now())))::date;
  r record;
begin
  if not private.can('payroll', 'view') or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.* into r from data.payroll_ai_reports x
  where x.branch_id = private.current_branch() and x.month = v_month
  order by x.created_at desc limit 1;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'id', r.id, 'month', r.month, 'content', r.content, 'model', r.model, 'created_at', r.created_at,
    'people', coalesce((
      select jsonb_object_agg(c.key, jsonb_build_object('employee_id', e.id, 'full_name', e.full_name))
      from jsonb_each_text(r.codes) c
      join public.employees e on e.id = c.value::uuid
    ), '{}'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.shift_hours(timestamptz, timestamptz, integer, timestamptz) from public, anon, authenticated;
revoke all on function private.guard_shift_times() from public, anon, authenticated;
revoke all on function private.pay_shift_rows(uuid, date, date) from public, anon, authenticated;
revoke all on function private.payroll_people(date) from public, anon, authenticated;
revoke all on function public.shift_break(uuid, boolean) from public, anon;
revoke all on function public.shift_fix(uuid, timestamptz, timestamptz, integer, text, uuid) from public, anon;
revoke all on function public.payroll_detail(uuid, date) from public, anon;
revoke all on function public.attendance_month(date) from public, anon;
revoke all on function public.payroll_checks(date) from public, anon;
revoke all on function public.payroll_ai_context(date) from public, anon;
revoke all on function public.payroll_ai_save(date, jsonb, text) from public, anon;
revoke all on function public.payroll_ai_last(date) from public, anon;
grant execute on function public.shift_break(uuid, boolean), public.shift_fix(uuid, timestamptz, timestamptz, integer, text, uuid),
  public.payroll_detail(uuid, date), public.attendance_month(date), public.payroll_checks(date),
  public.payroll_ai_context(date), public.payroll_ai_save(date, jsonb, text), public.payroll_ai_last(date)
  to authenticated, service_role;

drop function if exists private.patch_function(text, text, text);

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
