-- Starter reference data (editable from the app). Safe to run once.
insert into vehicle_types (name) values
  ('سيارة إطفاء'), ('مركبة إنقاذ'), ('سلّم هيدروليكي'),
  ('سيارة إسعاف'), ('صهريج مياه'), ('قيادة وإدارة')
on conflict do nothing;

insert into stations (name, governorate) values
  ('مركز الخليل', 'الخليل'), ('مركز نابلس', 'نابلس'), ('مركز رام الله والبيرة', 'رام الله والبيرة'),
  ('مركز جنين', 'جنين'), ('مركز بيت لحم', 'بيت لحم'), ('مركز طولكرم', 'طولكرم'), ('مركز أريحا', 'أريحا')
on conflict do nothing;
