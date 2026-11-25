const express = require('express');
const { pool } = require('../config/db');
const auth = require('../middleware/auth');
const router = express.Router();

router.get('/', auth, async (req, res, next) => {
	try {
		const result = await pool.query(
			`SELECT mr.*, ru.username AS requester_username, au.username AS addressee_username,
				COALESCE(s1.name, '') AS offered_skill, COALESCE(s2.name, '') AS wanted_skill,
				my_rating.stars AS my_rating
			 FROM match_requests mr
			 JOIN users ru ON ru.id=mr.requester_id
			 JOIN users au ON au.id=mr.addressee_id
			 LEFT JOIN skills s1 ON s1.id=mr.offered_skill_id
			 LEFT JOIN skills s2 ON s2.id=mr.wanted_skill_id
			 LEFT JOIN ratings my_rating ON my_rating.match_request_id=mr.id AND my_rating.rater_id=$1
			 WHERE (mr.requester_id=$1 OR mr.addressee_id=$1)
				 AND NOT EXISTS (
					 SELECT 1 FROM user_blocks b
					 WHERE (b.blocker_id=$1 AND b.blocked_id=CASE WHEN mr.requester_id=$1 THEN mr.addressee_id ELSE mr.requester_id END)
							OR (b.blocked_id=$1 AND b.blocker_id=CASE WHEN mr.requester_id=$1 THEN mr.addressee_id ELSE mr.requester_id END)
				 )
			 ORDER BY mr.created_at DESC`,
			[req.user.id]
		);
		res.json(result.rows);
	} catch (error) {
		next(error);
	}
});

router.put('/:id/:action', auth, async (req, res, next) => {
	try {
		const { id, action } = req.params;
		if (action === 'complete') {
			return res.status(410).json({ error: 'Completion must be confirmed on a scheduled session' });
		}

		if (!['accept', 'reject', 'cancel'].includes(action)) {
			return res.status(400).json({ error: 'Invalid action' });
		}
		const status = { accept: 'accepted', reject: 'rejected', cancel: 'cancelled' }[action];
		const result = await pool.query(
			`UPDATE match_requests SET status=$1, updated_at=NOW()
			 WHERE id=$2 AND ((addressee_id=$3 AND $1 IN ('accepted','rejected'))
				 OR (requester_id=$3 AND $1='cancelled')) RETURNING *`,
			[status, id, req.user.id]
		);
		if (!result.rowCount) return res.status(404).json({ error: 'Request not found or not allowed' });
		res.json(result.rows[0]);
	} catch (error) {
		next(error);
	}
});

module.exports = router;
