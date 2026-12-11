-- Starter reference data (editable from the app). Safe to run once.
insert into vehicle_types (name) values
  ('سيارة إطفاء'), ('مركبة إنقاذ'), ('سلّم هيدروليكي'),
  ('سيارة إسعاف'), ('صهريج مياه'), ('قيادة وإدارة')
on conflict do nothing;

insert into stations (name, governorate) values
  ('وحدة دعم وإسناد الجنوب', 'الجنوب'), ('وحدة دعم وإسناد الوسط', 'الوسط'), ('وحدة دعم وإسناد الشمال', 'الشمال')
on conflict do nothing;
