-- A contractor is a person who may have a business name, so the person's name is
-- the one shown. Contractors stored with only a business name keep showing that
-- until someone fills in the person. Customers still show the business name first.

ALTER TABLE contractors DROP COLUMN name;
ALTER TABLE contractors ADD COLUMN name text NOT NULL
  GENERATED ALWAYS AS (COALESCE(first_name || COALESCE(' ' || last_name, ''), business_name)) STORED;

ALTER TABLE users DROP COLUMN name;
ALTER TABLE users ADD COLUMN name text NOT NULL
  GENERATED ALWAYS AS (
    CASE WHEN role = 'customer'
      THEN COALESCE(business_name, first_name || COALESCE(' ' || last_name, ''))
      ELSE COALESCE(first_name || COALESCE(' ' || last_name, ''), business_name)
    END
  ) STORED;
