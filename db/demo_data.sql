-- OPTIONAL demo vehicles (dates relative to today) to preview the dashboard. Run after seed.sql.
insert into vehicles (code, plate, make, model, year, type_id, station_id, status, insurance_expiry, license_expiry, next_service_date)
select 'CD-' || lpad((100 + g)::text, 4, '0'), '9' || lpad((1000 + g * 7)::text, 5, '0'),
  (array['Mercedes','Volvo','Isuzu','Ford','MAN'])[1 + g % 5], 'Model ' || g, 2008 + g % 14,
  (select id from vehicle_types order by name offset g % 6 limit 1),
  (select id from stations order by name offset g % 7 limit 1),
  'ready',
  current_date + ((g * 37) % 220 - 25),
  current_date + ((g * 53) % 300 - 10),
  current_date + ((g * 29) % 120 - 15)
from generate_series(1, 12) g
on conflict do nothing;
