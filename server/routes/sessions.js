const express = require('express');
const { pool } = require('../config/db');
const auth = require('../middleware/auth');
const router = express.Router();

function validateSchedule(body) {
  const startsAt = new Date(body?.starts_at);
  const duration = Number(body?.duration_minutes);
  const timeZone = typeof body?.time_zone === 'string' ? body.time_zone.trim() : '';
  const learningGoal = typeof body?.learning_goal === 'string' ? body.learning_goal.trim() : '';
  const agenda = typeof body?.agenda === 'string' ? body.agenda.trim() : '';
  const meetingUrl = typeof body?.meeting_url === 'string' ? body.meeting_url.trim() : '';

  if (Number.isNaN(startsAt.valueOf()) || startsAt.valueOf() < Date.now() + 5 * 60 * 1000) {
    return { error: 'Choose a session time at least five minutes in the future' };
  }
  if (!Number.isInteger(duration) || duration < 15 || duration > 240) {
    return { error: 'Session duration must be between 15 and 240 minutes' };
  }
  if (timeZone.length > 80) return { error: 'Invalid time zone' };
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(startsAt);
  } catch {
    return { error: 'Choose a valid time zone' };
  }
  if (learningGoal.length < 5 || learningGoal.length > 1000) {
    return { error: 'Learning goal must be between 5 and 1000 characters' };
  }
  if (agenda.length < 5 || agenda.length > 2000) {
    return { error: 'Agenda must be between 5 and 2000 characters' };
  }
  if (meetingUrl) {
    try {
      const parsed = new URL(meetingUrl);
      if (parsed.protocol !== 'https:' || meetingUrl.length > 1000) throw new Error();
    } catch {
      return { error: 'Meeting link must be a valid HTTPS URL' };
    }
  }
  return { startsAt, duration, timeZone, learningGoal, agenda, meetingUrl: meetingUrl || null };
}

async function notify(userId, title, body) {
  await pool.query(
    `INSERT INTO notifications(user_id,type,title,body)
     VALUES($1,'session_update',$2,$3)`,
    [userId, title, body]
  );
}

