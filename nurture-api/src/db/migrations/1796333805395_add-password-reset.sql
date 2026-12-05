-- Up Migration
ALTER TABLE users
  ADD COLUMN reset_token_hash TEXT,
  ADD COLUMN reset_token_expires_at TIMESTAMPTZ;
CREATE INDEX idx_users_reset_token_hash ON users(reset_token_hash);

-- Down Migration
DROP INDEX idx_users_reset_token_hash;
ALTER TABLE users
  DROP COLUMN reset_token_expires_at,
  DROP COLUMN reset_token_hash;