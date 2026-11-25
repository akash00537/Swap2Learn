
const fs = require('fs');
const path = require('path');
const { pool } = require('./db');

(async () => {
  let client;

  try {
    client = await pool.connect();

    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const dir = path.join(__dirname, '..', 'migrations');
    const files = fs.readdirSync(dir)
      .filter(f => f.endsWith('.sql'))
      .sort();

    for (const filename of files) {
      const done = await client.query(
        'SELECT 1 FROM _migrations WHERE filename=$1',
        [filename]
      );

      if (done.rowCount) {
        console.log(`Skipped ${filename}`);
        continue;
      }

      const sql = fs.readFileSync(
        path.join(dir, filename), 'utf8'
      );

      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO _migrations(filename) VALUES($1)',
          [filename]
        );
        await client.query('COMMIT');
        console.log(`Applied ${filename}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    console.log('All migrations completed.');
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exitCode = 1;
  } finally {
    if (client) client.release();
    await pool.end();
  }
})();
