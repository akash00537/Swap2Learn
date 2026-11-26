const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const router = express.Router();

function token(user) { return jwt.sign({ id: user.id, username: user.username, email: user.email }, process.env.JWT_SECRET, { expiresIn: '2h' }); }

function captchaRequired() {
  return turnstileConfigured();
}

function turnstileConfigured() {
  return Boolean(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
}

router.get('/signup-config', (req, res) => {
  res.json({
    captchaRequired: captchaRequired(),
    captchaSiteKey: captchaRequired() ? process.env.TURNSTILE_SITE_KEY : ''
  });
});

async function verifyTurnstile(responseToken, remoteIp) {
  if (!captchaRequired()) return { configured: true, success: true };
  if (!turnstileConfigured()) return { configured: false, success: false };
  if (!responseToken) return { configured: true, success: false };

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      secret: process.env.TURNSTILE_SECRET_KEY,
      response: responseToken,
      ...(remoteIp ? { remoteip: remoteIp } : {})
    }),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json().catch(() => ({}));
  return { configured: response.ok, success: response.ok && result.success === true };
}

router.post('/register', async (req, res, next) => {
  let client;
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const captchaToken = typeof req.body?.captcha_token === 'string' ? req.body.captcha_token : '';

    if (!email || !username || !fullName || !password) {
      return res.status(400).json({ error: 'Full name, email, username and password are required' });
    }
    if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (fullName.length < 2 || fullName.length > 150) {
      return res.status(400).json({ error: 'Full name must be between 2 and 150 characters' });
    }
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
      return res.status(400).json({ error: 'Username must be 3–30 letters, numbers or underscores' });
    }
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      return res.status(400).json({ error: 'Password must be at least 8 characters and include an uppercase letter and a number' });
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Password must be no more than 72 UTF-8 bytes' });
    }

    const captcha = await verifyTurnstile(captchaToken, req.ip);
    if (!captcha.success) return res.status(400).json({ error: 'Complete the CAPTCHA and try again' });
    if (!process.env.JWT_SECRET) {
      return res.status(503).json({ error: 'Authentication is not configured yet' });
    }

    const existing = await pool.query(
      'SELECT 1 FROM users WHERE LOWER(email)=LOWER($1) OR LOWER(username)=LOWER($2)',
      [email, username]
    );
    if (existing.rowCount) return res.status(409).json({ error: 'Email or username already exists' });

    const hash = await bcrypt.hash(password, 12);
    client = await pool.connect();
    await client.query('BEGIN');
    const result = await client.query(
      'INSERT INTO users(email,username,password_hash,email_verified) VALUES($1,$2,$3,TRUE) RETURNING id,email,username,created_at',
      [email, username, hash]
    );
    const user = result.rows[0];
    await client.query('INSERT INTO user_profiles(user_id,full_name) VALUES($1,$2)', [user.id, fullName]);
    const accessToken = token(user);
    await client.query('COMMIT');
    res.status(201).json({ user, token: accessToken });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return res.status(409).json({ error: 'Email or username already exists' });
    next(error);
  } finally {
    client?.release();
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });

    const result = await pool.query(
      'SELECT id,email,username,password_hash FROM users WHERE LOWER(email)=LOWER($1) AND is_active=true',
      [email]
    );
    if (!result.rowCount || !(await bcrypt.compare(password, result.rows[0].password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const { password_hash, ...user } = result.rows[0];
    res.json({ user, token: token(user) });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
