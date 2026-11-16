-- Unit managers see only their unit's vehicles and the statistics derived from them.
-- Letters, maintenance orders and the workshop directory are reserved to the system admin.
drop policy unit_all on letters;
drop policy unit_all on letter_files;
drop policy unit_read on maintenance_orders;
drop policy unit_read on maintenance_stage_notes;
drop policy unit_read on workshops;
drop policy unit_add on workshops;
drop policy letters_unit_rw on storage.objects;
drop policy letters_unit_ins on storage.objects;
drop policy letters_unit_del on storage.objects;
