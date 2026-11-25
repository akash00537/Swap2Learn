require('dotenv').config();
const express=require('express');const cors=require('cors');const helmet=require('helmet');const rateLimit=require('express-rate-limit');const path=require('path');
const {pool}=require('./config/db');
const {startSessionReminderJob}=require('./jobs/sessionReminders');
const app=express();
app.use(helmet({contentSecurityPolicy:false}));app.use(cors({origin:process.env.CLIENT_ORIGIN||true}));app.use(express.json({limit:'1mb'}));app.use(rateLimit({windowMs:15*60*1000,max:300,standardHeaders:true,legacyHeaders:false}));
app.get('/api/health',async(req,res)=>{try{await pool.query('SELECT 1');res.json({ok:true,service:'Swap2Learn API',database:'connected'})}catch(e){res.status(503).json({ok:false,database:'disconnected',error:e.message})}});
app.use('/api/auth',require('./routes/auth'));app.use('/api/users',require('./routes/users'));app.use('/api/skills',require('./routes/skills'));app.use('/api/matches',require('./routes/matches'));app.use('/api/requests',require('./routes/requests'));app.use('/api/sessions',require('./routes/sessions'));app.use('/api/ratings',require('./routes/ratings'));app.use('/api/safety',require('./routes/safety'));app.use('/api/notifications',require('./routes/notifications'));
app.use('/uploads', express.static(path.join(__dirname,'..','public','uploads')));
app.use(express.static(path.join(__dirname,'..')));
app.use((err,req,res,next)=>{console.error(err);res.status(err.status||500).json({error:err.message||'Internal server error'})});
startSessionReminderJob();

const startServer=(port)=>{
  const server=app.listen(port,()=>console.log(`Swap2Learn running at http://localhost:${port}`));
  server.on('error',(error)=>{
    if(error.code==='EADDRINUSE'){
      const nextPort=port+1;
      console.warn(`Port ${port} is busy. Retrying on ${nextPort}...`);
      startServer(nextPort);
      return;
    }
    throw error;
  });
};

const PORT=Number(process.env.PORT) || 5000;
startServer(PORT);
