const express = require('express');
const { pool } = require('../config/db');
const auth = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const router = express.Router();


// =====================================================
// PROFILE PHOTO UPLOAD CONFIGURATION
// =====================================================

const uploadDir = path.join(
  __dirname,
  '../../public/uploads/profile'
);

// Create upload folder if it doesn't exist
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}


// Multer storage
const storage = multer.diskStorage({

  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },

  filename: (req, file, cb) => {

    const ext = path
      .extname(file.originalname)
      .toLowerCase();

    cb(
      null,
      `profile-${req.user.id}-${Date.now()}${ext}`
    );
  }

});


// Multer upload settings
const upload = multer({

  storage: storage,

  limits: {
    fileSize: 5 * 1024 * 1024
  },

  fileFilter: (req, file, cb) => {

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp'
    ];

    if (!allowedTypes.includes(file.mimetype)) {

      return cb(
        new Error(
          'Only JPG, PNG and WebP images are allowed.'
        )
      );

    }

    cb(null, true);
  }

});


// =====================================================
// GET MY PROFILE
// =====================================================

router.get('/me', auth, async (req, res, next) => {

  try {

    const u = await pool.query(
      `SELECT
        u.id,
        u.email,
        u.username,
        u.created_at,
        p.full_name,
        p.bio,
        p.university,
        p.department,
        p.semester,
        p.profile_picture,

        COALESCE(
          (
            SELECT AVG(stars)::numeric(3,2)
            FROM ratings r
            WHERE r.ratee_id = u.id
          ),
          0
        ) AS avg_rating

      FROM users u

      LEFT JOIN user_profiles p
        ON p.user_id = u.id

      WHERE u.id = $1`,
      [req.user.id]
    );


    const offered = await pool.query(
      `SELECT
        uso.id,
        s.id AS skill_id,
        s.name,
        uso.proficiency_level,
        uso.description,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', se.id,
            'type', se.evidence_type,
            'url', se.evidence_url
          ) ORDER BY se.created_at DESC)
          FROM skill_evidence se
          WHERE se.offered_skill_id=uso.id
        ), '[]'::json) AS evidence

      FROM user_skills_offered uso

      JOIN skills s
        ON s.id = uso.skill_id

      WHERE uso.user_id = $1

      ORDER BY s.name`,
      [req.user.id]
    );


    const wanted = await pool.query(
      `SELECT
        usw.id,
        s.id AS skill_id,
        s.name,
        usw.desired_level,
        usw.description

      FROM user_skills_wanted usw

      JOIN skills s
        ON s.id = usw.skill_id

      WHERE usw.user_id = $1

      ORDER BY s.name`,
      [req.user.id]
    );


    const availability = await pool.query(
      `SELECT *
       FROM user_availability
       WHERE user_id = $1
       ORDER BY day_type, start_time`,
      [req.user.id]
    );


    res.json({
      ...u.rows[0],
      offered: offered.rows,
      wanted: wanted.rows,
      availability: availability.rows
    });

  } catch (e) {

    next(e);

  }

});


// =====================================================
// UPLOAD / CHANGE PROFILE PHOTO
// =====================================================

router.post(
  '/me/profile-picture',
  auth,
  upload.single('profile_picture'),

  async (req, res, next) => {

    try {

      if (!req.file) {

        return res.status(400).json({
          message: 'No image selected.'
        });

      }


      const profilePicture =
        `/uploads/profile/${req.file.filename}`;


      await pool.query(
        `UPDATE user_profiles
         SET profile_picture = $1,
             updated_at = NOW()
         WHERE user_id = $2`,
        [
          profilePicture,
          req.user.id
        ]
      );


      res.json({

        message:
          'Profile picture updated successfully.',

        profile_picture:
          profilePicture

      });

    } catch (e) {

      next(e);

    }

  }
);


// =====================================================
// REMOVE PROFILE PHOTO
// =====================================================

router.delete(
  '/me/profile-picture',
  auth,

  async (req, res, next) => {

    try {

      await pool.query(
        `UPDATE user_profiles
         SET profile_picture = NULL,
             updated_at = NOW()
         WHERE user_id = $1`,
        [req.user.id]
      );


      res.json({

        message:
          'Profile photo removed.'

      });

    } catch (e) {

      next(e);

    }

  }
);


// =====================================================
// UPDATE PROFILE DETAILS
// =====================================================

