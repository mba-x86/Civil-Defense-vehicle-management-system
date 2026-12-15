-- Audit trail (audit INT-14): a row deleted by a cascade keeps the vehicle it belonged to.
-- When a letter is deleted, its scans are removed by the cascade BEFORE the letter's own audit entry is written, so looking the
-- vehicle up through the (already deleted) letter gave NULL. The vehicle is now taken from the parent's earlier audit entries.
-- Past entries are not touched: the log is append-only.

create or replace function audit_row() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  src jsonb := coalesce(n, o);
  oc jsonb; nc jsonb; act text := lower(tg_op); vid uuid;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, o -> k), jsonb_object_agg(k, n -> k) into oc, nc
      from jsonb_object_keys(n) k where (o -> k) is distinct from (n -> k) and k <> 'updated_at';
    if nc is null then return null; end if;          -- only housekeeping changed: nothing to record
    if tg_table_name = 'vehicles' then
      if o ->> 'archived_at' is null and n ->> 'archived_at' is not null then act := 'archive';
      elsif o ->> 'archived_at' is not null and n ->> 'archived_at' is null then act := 'unarchive'; end if;
    end if;
    o := oc; n := nc;
  end if;
  vid := case tg_table_name
    when 'vehicles' then (src ->> 'id')::uuid
    when 'letters' then (src ->> 'vehicle_id')::uuid
    when 'maintenance_orders' then (src ->> 'vehicle_id')::uuid
    when 'vehicle_photos' then (src ->> 'vehicle_id')::uuid
    when 'maintenance_stage_notes' then coalesce(
      (select vehicle_id from maintenance_orders where id = (src ->> 'order_id')::uuid),
      (select a.vehicle_id from audit_log a where a.entity = 'maintenance_orders' and a.entity_id = src ->> 'order_id' and a.vehicle_id is not null order by a.id desc limit 1))
    when 'letter_files' then coalesce(
      (select vehicle_id from letters where id = (src ->> 'letter_id')::uuid),
      (select a.vehicle_id from audit_log a where a.entity = 'letters' and a.entity_id = src ->> 'letter_id' and a.vehicle_id is not null order by a.id desc limit 1))
  end;
  perform audit_write(act, tg_table_name, src ->> 'id',
    coalesce(src ->> 'code', src ->> 'name', src ->> 'subject', left(src ->> 'description', 80), left(src ->> 'note', 80), src ->> 'path'),
    vid, o, n);
  return null;
end $$;
revoke execute on function audit_row() from public, anon, authenticated;

-- Looking a letter or order up by id in the log.
create index audit_log_entity_row_idx on audit_log (entity, entity_id, id desc);
