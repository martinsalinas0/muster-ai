-- 0014_photos
-- A photo belongs either to a customer's profile, which the customer never
-- sees, or to one job. The pictures are in Cloudflare R2 under
-- <company_id>/<id>.jpg. The uploader's name is copied, as on job notes.

CREATE TABLE photos (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  customer_id          uuid,
  job_id               uuid,
  visible_to_customer  boolean NOT NULL DEFAULT false,
  caption              text CHECK (length(caption) <= 300),
  uploaded_by_user_id  uuid,
  uploaded_by_name     text NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  CHECK (num_nonnulls(customer_id, job_id) = 1),
  -- A profile photo can never be shared with the customer.
  CHECK (job_id IS NOT NULL OR NOT visible_to_customer),
  FOREIGN KEY (company_id, customer_id) REFERENCES customers (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, uploaded_by_user_id)
    REFERENCES users (company_id, id) ON DELETE SET NULL (uploaded_by_user_id)
);

CREATE INDEX photos_company_customer_idx ON photos (company_id, customer_id, created_at, id);
CREATE INDEX photos_company_job_idx ON photos (company_id, job_id, created_at, id);
CREATE INDEX photos_company_uploader_idx ON photos (company_id, uploaded_by_user_id);

CREATE TRIGGER photos_set_updated_at BEFORE UPDATE ON photos
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Profile photos that an owner or admin shows to the people working on a job.
CREATE TABLE job_profile_photos (
  company_id  uuid NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  job_id      uuid NOT NULL,
  photo_id    uuid NOT NULL,
  PRIMARY KEY (company_id, job_id, photo_id),
  FOREIGN KEY (company_id, job_id) REFERENCES jobs (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, photo_id) REFERENCES photos (company_id, id) ON DELETE CASCADE
);

CREATE INDEX job_profile_photos_company_photo_idx ON job_profile_photos (company_id, photo_id);
