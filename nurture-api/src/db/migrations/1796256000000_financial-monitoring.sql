-- Up Migration
CREATE TABLE care_budgets (
  id UUID PRIMARY KEY,
  circle_id INT NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  category TEXT CHECK (category IN ('medication','appointment','insurance','utilities','other')),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL CHECK (ends_on >= starts_on),
  limit_cents INT NOT NULL CHECK (limit_cents BETWEEN 0 AND 100000000),
  version INT NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  request_body JSONB NOT NULL
);
CREATE INDEX care_budgets_circle_idx ON care_budgets(circle_id, ends_on DESC);
ALTER TABLE expenses ADD COLUMN medication_id INT,
  ADD COLUMN refill_size TEXT CHECK (refill_size IS NULL OR length(btrim(refill_size)) BETWEEN 1 AND 80),
  ADD COLUMN recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  ADD CONSTRAINT expenses_medication_fk FOREIGN KEY (circle_id, medication_id)
    REFERENCES medications(circle_id, id) ON DELETE SET NULL (medication_id);

-- Down Migration
ALTER TABLE expenses DROP CONSTRAINT expenses_medication_fk,
  DROP COLUMN medication_id, DROP COLUMN refill_size, DROP COLUMN recorded_at;
DROP TABLE care_budgets;
