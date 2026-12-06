-- Up Migration
ALTER TABLE expenses ADD COLUMN version INT NOT NULL DEFAULT 1 CHECK (version > 0);
-- Retain only identity, never deleted budget details, to prevent retry resurrection.
CREATE TABLE retired_budget_ids (
  id UUID PRIMARY KEY,
  circle_id INT NOT NULL REFERENCES circles(id) ON DELETE CASCADE
);

-- Down Migration
DROP TABLE retired_budget_ids;
ALTER TABLE expenses DROP COLUMN version;
