-- Optional photos of a vehicle: one per side (front, back, right, left). Files live on the server's disk under
-- <STORAGE_DIR>/vehicles/<vehicle id>/<uuid>.<ext>; this table is the index. Admins see all vehicles' photos,
-- a unit manager only those of vehicles in their own unit.
create table vehicle_photos (
  vehicle_id uuid not null references vehicles (id) on delete cascade,
  side text not null check (side in ('front', 'back', 'right', 'left')),
  path text not null unique check (path like 'vehicles/%'),
  size integer not null check (size between 1 and 10485760),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  created_at timestamptz not null default now(),
  primary key (vehicle_id, side)
);

alter table vehicle_photos enable row level security;
create policy admin_all on vehicle_photos for all to authenticated using ((select is_admin())) with check ((select is_admin()));
create policy unit_all on vehicle_photos for all to authenticated
  using ((select my_station()) is not null and in_my_station(vehicle_id))
  with check ((select my_station()) is not null and in_my_station(vehicle_id));
revoke all on vehicle_photos from anon, public;
grant select, insert, update, delete on vehicle_photos to authenticated;
