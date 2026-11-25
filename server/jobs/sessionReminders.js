const { pool } = require('../config/db');

async function sendDueReminders() {
  const result = await pool.query(
    `WITH due AS (
       SELECT s.id AS session_id, mr.requester_id AS user_id, '24h' AS reminder_type
       FROM sessions s JOIN match_requests mr ON mr.id=s.match_request_id
       WHERE s.status='confirmed'
         AND s.starts_at > NOW() + INTERVAL '23 hours'
         AND s.starts_at <= NOW() + INTERVAL '25 hours'
       UNION ALL
       SELECT s.id, mr.addressee_id, '24h'
       FROM sessions s JOIN match_requests mr ON mr.id=s.match_request_id
       WHERE s.status='confirmed'
         AND s.starts_at > NOW() + INTERVAL '23 hours'
         AND s.starts_at <= NOW() + INTERVAL '25 hours'
       UNION ALL
       SELECT s.id, mr.requester_id, '1h'
       FROM sessions s JOIN match_requests mr ON mr.id=s.match_request_id
       WHERE s.status='confirmed'
         AND s.starts_at > NOW() + INTERVAL '30 minutes'
         AND s.starts_at <= NOW() + INTERVAL '90 minutes'
       UNION ALL
       SELECT s.id, mr.addressee_id, '1h'
       FROM sessions s JOIN match_requests mr ON mr.id=s.match_request_id
       WHERE s.status='confirmed'
         AND s.starts_at > NOW() + INTERVAL '30 minutes'
         AND s.starts_at <= NOW() + INTERVAL '90 minutes'
     ), reserved AS (
       INSERT INTO session_reminders(session_id,user_id,reminder_type)
       SELECT session_id,user_id,reminder_type FROM due
       ON CONFLICT DO NOTHING
       RETURNING session_id,user_id,reminder_type
     )
     INSERT INTO notifications(user_id,type,title,body)
     SELECT reserved.user_id, 'session_reminder',
       CASE reserved.reminder_type WHEN '24h' THEN 'Session tomorrow' ELSE 'Session in about an hour' END,
       'Your ' || skills.name || ' session starts at ' ||
         to_char(s.starts_at AT TIME ZONE s.time_zone, 'Dy, Mon DD at HH12:MI AM') || ' (' || s.time_zone || ').'
     FROM reserved
     JOIN sessions s ON s.id=reserved.session_id
     JOIN skills ON skills.id=s.skill_id`,
    []
  );
  return result.rowCount;
}

function startSessionReminderJob() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const count = await sendDueReminders();
      if (count) console.info(`Queued ${count} session reminder notifications`);
    } catch (error) {
      console.error('Session reminder job failed:', error.message);
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(run, 60 * 1000);
  timer.unref();
  return timer;
}

module.exports = { sendDueReminders, startSessionReminderJob };
