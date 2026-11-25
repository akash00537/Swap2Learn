const express = require('express');
const { pool } = require('../config/db');
const auth = require('../middleware/auth');
const router = express.Router();

router.get('/', async (req,res,next)=>{ try { const r=await pool.query('SELECT s.id,s.name,c.name category FROM skills s LEFT JOIN skill_categories c ON c.id=s.category_id WHERE s.name ILIKE $1 ORDER BY s.name LIMIT 100',['%'+(req.query.q||'')+'%']); res.json(r.rows);}catch(e){next(e)} });
async function ensureSkill(name){
  const n=(name||'').trim(); if(!n) throw Object.assign(new Error('Skill name is required'),{status:400});
  let r=await pool.query('SELECT id,name FROM skills WHERE LOWER(name)=LOWER($1)',[n]);
  if(!r.rowCount) r=await pool.query('INSERT INTO skills(name) VALUES($1) RETURNING id,name',[n]);
  return r.rows[0];
}
router.post('/offer', auth, async (req, res, next) => {
  try {
    const { name, proficiency_level, description, evidence_type, evidence_url } = req.body || {};
    if (!['Beginner', 'Intermediate', 'Advanced'].includes(proficiency_level)) {
      return res.status(400).json({ error: 'Choose a valid proficiency level' });
    }
    if (description && (typeof description !== 'string' || description.length > 500)) {
      return res.status(400).json({ error: 'Skill description must be 500 characters or fewer' });
    }
    if (Boolean(evidence_type) !== Boolean(evidence_url)) {
      return res.status(400).json({ error: 'Choose both an evidence type and URL, or leave both empty' });
    }
    let evidence;
    if (evidence_type) {
      if (!['portfolio', 'github', 'certificate', 'project', 'demo'].includes(evidence_type)) {
        return res.status(400).json({ error: 'Choose a valid evidence type' });
      }
      try {
        const parsed = new URL(evidence_url);
        if (!['http:', 'https:'].includes(parsed.protocol) || evidence_url.length > 1000) throw new Error();
      } catch {
        return res.status(400).json({ error: 'Evidence must be a valid HTTP or HTTPS URL' });
      }
      evidence = evidence_url.trim();
    }

    const skill = await ensureSkill(name);
    const offered = await pool.query(
      `INSERT INTO user_skills_offered(user_id,skill_id,proficiency_level,description)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(user_id,skill_id) DO UPDATE SET proficiency_level=EXCLUDED.proficiency_level,
         description=EXCLUDED.description,updated_at=NOW()
       RETURNING id`,
      [req.user.id, skill.id, proficiency_level, description?.trim() || null]
    );
    let evidenceId;
    if (evidence) {
      const result = await pool.query(
        `INSERT INTO skill_evidence(offered_skill_id,evidence_type,evidence_url)
         VALUES($1,$2,$3) RETURNING id`,
        [offered.rows[0].id, evidence_type, evidence]
      );
      evidenceId = result.rows[0].id;
    }
    res.status(201).json({ ...skill, offered_skill_id: offered.rows[0].id, evidence_id: evidenceId || null });
  } catch (error) {
    next(error);
  }
});
router.post('/want',auth,async(req,res,next)=>{try{const s=await ensureSkill(req.body.name);await pool.query(`INSERT INTO user_skills_wanted(user_id,skill_id,desired_level,description) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,skill_id) DO UPDATE SET desired_level=EXCLUDED.desired_level,description=EXCLUDED.description`,[req.user.id,s.id,req.body.desired_level,req.body.description||null]);res.status(201).json(s)}catch(e){next(e)}});
router.post('/availability', auth, async (req, res, next) => {
  try {
    const { day_type, start_time, end_time } = req.body || {};
    if (!['Weekdays', 'Weekends', 'Both'].includes(day_type)) {
      return res.status(400).json({ error: 'Choose weekdays, weekends, or both' });
    }
    const start = start_time || null;
    const end = end_time || null;
    const validTime = value => value === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
    if (!validTime(start) || !validTime(end) || Boolean(start) !== Boolean(end) || (start && start >= end)) {
      return res.status(400).json({ error: 'Choose a valid time range or leave both times empty for flexible availability' });
    }
    await pool.query(
      `INSERT INTO user_availability(user_id,day_type,start_time,end_time)
       SELECT $1::uuid,$2::varchar,$3::time,$4::time
       WHERE NOT EXISTS (
         SELECT 1 FROM user_availability
         WHERE user_id=$1::uuid AND day_type=$2::varchar
           AND start_time IS NOT DISTINCT FROM $3::time
           AND end_time IS NOT DISTINCT FROM $4::time
       )`,
      [req.user.id, day_type, start, end]
    );
    res.status(201).json({ message: 'Availability saved' });
  } catch (error) {
    next(error);
  }
});
router.delete('/availability',auth,async(req,res,next)=>{try{const result=await pool.query('DELETE FROM user_availability WHERE user_id=$1',[req.user.id]);res.json({message:'Availability cleared',deleted:result.rowCount})}catch(e){next(e)}});
module.exports=router;
