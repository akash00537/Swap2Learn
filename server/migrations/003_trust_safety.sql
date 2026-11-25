ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_number
  ON users(phone_number)
  WHERE phone_number IS NOT NULL;

ALTER TABLE signup_verifications
  ADD COLUMN IF NOT EXISTS phone_number VARCHAR(20);

ALTER TABLE match_requests
  DROP CONSTRAINT IF EXISTS match_requests_status_check,
  ADD COLUMN IF NOT EXISTS requester_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS addressee_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT match_requests_status_check
    CHECK (status IN ('pending','accepted','rejected','cancelled','completed'));

CREATE INDEX IF NOT EXISTS idx_match_requests_requester_created
  ON match_requests(requester_id, created_at DESC);

ALTER TABLE ratings
  ADD COLUMN IF NOT EXISTS match_request_id UUID REFERENCES match_requests(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ratings_request_rater
  ON ratings(match_request_id, rater_id)
  WHERE match_request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason VARCHAR(1000) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (reporter_id <> reported_user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_reports_pending_pair
  ON user_reports(reporter_id, reported_user_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked
  ON user_blocks(blocked_id, blocker_id);
