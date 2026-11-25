const fs = require('fs');
const path = require('path');
const { pool } = require('./db');
require('dotenv').config();

(async () => {
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS _migrations (id SERIAL PRIMARY KEY, filename VARCHAR(255) UNIQUE NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    const dir = path.join(__dirname, '..', 'migrations');
    for (const filename of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      const done = await pool.query('SELECT 1 FROM _migrations WHERE filename=$1', [filename]);
      if (done.rowCount) continue;
      const sql = fs.readFileSync(path.join(dir, filename), 'utf8');
      await pool.query('BEGIN');
      await pool.query(sql);
      await pool.query('INSERT INTO _migrations(filename) VALUES($1)', [filename]);
      await pool.query('COMMIT');
      console.log(`Applied ${filename}`);
    }
    await pool.end();
  } catch (e) { console.error(e); try { await pool.query('ROLLBACK'); } catch {} process.exit(1); }
})();
