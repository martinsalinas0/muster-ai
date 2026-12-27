-- 0031_company_request_plan
-- Which plan a company asked about. Only a wish: nothing is charged or limited by it.

ALTER TABLE company_requests
  ADD COLUMN plan text CHECK (plan IN ('personal', 'pro', 'enterprise'));
