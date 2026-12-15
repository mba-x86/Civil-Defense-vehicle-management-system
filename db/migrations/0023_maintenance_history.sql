-- Maintenance history and safer transitions (audit INT-02, INT-06, INT-07, INT-08, INT-09).
--   1. Every stage change, finish and reopen is recorded with its time and actor (maintenance_stage_events), automatically.
--   2. An order remembers the vehicle's status before it went to the workshop; deleting an order entered by mistake restores it
--      (it used to make every vehicle «ready and running», even one that was out of service).
--   3. Only a vehicle's LATEST order can be reopened (reopening an older one made the two orders overlap).
--   4. A work order can be deleted only while open and never finished before; finished work is history.
--   5. The letter linked to an order always belongs to the order's vehicle (now that it can be changed after the order is opened).

-- ═══ 1. Stage history ═══
create table maintenance_stage_events (
  id bigserial primary key,
  order_id uuid not null references maintenance_orders (id) on delete cascade,
  event text not null check (event in ('start', 'stage', 'finish', 'reopen')),
  stage smallint not null check (stage between 1 and 5),
  at timestamptz not null default now(),
  actor text                                -- e-mail of who did it; null for events reconstructed from older data
);
create index maintenance_stage_events_order_idx on maintenance_stage_events (order_id, id);

alter table maintenance_stage_events enable row level security;
create policy admin_read on maintenance_stage_events for select to authenticated using ((select is_admin()));
revoke all on maintenance_stage_events from anon, public, authenticated;
grant select on maintenance_stage_events to authenticated;          -- written only by the trigger below
revoke all on sequence maintenance_stage_events_id_seq from anon, public, authenticated;

create function orders_stage_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare e text; who text := nullif((select auth.jwt()) ->> 'email', '');
begin
  if tg_op = 'INSERT' then e := 'start';
  elsif old.finished_at is null and new.finished_at is not null then e := 'finish';
  elsif old.finished_at is not null and new.finished_at is null then e := 'reopen';
  elsif new.stage is distinct from old.stage then e := 'stage';
  else return null;
  end if;
  insert into maintenance_stage_events (order_id, event, stage, actor) values (new.id, e, new.stage, coalesce(who, 'system'));
  return null;
end $$;
revoke execute on function orders_stage_event() from public, anon, authenticated;
create trigger orders_stage_event after insert or update of stage, finished_at on maintenance_orders
  for each row execute function orders_stage_event();

-- Existing orders: what is known for sure (opened at stage 1, finished at finished_at). Intermediate stages were never stored.
insert into maintenance_stage_events (order_id, event, stage, at, actor)
select id, 'start', 1, started_at, null from maintenance_orders;
insert into maintenance_stage_events (order_id, event, stage, at, actor)
select id, 'finish', 5, finished_at, null from maintenance_orders where finished_at is not null;

-- ═══ 2. Status before maintenance ═══
alter table maintenance_orders add column prior_status vehicle_status check (prior_status is null or prior_status <> 'maintenance');

create or replace function start_maintenance(
  p_vehicle uuid, p_kind maintenance_kind, p_priority maintenance_priority,
  p_description text, p_workshop text, p_expected date,
  p_running boolean default false, p_letter uuid default null
) returns uuid language plpgsql set search_path = public as $$
declare v_id uuid; v_status vehicle_status;
begin
  select status into v_status from vehicles where id = p_vehicle for update;
  if not found then raise exception 'vehicle_not_found' using errcode = 'P0002'; end if;
  if p_letter is not null and not exists (select 1 from letters where id = p_letter and vehicle_id = p_vehicle) then
    raise exception 'letter_mismatch' using errcode = 'P0002';
  end if;
  insert into maintenance_orders (vehicle_id, kind, priority, description, workshop, expected_date, running, letter_id, prior_status)
    values (p_vehicle, p_kind, p_priority, p_description, p_workshop, p_expected, p_running, p_letter,
            case when v_status = 'maintenance' then null else v_status end)
    returning id into v_id;
  update vehicles set status = 'maintenance', is_running = p_running where id = p_vehicle;
  return v_id;
end $$;

-- ═══ 3 + 4. Deleting an order entered by mistake ═══
create or replace function cancel_maintenance(p_order uuid) returns void
language plpgsql set search_path = public as $$
declare v_vehicle uuid; v_open boolean; v_prior vehicle_status;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select vehicle_id into v_vehicle from maintenance_orders where id = p_order;
  if v_vehicle is null then raise exception 'order_not_found' using errcode = 'P0002'; end if;
  perform 1 from vehicles where id = v_vehicle for update;
  select finished_at is null, prior_status into v_open, v_prior from maintenance_orders where id = p_order for update;
  if v_open is null then raise exception 'order_not_found' using errcode = 'P0002'; end if;
  if not v_open or exists (select 1 from maintenance_stage_events where order_id = p_order and event = 'finish') then
    raise exception 'order_has_history' using errcode = '23514';
  end if;
  delete from maintenance_orders where id = p_order;
  if not exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and finished_at is null) then
    -- Back to what the vehicle was before; orders opened before this migration do not know it and keep the old behaviour (ready).
    update vehicles set status = coalesce(v_prior, 'ready'), is_running = (coalesce(v_prior, 'ready') = 'ready')
      where id = v_vehicle and status = 'maintenance';
  end if;
end $$;

create or replace function reopen_maintenance(p_order uuid)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid; v_running boolean; v_started timestamptz;
begin
  select vehicle_id into v_vehicle from maintenance_orders where id = p_order;
  if v_vehicle is null then raise exception 'order_not_finished' using errcode = 'P0002'; end if;
  perform 1 from vehicles where id = v_vehicle for update;
  select running, started_at into v_running, v_started from maintenance_orders where id = p_order and finished_at is not null;
  if not found then raise exception 'order_not_finished' using errcode = 'P0002'; end if;
  if exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and finished_at is null) then
    raise exception 'vehicle_already_in_maintenance' using errcode = '23505';
  end if;
  if exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and id <> p_order and started_at > v_started) then
    raise exception 'not_latest_order' using errcode = '23514';
  end if;
  update maintenance_orders set finished_at = null, stage = 4 where id = p_order;
  update vehicles set status = 'maintenance', is_running = v_running where id = v_vehicle;
end $$;

-- ═══ 5. The linked letter belongs to the order's vehicle ═══
create function orders_letter_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.letter_id is not null and not exists (select 1 from letters where id = new.letter_id and vehicle_id = new.vehicle_id) then
    raise exception 'letter_mismatch' using errcode = 'P0002';
  end if;
  return new;
end $$;
revoke execute on function orders_letter_guard() from public, anon, authenticated;
create trigger orders_letter_guard before insert or update of letter_id, vehicle_id on maintenance_orders
  for each row execute function orders_letter_guard();
