-- A reply to an outgoing letter is itself an incoming letter, linked through letters.reply_to.
-- An incoming letter may also stand alone (reply_to is null).
alter table letters add column reply_to uuid references letters (id) on delete set null;
create index letters_reply_to_idx on letters (reply_to) where reply_to is not null;

-- Convert existing reply data (date, number, note, scans) into linked incoming letters.
with moved as (
  select gen_random_uuid() as new_id, l.* from letters l where l.direction = 'out' and l.status = 'replied'
), ins as (
  insert into letters (id, vehicle_id, direction, number, subject, recipient, letter_date, status, notes, reply_to)
  select new_id, vehicle_id, 'in', reply_number, left('رد على: ' || subject, 200), recipient, reply_date, 'received', reply_note, id from moved
  returning id, reply_to
)
update letter_files f set letter_id = ins.id, kind = 'letter' from ins where f.letter_id = ins.reply_to and f.kind = 'reply';

alter table letters drop constraint incoming_has_no_reply, drop constraint replied_has_date;
alter table letters drop column reply_date, drop column reply_number, drop column reply_note;
alter table letters add constraint reply_only_incoming check (reply_to is null or direction = 'in');
alter table letter_files drop constraint letter_files_kind_check;
alter table letter_files add constraint letter_files_kind_check check (kind = 'letter');

create function letters_reply_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.reply_to is not null and not exists (
    select 1 from letters p where p.id = new.reply_to and p.direction = 'out' and p.vehicle_id = new.vehicle_id
  ) then
    raise exception 'invalid_reply_target' using errcode = 'P0002';
  end if;
  return new;
end $$;
create trigger letters_reply_guard before insert or update of reply_to, vehicle_id, direction on letters
  for each row execute function letters_reply_guard();

-- An outgoing letter is «replied» exactly while at least one incoming letter answers it.
create function letters_sync_reply_status() returns trigger language plpgsql set search_path = public as $$
declare p uuid;
begin
  for p in
    select distinct x from unnest(array[
      case when tg_op <> 'INSERT' then old.reply_to end,
      case when tg_op <> 'DELETE' then new.reply_to end
    ]) x where x is not null
  loop
    update letters set status = (case when exists (select 1 from letters c where c.reply_to = p) then 'replied' else 'pending' end)::letter_status
      where id = p and direction = 'out';
  end loop;
  return null;
end $$;
create trigger letters_sync_reply_status after insert or update of reply_to or delete on letters
  for each row execute function letters_sync_reply_status();
revoke execute on function letters_reply_guard(), letters_sync_reply_status() from anon, public, authenticated;
