-- First and last names are stored separately, and customers and contractors may
-- have a business name. "name" stays as what is shown: the database works it out,
-- so it always matches the parts. Logins copy the parts of their person.

ALTER TABLE users
  ADD COLUMN first_name    text CHECK (length(btrim(first_name)) BETWEEN 1 AND 200),
  ADD COLUMN last_name     text CHECK (length(btrim(last_name)) BETWEEN 1 AND 200),
  ADD COLUMN business_name text CHECK (length(btrim(business_name)) BETWEEN 1 AND 200);
ALTER TABLE employees
  ADD COLUMN first_name    text CHECK (length(btrim(first_name)) BETWEEN 1 AND 200),
  ADD COLUMN last_name     text CHECK (length(btrim(last_name)) BETWEEN 1 AND 200);
ALTER TABLE customers
  ADD COLUMN first_name    text CHECK (length(btrim(first_name)) BETWEEN 1 AND 200),
  ADD COLUMN last_name     text CHECK (length(btrim(last_name)) BETWEEN 1 AND 200),
  ADD COLUMN business_name text CHECK (length(btrim(business_name)) BETWEEN 1 AND 200);
ALTER TABLE contractors
  ADD COLUMN first_name    text CHECK (length(btrim(first_name)) BETWEEN 1 AND 200),
  ADD COLUMN last_name     text CHECK (length(btrim(last_name)) BETWEEN 1 AND 200),
  ADD COLUMN business_name text CHECK (length(btrim(business_name)) BETWEEN 1 AND 200);

-- Existing names. The last word becomes the last name; a single word is a first name.
UPDATE employees SET
  first_name = COALESCE(substring(btrim(name) FROM '^(.*\S)\s+\S+$'), btrim(name)),
  last_name  = substring(btrim(name) FROM '\s(\S+)$');

UPDATE users SET
  first_name = COALESCE(substring(btrim(name) FROM '^(.*\S)\s+\S+$'), btrim(name)),
  last_name  = substring(btrim(name) FROM '\s(\S+)$');

-- Contractors are taken to be businesses.
UPDATE contractors SET business_name = btrim(name);

-- Customers are taken to be people, unless the name has a digit, an ampersand,
-- four or more words, or a word that businesses use.
UPDATE customers SET business_name = btrim(name)
 WHERE name ~ '[0-9&]'
    OR btrim(name) ~ '^\S+(\s+\S+){3,}$'
    OR name ~* '\m(llc|inc|ltd|corp|co|company|hoa|cafe|restaurant|bakery|hotel|church|school|clinic|dental|salon|shop|store|market|apartments|properties|management|services|group|associates|partners)\M';
UPDATE customers SET
  first_name = COALESCE(substring(btrim(name) FROM '^(.*\S)\s+\S+$'), btrim(name)),
  last_name  = substring(btrim(name) FROM '\s(\S+)$')
 WHERE business_name IS NULL;

UPDATE users u SET first_name = p.first_name, last_name = p.last_name, business_name = p.business_name
  FROM (SELECT company_id, user_id, first_name, last_name, business_name FROM customers
        UNION ALL
        SELECT company_id, user_id, first_name, last_name, business_name FROM contractors) p
 WHERE u.company_id = p.company_id AND u.id = p.user_id;

ALTER TABLE users       DROP COLUMN name;
ALTER TABLE employees   DROP COLUMN name;
ALTER TABLE customers   DROP COLUMN name;
ALTER TABLE contractors DROP COLUMN name;

ALTER TABLE employees ALTER COLUMN first_name SET NOT NULL;
ALTER TABLE users       ADD CHECK (first_name IS NOT NULL OR business_name IS NOT NULL);
ALTER TABLE customers   ADD CHECK (first_name IS NOT NULL OR business_name IS NOT NULL);
ALTER TABLE contractors ADD CHECK (first_name IS NOT NULL OR business_name IS NOT NULL);

ALTER TABLE users ADD COLUMN name text NOT NULL
  GENERATED ALWAYS AS (COALESCE(business_name, first_name || COALESCE(' ' || last_name, ''))) STORED;
ALTER TABLE employees ADD COLUMN name text NOT NULL
  GENERATED ALWAYS AS (first_name || COALESCE(' ' || last_name, '')) STORED;
ALTER TABLE customers ADD COLUMN name text NOT NULL
  GENERATED ALWAYS AS (COALESCE(business_name, first_name || COALESCE(' ' || last_name, ''))) STORED;
ALTER TABLE contractors ADD COLUMN name text NOT NULL
  GENERATED ALWAYS AS (COALESCE(business_name, first_name || COALESCE(' ' || last_name, ''))) STORED;
