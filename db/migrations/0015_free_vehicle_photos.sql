-- Vehicle photos are a free list per vehicle (no front/back/right/left sides): give each photo its own id.
alter table vehicle_photos drop constraint vehicle_photos_pkey;
alter table vehicle_photos drop column side;
alter table vehicle_photos add column id uuid not null default gen_random_uuid() primary key;
create index vehicle_photos_vehicle_idx on vehicle_photos (vehicle_id, created_at);
