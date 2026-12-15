-- An archived vehicle is read-only WITH its whole history (docs/DECISIONS.md §1). Migration 0018 only blocked new rows and
-- photo changes; its letters, letter scans, work orders and stage notes could still be edited or deleted (audit INT-04).
--
-- Every direct change to those records of an archived vehicle is refused here. Changes made by the database itself are not:
-- the cascade of deleting an archived vehicle (allowed, §1), ON DELETE SET NULL of a deleted workshop, and the reply-status
-- trigger run as nested triggers (pg_trigger_depth() > 1), and in a vehicle-delete cascade the vehicle row is already gone.

create function archived_vehicle_of(p_table text, p_row jsonb) returns uuid
language sql stable security definer set search_path = public as $$
  select v.id from vehicles v
  where v.archived_at is not null and v.id = case p_table
    when 'letters' then (p_row ->> 'vehicle_id')::uuid
    when 'maintenance_orders' then (p_row ->> 'vehicle_id')::uuid
    when 'letter_files' then (select l.vehicle_id from letters l where l.id = (p_row ->> 'letter_id')::uuid)
    when 'maintenance_stage_notes' then (select o.vehicle_id from maintenance_orders o where o.id = (p_row ->> 'order_id')::uuid)
  end
$$;

create function freeze_archived_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return coalesce(new, old); end if;   -- cascades and other triggers, see above
  if tg_op in ('UPDATE', 'DELETE') and archived_vehicle_of(tg_table_name, to_jsonb(old)) is not null then
    raise exception 'vehicle_archived' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' and archived_vehicle_of(tg_table_name, to_jsonb(new)) is not null then
    raise exception 'vehicle_archived' using errcode = '23514';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function archived_vehicle_of(text, jsonb), freeze_archived_history() from public, anon, authenticated;

create trigger letters_archive_freeze before update or delete on letters
  for each row execute function freeze_archived_history();
create trigger letter_files_archive_freeze before insert or update or delete on letter_files
  for each row execute function freeze_archived_history();
create trigger orders_archive_freeze before update or delete on maintenance_orders
  for each row execute function freeze_archived_history();
create trigger stage_notes_archive_freeze before insert or update or delete on maintenance_stage_notes
  for each row execute function freeze_archived_history();
