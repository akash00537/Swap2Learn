CREATE TABLE IF NOT EXISTS session_reminders (
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_type VARCHAR(8) NOT NULL CHECK (reminder_type IN ('24h','1h')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (session_id, user_id, reminder_type)
);

CREATE INDEX IF NOT EXISTS idx_sessions_confirmed_start
  ON sessions(starts_at)
  WHERE status='confirmed';
