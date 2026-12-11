-- Deleting a vehicle is available again (Dec 2026), next to archiving.
-- The guards of migration 0016 stay: a vehicle with an open maintenance order cannot be deleted, and a unit manager cannot delete a
-- vehicle that has letters or maintenance history (those records are admin-only and would vanish without the manager seeing them).
-- Every deleted row (the vehicle and everything that goes with it) is kept, with who and when, in the audit trail (0018).
grant delete on vehicles to authenticated;
