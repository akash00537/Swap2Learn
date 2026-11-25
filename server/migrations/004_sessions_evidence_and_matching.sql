CREATE INDEX IF NOT EXISTS idx_user_skills_offered_skill_user
  ON user_skills_offered(skill_id, user_id);
CREATE INDEX IF NOT EXISTS idx_user_skills_wanted_skill_user
  ON user_skills_wanted(skill_id, user_id);
CREATE INDEX IF NOT EXISTS idx_user_availability_user_day_time
  ON user_availability(user_id, day_type, start_time, end_time);

CREATE TABLE IF NOT EXISTS skill_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offered_skill_id UUID NOT NULL REFERENCES user_skills_offered(id) ON DELETE CASCADE,
  evidence_type VARCHAR(20) NOT NULL CHECK (evidence_type IN ('portfolio','github','certificate','project','demo')),
  evidence_url VARCHAR(1000) NOT NULL,
  note VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_skill_evidence_offered_skill
  ON skill_evidence(offered_skill_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_request_id UUID NOT NULL REFERENCES match_requests(id) ON DELETE CASCADE,
  proposed_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  time_zone VARCHAR(80) NOT NULL,
  duration_minutes SMALLINT NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240),
  learning_goal VARCHAR(1000) NOT NULL,
  agenda VARCHAR(2000) NOT NULL,
  meeting_url VARCHAR(1000),
  status VARCHAR(20) NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed','confirmed','completed','cancelled','disputed')),
  requester_completed BOOLEAN NOT NULL DEFAULT FALSE,
  addressee_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_one_active_per_request
  ON sessions(match_request_id)
  WHERE status IN ('proposed','confirmed');
CREATE INDEX IF NOT EXISTS idx_sessions_start_status
  ON sessions(starts_at, status);
CREATE INDEX IF NOT EXISTS idx_sessions_request
  ON sessions(match_request_id, created_at DESC);

ALTER TABLE ratings
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES sessions(id) ON DELETE CASCADE;
DROP INDEX IF EXISTS idx_ratings_request_rater;
CREATE UNIQUE INDEX IF NOT EXISTS idx_ratings_session_rater
  ON ratings(session_id, rater_id)
  WHERE session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS session_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feedback_type VARCHAR(24) NOT NULL CHECK (feedback_type IN ('learner_to_teacher','teacher_to_learner')),
  teaching_clarity SMALLINT CHECK (teaching_clarity BETWEEN 1 AND 5),
  skill_accuracy SMALLINT CHECK (skill_accuracy BETWEEN 1 AND 5),
  goal_achievement SMALLINT CHECK (goal_achievement BETWEEN 1 AND 5),
  participation SMALLINT CHECK (participation BETWEEN 1 AND 5),
  reliability SMALLINT CHECK (reliability BETWEEN 1 AND 5),
  attendance SMALLINT CHECK (attendance BETWEEN 1 AND 5),
  communication SMALLINT CHECK (communication BETWEEN 1 AND 5),
  satisfaction SMALLINT NOT NULL CHECK (satisfaction BETWEEN 1 AND 5),
  review VARCHAR(1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id, reviewer_id, feedback_type),
  CHECK (reviewer_id <> reviewee_id)
);
CREATE INDEX IF NOT EXISTS idx_session_feedback_reviewee
  ON session_feedback(reviewee_id, created_at DESC);
