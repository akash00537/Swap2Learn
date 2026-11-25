const express=require('express');const {pool}=require('../config/db');const auth=require('../middleware/auth');const router=express.Router();
router.get('/',auth,async(req,res,next)=>{try{const r=await pool.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',[req.user.id]);res.json(r.rows)}catch(e){next(e)}});
router.put('/:id/read',auth,async(req,res,next)=>{try{await pool.query('UPDATE notifications SET is_read=true WHERE id=$1 AND user_id=$2',[req.params.id,req.user.id]);res.json({ok:true})}catch(e){next(e)}});module.exports=router;
