-- Letters are outgoing (صادر, awaiting a reply) or incoming (وارد, simply received).
alter table letters add column direction text not null default 'out' check (direction in ('out', 'in'));
alter table letters drop constraint replied_has_date;
alter table letters add constraint replied_has_date check (status <> 'replied' or reply_date is not null);
alter table letters add constraint direction_matches_status check ((direction = 'in') = (status = 'received'));
create index letters_direction_idx on letters (direction, letter_date desc);

-- Notes belong to the maintenance stage they were written in (several per stage).
create table maintenance_stage_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references maintenance_orders (id) on delete cascade,
  stage smallint not null check (stage between 1 and 5),
  note text not null check (char_length(btrim(note)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index stage_notes_order_idx on maintenance_stage_notes (order_id, stage, created_at);
alter table maintenance_stage_notes enable row level security;
create policy admin_all on maintenance_stage_notes for all to authenticated using ((select is_admin())) with check ((select is_admin()));
revoke all on maintenance_stage_notes from anon, public;
grant select, insert, update, delete on maintenance_stage_notes to authenticated;