router.get('/', auth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT s.*, mr.requester_id, mr.addressee_id,
        ru.username AS requester_username, au.username AS addressee_username,
        teacher.username AS teacher_username, learner.username AS learner_username,
        sk.name AS skill_name,
        (SELECT sf.feedback_type FROM session_feedback sf
         WHERE sf.session_id=s.id AND sf.reviewer_id=$1 LIMIT 1) AS my_feedback,
        COALESCE((SELECT json_agg(json_build_object(
          'reviewer_id', sf.reviewer_id,
          'feedback_type', sf.feedback_type,
          'teaching_clarity', sf.teaching_clarity,
          'skill_accuracy', sf.skill_accuracy,
          'goal_achievement', sf.goal_achievement,
          'participation', sf.participation,
          'reliability', sf.reliability,
          'attendance', sf.attendance,
          'communication', sf.communication,
          'satisfaction', sf.satisfaction,
          'review', sf.review
        ) ORDER BY sf.created_at)
        FROM session_feedback sf WHERE sf.session_id=s.id
          AND (SELECT COUNT(*) FROM session_feedback all_feedback WHERE all_feedback.session_id=s.id)=2), '[]'::json) AS feedback,
        (SELECT AVG(stars)::numeric(3,2) FROM ratings r WHERE r.session_id=s.id) AS average_rating
       FROM sessions s
       JOIN match_requests mr ON mr.id=s.match_request_id
       JOIN users ru ON ru.id=mr.requester_id
       JOIN users au ON au.id=mr.addressee_id
       JOIN users teacher ON teacher.id=s.teacher_id
       JOIN users learner ON learner.id=s.learner_id
       JOIN skills sk ON sk.id=s.skill_id
       WHERE (mr.requester_id=$1 OR mr.addressee_id=$1)
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id=$1 AND b.blocked_id=CASE WHEN mr.requester_id=$1 THEN mr.addressee_id ELSE mr.requester_id END)
              OR (b.blocked_id=$1 AND b.blocker_id=CASE WHEN mr.requester_id=$1 THEN mr.addressee_id ELSE mr.requester_id END)
         )
       ORDER BY s.starts_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.post('/', auth, async (req, res, next) => {
  try {
    const requestId = typeof req.body?.match_request_id === 'string' ? req.body.match_request_id : '';
    const direction = req.body?.direction;
    if (!requestId || !['addressee_teaches', 'requester_teaches'].includes(direction)) {
      return res.status(400).json({ error: 'Choose an accepted request and who will teach the session skill' });
    }
    const schedule = validateSchedule(req.body);
    if (schedule.error) return res.status(400).json({ error: schedule.error });

    const requestResult = await pool.query(
      `SELECT requester_id, addressee_id, offered_skill_id, wanted_skill_id
       FROM match_requests WHERE id=$1 AND status='accepted'
         AND (requester_id=$2 OR addressee_id=$2)`,
      [requestId, req.user.id]
    );
    if (!requestResult.rowCount) return res.status(404).json({ error: 'Accepted match not found' });
    const match = requestResult.rows[0];
    const teacherId = direction === 'addressee_teaches' ? match.addressee_id : match.requester_id;
    const learnerId = direction === 'addressee_teaches' ? match.requester_id : match.addressee_id;
    const skillId = direction === 'addressee_teaches' ? match.offered_skill_id : match.wanted_skill_id;
    if (!skillId) return res.status(400).json({ error: 'That skill direction is not part of this match' });

    const result = await pool.query(
      `INSERT INTO sessions(match_request_id,proposed_by,starts_at,time_zone,duration_minutes,
        learning_goal,agenda,meeting_url,skill_id,teacher_id,learner_id)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [requestId, req.user.id, schedule.startsAt, schedule.timeZone, schedule.duration,
        schedule.learningGoal, schedule.agenda, schedule.meetingUrl, skillId, teacherId, learnerId]
    );
    const otherUserId = match.requester_id === req.user.id ? match.addressee_id : match.requester_id;
    await notify(otherUserId, 'New session proposal', 'A match proposed a time and learning plan.');
    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'This match already has an active session proposal' });
    next(error);
  }
});

router.put('/:id/respond', auth, async (req, res, next) => {
  try {
    const action = req.body?.action;
    if (!['accept', 'decline', 'cancel', 'reschedule', 'dispute'].includes(action)) {
      return res.status(400).json({ error: 'Choose accept, decline, cancel, reschedule, or dispute' });
    }
    const current = await pool.query(
      `SELECT s.*, mr.requester_id, mr.addressee_id
       FROM sessions s JOIN match_requests mr ON mr.id=s.match_request_id
       WHERE s.id=$1 AND (mr.requester_id=$2 OR mr.addressee_id=$2)`,
      [req.params.id, req.user.id]
    );
    if (!current.rowCount) return res.status(404).json({ error: 'Session not found' });
    const session = current.rows[0];
    if (['completed', 'cancelled', 'disputed'].includes(session.status)) {
      return res.status(409).json({ error: 'This session can no longer be changed' });
    }

    let result;
    if (action === 'accept') {
      if (session.status !== 'proposed' || session.proposed_by === req.user.id) {
        return res.status(403).json({ error: 'Only the other participant can accept this proposal' });
      }
      result = await pool.query(
        `UPDATE sessions SET status='confirmed', updated_at=NOW()
         WHERE id=$1 AND status='proposed' RETURNING *`,
        [session.id]
      );
    } else if (action === 'decline' || action === 'cancel') {
      result = await pool.query(
        `UPDATE sessions SET status='cancelled', updated_at=NOW()
         WHERE id=$1 AND status IN ('proposed','confirmed') RETURNING *`,
        [session.id]
      );
    } else if (action === 'dispute') {
      result = await pool.query(
        `UPDATE sessions SET status='disputed', updated_at=NOW()
         WHERE id=$1 AND status IN ('proposed','confirmed') RETURNING *`,
        [session.id]
      );
    } else {
      const schedule = validateSchedule(req.body);
      if (schedule.error) return res.status(400).json({ error: schedule.error });
      result = await pool.query(
        `UPDATE sessions SET proposed_by=$2, starts_at=$3, time_zone=$4, duration_minutes=$5,
          learning_goal=$6, agenda=$7, meeting_url=$8, status='proposed',
          requester_completed=FALSE, addressee_completed=FALSE, updated_at=NOW()
         WHERE id=$1 AND status IN ('proposed','confirmed') RETURNING *`,
        [session.id, req.user.id, schedule.startsAt, schedule.timeZone, schedule.duration,
          schedule.learningGoal, schedule.agenda, schedule.meetingUrl]
      );
    }

    const peerId = session.requester_id === req.user.id ? session.addressee_id : session.requester_id;
    await notify(peerId, 'Session updated', `A session was ${action === 'accept' ? 'confirmed' : action === 'decline' ? 'declined' : action === 'cancel' ? 'cancelled' : action === 'dispute' ? 'flagged for review' : 'rescheduled'}.`);
    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put('/:id/complete', auth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const happened = req.body?.happened;
    if (typeof happened !== 'boolean') return res.status(400).json({ error: 'Confirm whether the session happened' });
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE sessions s
       SET status=CASE WHEN NOT $3 THEN 'disputed'
         WHEN (mr.requester_id=$2 OR s.requester_completed)
          AND (mr.addressee_id=$2 OR s.addressee_completed) THEN 'completed'
         ELSE s.status END,
         requester_completed=CASE WHEN $3 AND mr.requester_id=$2 THEN TRUE ELSE s.requester_completed END,
         addressee_completed=CASE WHEN $3 AND mr.addressee_id=$2 THEN TRUE ELSE s.addressee_completed END,
         updated_at=NOW()
       FROM match_requests mr
       WHERE s.id=$1 AND mr.id=s.match_request_id AND s.status='confirmed'
         AND (mr.requester_id=$2 OR mr.addressee_id=$2)
       RETURNING s.*, mr.requester_id, mr.addressee_id`,
      [req.params.id, req.user.id, happened]
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Confirmed session not found' });
    }
    const session = result.rows[0];
    await client.query('COMMIT');
    const peerId = session.requester_id === req.user.id ? session.addressee_id : session.requester_id;
    await notify(peerId, 'Session completion updated', session.status === 'completed'
      ? 'Both participants confirmed the session. Two-way feedback is now available.'
      : session.status === 'disputed'
        ? 'A participant reported an issue with the session.'
        : 'One participant confirmed the session. Waiting for your confirmation.');
    res.json(session);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

router.post('/:id/feedback', auth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT s.*, mr.requester_id, mr.addressee_id
       FROM sessions s JOIN match_requests mr ON mr.id=s.match_request_id
       WHERE s.id=$1 AND s.status='completed'
         AND (mr.requester_id=$2 OR mr.addressee_id=$2)
       FOR UPDATE OF s`,
      [req.params.id, req.user.id]
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Feedback is available only after both users confirm completion' });
    }
    const session = result.rows[0];
    const learnerReview = req.user.id === session.learner_id;
    const teacherReview = req.user.id === session.teacher_id;
    if (!learnerReview && !teacherReview) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Only the session participants can leave feedback' });
    }
    const feedbackType = learnerReview ? 'learner_to_teacher' : 'teacher_to_learner';
    const revieweeId = learnerReview ? session.teacher_id : session.learner_id;
    const fields = learnerReview
      ? ['teaching_clarity', 'skill_accuracy', 'goal_achievement', 'communication', 'satisfaction']
      : ['participation', 'reliability', 'attendance', 'communication', 'satisfaction'];
    const values = {};
    for (const field of fields) {
      const value = Number(req.body?.[field]);
      if (!Number.isInteger(value) || value < 1 || value > 5) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `Choose a ${field.replaceAll('_', ' ')} score from 1 to 5` });
      }
      values[field] = value;
    }
    const review = typeof req.body?.review === 'string' ? req.body.review.trim() : '';
    if (review.length > 1000) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Feedback must be 1000 characters or fewer' });
    }

    const feedback = await client.query(
      `INSERT INTO session_feedback(session_id,reviewer_id,reviewee_id,feedback_type,
        teaching_clarity,skill_accuracy,goal_achievement,participation,reliability,attendance,
        communication,satisfaction,review)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id,feedback_type,satisfaction,created_at`,
      [req.params.id, req.user.id, revieweeId, feedbackType,
        values.teaching_clarity || null, values.skill_accuracy || null, values.goal_achievement || null,
        values.participation || null, values.reliability || null, values.attendance || null,
        values.communication, values.satisfaction, review || null]
    );
    await client.query(
      `INSERT INTO ratings(match_request_id,session_id,rater_id,ratee_id,stars,review)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [session.match_request_id, req.params.id, req.user.id, revieweeId, values.satisfaction, review || null]
    );
    await client.query('COMMIT');
    await notify(revieweeId, 'New session feedback', 'Your partner shared feedback after the completed session.');
    res.status(201).json(feedback.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return res.status(409).json({ error: 'You already submitted feedback for this session' });
    next(error);
  } finally {
    client.release();
  }
});

module.exports = router;
