const express = require('express');
const rateLimit = require('express-rate-limit');
const { pool } = require('../config/db');
const auth = require('../middleware/auth');
const router = express.Router();
const reportLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Daily report limit reached. Try again tomorrow.' }
});
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

router.get('/blocks', auth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT b.blocked_id, u.username, b.created_at
       FROM user_blocks b JOIN users u ON u.id=b.blocked_id
       WHERE b.blocker_id=$1 ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.post('/:userId/report', auth, reportLimiter, async (req, res, next) => {
  try {
    const { userId } = req.params;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!uuidPattern.test(userId) || userId === req.user.id) {
      return res.status(400).json({ error: 'Choose a valid user to report' });
    }
    if (reason.length < 5 || reason.length > 1000) {
      return res.status(400).json({ error: 'Tell us what happened in 5 to 1000 characters' });
    }
    const target = await pool.query('SELECT 1 FROM users WHERE id=$1 AND is_active=true', [userId]);
    if (!target.rowCount) return res.status(404).json({ error: 'User not found' });

    const result = await pool.query(
      `INSERT INTO user_reports(reporter_id,reported_user_id,reason)
       VALUES($1,$2,$3) ON CONFLICT (reporter_id,reported_user_id) WHERE status='pending'
       DO UPDATE SET reason=EXCLUDED.reason, created_at=NOW()
       RETURNING id,status,created_at`,
      [req.user.id, userId, reason]
    );
    res.status(201).json({ message: 'Report submitted for review', report: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.post('/:userId/block', auth, async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!uuidPattern.test(userId) || userId === req.user.id) {
      return res.status(400).json({ error: 'Choose a valid user to block' });
    }
    const target = await pool.query('SELECT 1 FROM users WHERE id=$1 AND is_active=true', [userId]);
    if (!target.rowCount) return res.status(404).json({ error: 'User not found' });

    await pool.query(
      'INSERT INTO user_blocks(blocker_id,blocked_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [req.user.id, userId]
    );
    await pool.query(
      `UPDATE sessions SET status='cancelled', updated_at=NOW()
       WHERE status IN ('proposed','confirmed')
         AND match_request_id IN (
           SELECT id FROM match_requests
           WHERE (requester_id=$1 AND addressee_id=$2) OR (requester_id=$2 AND addressee_id=$1)
         )`,
      [req.user.id, userId]
    );
    await pool.query(
      `UPDATE match_requests
       SET status=CASE WHEN requester_id=$1 THEN 'cancelled' ELSE 'rejected' END, updated_at=NOW()
       WHERE status IN ('pending','accepted')
         AND ((requester_id=$1 AND addressee_id=$2) OR (requester_id=$2 AND addressee_id=$1))`,
      [req.user.id, userId]
    );
    res.json({ message: 'User blocked' });
  } catch (error) {
    next(error);
  }
});

router.delete('/:userId/block', auth, async (req, res, next) => {
  try {
    if (!uuidPattern.test(req.params.userId)) return res.status(400).json({ error: 'Choose a valid user to unblock' });
    await pool.query('DELETE FROM user_blocks WHERE blocker_id=$1 AND blocked_id=$2', [req.user.id, req.params.userId]);
    res.json({ message: 'User unblocked' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
