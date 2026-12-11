-- Vehicle photos are back to four fixed views (front, back, right, left), one photo per view (Dec 2026).
-- Photos already stored without a view (from the free-gallery period) are given views in the order they were added; a vehicle's
-- fifth and later photos keep their row and file (nothing is deleted) but have no view, so they are not shown.
alter table vehicle_photos add column side text check (side in ('front', 'back', 'right', 'left'));

update vehicle_photos p set side = (array['front', 'back', 'right', 'left'])[n.rn]
from (select id, row_number() over (partition by vehicle_id order by created_at, id) as rn from vehicle_photos) n
where p.id = n.id and n.rn <= 4;

create unique index vehicle_photos_side_uq on vehicle_photos (vehicle_id, side) where side is not null;
