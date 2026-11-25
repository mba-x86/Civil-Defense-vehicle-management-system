-- Workshop directory: a workshop chosen for maintenance always has a phone number and an address.
create table workshops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  phone text not null check (char_length(btrim(phone)) between 6 and 30),
  address text not null check (char_length(btrim(address)) between 3 and 200),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create unique index workshops_name_key on workshops (lower(btrim(name)));
alter table maintenance_orders add column workshop_id uuid references workshops (id) on delete set null;
create index maintenance_orders_workshop_idx on maintenance_orders (workshop_id) where workshop_id is not null;

alter table workshops enable row level security;
create policy admin_all on workshops for all to authenticated using ((select is_admin())) with check ((select is_admin()));
-- Unit managers pick from the shared directory and may register a new workshop while sending a vehicle.
create policy unit_read on workshops for select to authenticated using ((select my_station()) is not null);
create policy unit_add on workshops for insert to authenticated with check ((select my_station()) is not null);
revoke all on workshops from anon, public;
grant select, insert, update, delete on workshops to authenticated;
