const express = require('express');
const { pool } = require('../config/db');
const auth = require('../middleware/auth');
const router = express.Router();

router.get('/', auth, async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      return res.status(400).json({ error: 'Page must be positive; limit must be between 1 and 50' });
    }
    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset) || offset > 100000) {
      return res.status(400).json({ error: 'Page is too far ahead; narrow your search and try again' });
    }

    const result = await pool.query(
      `WITH mine_offer AS (
         SELECT skill_id, proficiency_level FROM user_skills_offered WHERE user_id=$1
       ), mine_want AS (
         SELECT skill_id, desired_level FROM user_skills_wanted WHERE user_id=$1
       ), candidates AS (
         SELECT u.id, u.username, p.full_name, p.university, p.profile_picture
         FROM users u
         JOIN user_profiles p ON p.user_id=u.id
         WHERE u.is_active AND u.id<>$1
           AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id=$1 AND b.blocked_id=u.id)
           AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id=u.id AND b.blocked_id=$1)
           AND (
             EXISTS (SELECT 1 FROM user_skills_offered o JOIN mine_want w ON w.skill_id=o.skill_id WHERE o.user_id=u.id)
             OR EXISTS (SELECT 1 FROM user_skills_wanted w JOIN mine_offer o ON o.skill_id=w.skill_id WHERE w.user_id=u.id)
           )
       ), candidate_metrics AS (
         SELECT c.*,
           (SELECT o.skill_id FROM user_skills_offered o JOIN mine_want w ON w.skill_id=o.skill_id
            WHERE o.user_id=c.id ORDER BY o.skill_id LIMIT 1) AS offered_skill_id,
           (SELECT s.name FROM user_skills_offered o
            JOIN mine_want w ON w.skill_id=o.skill_id JOIN skills s ON s.id=o.skill_id
            WHERE o.user_id=c.id ORDER BY o.skill_id LIMIT 1) AS offered_skill_name,
           (SELECT o.proficiency_level FROM user_skills_offered o JOIN mine_want w ON w.skill_id=o.skill_id
            WHERE o.user_id=c.id ORDER BY o.skill_id LIMIT 1) AS offered_skill_level,
           (SELECT w.skill_id FROM user_skills_wanted w JOIN mine_offer o ON o.skill_id=w.skill_id
            WHERE w.user_id=c.id ORDER BY w.skill_id LIMIT 1) AS wanted_skill_id,
           (SELECT s.name FROM user_skills_wanted w
            JOIN mine_offer o ON o.skill_id=w.skill_id JOIN skills s ON s.id=w.skill_id
            WHERE w.user_id=c.id ORDER BY w.skill_id LIMIT 1) AS wanted_skill_name,
           (SELECT w.desired_level FROM user_skills_wanted w JOIN mine_offer o ON o.skill_id=w.skill_id
            WHERE w.user_id=c.id ORDER BY w.skill_id LIMIT 1) AS wanted_skill_level,
           COALESCE((SELECT AVG(stars)::numeric(3,2) FROM ratings WHERE ratee_id=c.id),0) AS avg_rating,
           (SELECT COUNT(*)::int FROM user_availability a
            JOIN user_availability b ON b.user_id=$1
              AND (a.day_type=b.day_type OR a.day_type='Both' OR b.day_type='Both')
              AND (a.start_time IS NULL OR b.start_time IS NULL
                OR (a.start_time < b.end_time AND b.start_time < a.end_time))
            WHERE a.user_id=c.id) AS avail_overlap,
           (SELECT AVG(pair_score)
            FROM (
              SELECT CASE
                WHEN CASE mine.proficiency_level WHEN 'Beginner' THEN 1 WHEN 'Intermediate' THEN 2 ELSE 3 END
                   > CASE wanted.desired_level WHEN 'Beginner' THEN 1 WHEN 'Intermediate' THEN 2 ELSE 3 END THEN 10
                WHEN mine.proficiency_level=wanted.desired_level THEN 6 ELSE 2 END AS pair_score
              FROM user_skills_offered mine
              JOIN user_skills_wanted wanted ON wanted.skill_id=mine.skill_id AND wanted.user_id=c.id
              WHERE mine.user_id=$1
              UNION ALL
              SELECT CASE
                WHEN CASE offered.proficiency_level WHEN 'Beginner' THEN 1 WHEN 'Intermediate' THEN 2 ELSE 3 END
                   > CASE mine_wanted.desired_level WHEN 'Beginner' THEN 1 WHEN 'Intermediate' THEN 2 ELSE 3 END THEN 10
                WHEN offered.proficiency_level=mine_wanted.desired_level THEN 6 ELSE 2 END AS pair_score
              FROM user_skills_offered offered
              JOIN mine_want mine_wanted ON mine_wanted.skill_id=offered.skill_id
              WHERE offered.user_id=c.id
            ) proficiency_pairs) AS average_proficiency_score,
           (SELECT COUNT(*)::int FROM sessions s
            WHERE s.status='completed' AND (s.teacher_id=c.id OR s.learner_id=c.id)) AS completed_session_count,
           (SELECT COUNT(*)::int FROM skill_evidence se
            JOIN user_skills_offered uso ON uso.id=se.offered_skill_id
            WHERE uso.user_id=c.id) AS evidence_count,
           EXISTS (SELECT 1 FROM user_skills_wanted w JOIN mine_offer o ON o.skill_id=w.skill_id WHERE w.user_id=c.id) AS has_teach,
           EXISTS (SELECT 1 FROM user_skills_offered o JOIN mine_want w ON w.skill_id=o.skill_id WHERE o.user_id=c.id) AS has_learn,
           ((SELECT COUNT(*) FROM user_skills_wanted w JOIN mine_offer o ON o.skill_id=w.skill_id WHERE w.user_id=c.id) +
            (SELECT COUNT(*) FROM user_skills_offered o JOIN mine_want w ON w.skill_id=o.skill_id WHERE o.user_id=c.id))::int AS total_pairs
         FROM candidates c
       ), scored AS (
         SELECT m.*,
           LEAST(
             CASE WHEN m.has_teach AND m.has_learn THEN 40 ELSE 20 END
             + LEAST(GREATEST(m.total_pairs-1,0)*5,20)
             + CASE WHEN m.average_proficiency_score IS NULL THEN 0
                ELSE ROUND(((m.average_proficiency_score-2)/8.0)*10)::int END
             + CASE WHEN m.avail_overlap>=2 THEN 15 WHEN m.avail_overlap=1 THEN 10 ELSE 0 END
             + CASE WHEN m.avg_rating>=4.5 THEN 5 WHEN m.avg_rating>=3.5 THEN 3 WHEN m.avg_rating>=2.5 THEN 1 ELSE 0 END
             + LEAST(m.completed_session_count*2,10),
             100
           )::int AS score,
           CASE WHEN m.has_teach AND m.has_learn THEN 'bidirectional'
             WHEN m.has_teach THEN 'they_teach' ELSE 'i_teach' END AS exchange_type
         FROM candidate_metrics m
       )
       SELECT scored.*, COUNT(*) OVER()::int AS total_count
       FROM scored
       ORDER BY score DESC, username ASC, id ASC
       LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );
    const total = Number(result.rows[0]?.total_count || 0);
    res.json({
      results: result.rows.map(({ total_count, ...match }) => match),
      page,
      limit,
      total,
      hasMore: offset + result.rowCount < total
    });
  } catch (error) {
    next(error);
  }
});
router.post('/request', auth, async (req, res, next) => {
  try {
    const { addressee_id, offered_skill_id, wanted_skill_id } = req.body || {};
    const offeredSkillId = offered_skill_id == null ? null : Number(offered_skill_id);
    const wantedSkillId = wanted_skill_id == null ? null : Number(wanted_skill_id);
    if (!addressee_id || addressee_id === req.user.id) {
      return res.status(400).json({ error: 'Choose another user to send a request' });
    }
    if ((offeredSkillId !== null && (!Number.isInteger(offeredSkillId) || offeredSkillId < 1))
      || (wantedSkillId !== null && (!Number.isInteger(wantedSkillId) || wantedSkillId < 1))) {
      return res.status(400).json({ error: 'Choose valid matched skills' });
    }
    const hasSkillRequest = Boolean(offeredSkillId || wantedSkillId);

    const target = await pool.query('SELECT 1 FROM users WHERE id=$1 AND is_active=true', [addressee_id]);
    if (!target.rowCount) return res.status(404).json({ error: 'User not found' });

    if (offeredSkillId) {
      const matchedOffer = await pool.query(
        `SELECT 1 FROM user_skills_offered offered
         JOIN user_skills_wanted wanted ON wanted.skill_id=offered.skill_id AND wanted.user_id=$1
         WHERE offered.user_id=$2 AND offered.skill_id=$3`,
        [req.user.id, addressee_id, offeredSkillId]
      );
      if (!matchedOffer.rowCount) return res.status(400).json({ error: 'The selected offered skill is no longer a match' });
    }
    if (wantedSkillId) {
      const matchedWant = await pool.query(
        `SELECT 1 FROM user_skills_offered offered
         JOIN user_skills_wanted wanted ON wanted.skill_id=offered.skill_id AND wanted.user_id=$2
         WHERE offered.user_id=$1 AND offered.skill_id=$3`,
        [req.user.id, addressee_id, wantedSkillId]
      );
      if (!matchedWant.rowCount) return res.status(400).json({ error: 'The selected wanted skill is no longer a match' });
    }

    const blocked = await pool.query(
      `SELECT 1 FROM user_blocks
       WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)
       LIMIT 1`,
      [req.user.id, addressee_id]
    );
    if (blocked.rowCount) return res.status(403).json({ error: 'This connection is unavailable' });

    const profile = await pool.query(
      `SELECT (
        COALESCE(NULLIF(TRIM(p.full_name), ''), '') <> ''
        AND COALESCE(NULLIF(TRIM(p.bio), ''), '') <> ''
        AND EXISTS (SELECT 1 FROM user_skills_offered WHERE user_id=$1)
        AND EXISTS (SELECT 1 FROM user_skills_wanted WHERE user_id=$1)
      ) AS complete
       FROM user_profiles p WHERE p.user_id=$1`,
      [req.user.id]
    );

    if (!profile.rows[0]?.complete) {
      const dailyCount = await pool.query(
        `SELECT COUNT(*)::int AS count FROM match_requests
         WHERE requester_id=$1 AND created_at >= date_trunc('day', NOW())`,
        [req.user.id]
      );
      if (dailyCount.rows[0].count >= 3) {
        return res.status(429).json({ error: 'Incomplete profiles can send up to 3 requests per day. Complete your bio and add skills for more.' });
      }
    }

    const existing = await pool.query(
      `SELECT 1 FROM match_requests
       WHERE status IN ('pending','accepted')
         AND ((requester_id=$1 AND addressee_id=$2)
           OR (requester_id=$2 AND addressee_id=$1))
         AND ($3=FALSE OR status='pending'
           OR offered_skill_id IS NOT NULL OR wanted_skill_id IS NOT NULL)`,
      [req.user.id, addressee_id, hasSkillRequest]
    );
    if (existing.rowCount) return res.status(409).json({ error: 'You already have an active request with this user' });

    const result = await pool.query(
      `INSERT INTO match_requests(requester_id,addressee_id,offered_skill_id,wanted_skill_id)
       VALUES($1,$2,$3,$4) RETURNING *`,
      [req.user.id, addressee_id, offeredSkillId, wantedSkillId]
    );
    await pool.query(
      `INSERT INTO notifications(user_id,type,title,body)
       VALUES($1,'match_request',$2,$3)`,
      [
        addressee_id,
        hasSkillRequest ? 'New learning request' : 'New connection request',
        hasSkillRequest
          ? 'Someone wants to exchange skills with you on Swap2Learn'
          : 'Someone wants to connect with you on Swap2Learn'
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});
module.exports=router;
