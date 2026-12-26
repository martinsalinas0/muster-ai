-- 0005_admin_role
-- An admin is an employee trusted with money and with deleting records. Their
-- employee record stays, so they can still be assigned to jobs.

ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('owner', 'admin', 'employee', 'contractor', 'customer'));