router.put(
  '/me',
  auth,

  async (req, res, next) => {

    try {

      const body = req.body || {};
      const textFields = {
        full_name: 150,
        bio: 1000,
        university: 200,
        department: 200
      };
      const values = {};

      for (const [field, maxLength] of Object.entries(textFields)) {
        const value = body[field];
        if (value != null && typeof value !== 'string') {
          return res.status(400).json({ error: `${field} must be text` });
        }
        const normalized = value?.trim() || null;
        if (normalized && normalized.length > maxLength) {
          return res.status(400).json({ error: `${field} must be ${maxLength} characters or fewer` });
        }
        values[field] = normalized;
      }

      const semester = body.semester == null || body.semester === '' ? null : Number(body.semester);
      if (semester !== null && (!Number.isInteger(semester) || semester < 1 || semester > 12)) {
        return res.status(400).json({ error: 'Semester must be a number from 1 to 12' });
      }

      await pool.query(
        `UPDATE user_profiles
         SET full_name = $1, bio = $2, university = $3, department = $4,
             semester = $5, updated_at = NOW()
         WHERE user_id = $6`,
        [values.full_name, values.bio, values.university, values.department, semester, req.user.id]
      );

      res.json({ message: 'Profile updated' });

    } catch (e) {

      next(e);

    }

  }
);

// =====================================================
// SEARCH ALL ACTIVE USERS
// =====================================================

router.get('/search', auth, async (req, res, next) => {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    if (query.length > 100) {
      return res.status(400).json({ error: 'Search query is too long' });
    }
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      return res.status(400).json({ error: 'Page must be positive; limit must be between 1 and 50' });
    }

    const offset = (page - 1) * limit;
    if (!Number.isSafeInteger(offset) || offset > 100000) {
      return res.status(400).json({ error: 'Page is too far ahead; narrow your search and try again' });
    }
    const pattern = `%${query.replace(/[!%_]/g, '!$&')}%`;

    const result = await pool.query(
      `SELECT
         u.id,
         u.username,
         p.full_name,
         p.university,
         p.profile_picture,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object(
             'skill_name', user_skills.name,
             'type', user_skills.type
           ) ORDER BY user_skills.name, user_skills.type)
           FROM (
             SELECT s.name, 'teach'::text AS type
             FROM user_skills_offered uso
             JOIN skills s ON s.id = uso.skill_id
             WHERE uso.user_id=u.id
             UNION ALL
             SELECT s.name, 'learn'::text AS type
             FROM user_skills_wanted usw
             JOIN skills s ON s.id = usw.skill_id
             WHERE usw.user_id=u.id
           ) user_skills
         ), '[]'::jsonb) AS skills,
         connection.status AS request_status,
         connection.requester_id=$1 AS request_sent_by_me
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT mr.status, mr.requester_id
         FROM match_requests mr
         WHERE mr.status IN ('pending', 'accepted')
           AND ((mr.requester_id=$1 AND mr.addressee_id=u.id)
             OR (mr.requester_id=u.id AND mr.addressee_id=$1))
         ORDER BY mr.created_at DESC
         LIMIT 1
       ) connection ON TRUE
       WHERE u.is_active = TRUE
         AND u.id <> $1
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
              OR (b.blocker_id = u.id AND b.blocked_id = $1)
         )
         AND (
           u.username ILIKE $2 ESCAPE '!'
           OR COALESCE(p.full_name, '') ILIKE $2 ESCAPE '!'
           OR EXISTS (
             SELECT 1
             FROM user_skills_offered uso
             JOIN skills s ON s.id = uso.skill_id
             WHERE uso.user_id = u.id
               AND s.name ILIKE $2 ESCAPE '!'
           )
           OR EXISTS (
             SELECT 1
             FROM user_skills_wanted usw
             JOIN skills s ON s.id = usw.skill_id
             WHERE usw.user_id = u.id
               AND s.name ILIKE $2 ESCAPE '!'
           )
         )
       ORDER BY u.username ASC, u.id ASC
       LIMIT $3 OFFSET $4`,
      [req.user.id, pattern, limit, offset]
    );

    const count = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.is_active = TRUE
         AND u.id <> $1
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
              OR (b.blocker_id = u.id AND b.blocked_id = $1)
         )
         AND (
           u.username ILIKE $2 ESCAPE '!'
           OR COALESCE(p.full_name, '') ILIKE $2 ESCAPE '!'
           OR EXISTS (
             SELECT 1
             FROM user_skills_offered uso
             JOIN skills s ON s.id = uso.skill_id
             WHERE uso.user_id = u.id
               AND s.name ILIKE $2 ESCAPE '!'
           )
           OR EXISTS (
             SELECT 1
             FROM user_skills_wanted usw
             JOIN skills s ON s.id = usw.skill_id
             WHERE usw.user_id = u.id
               AND s.name ILIKE $2 ESCAPE '!'
           )
         )`,
      [req.user.id, pattern]
    );
    const total = Number(count.rows[0].total);

    res.json({
      results: result.rows,
      page,
      limit,
      total,
      hasMore: offset + result.rows.length < total
    });

  } catch (error) {
    next(error);
  }
});
// =====================================================
// EXPORT ROUTER
// =====================================================

module.exports = router;