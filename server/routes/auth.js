const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { pool } = require('../config/db');
const router = express.Router();

function token(user) { return jwt.sign({ id: user.id, username: user.username, email: user.email }, process.env.JWT_SECRET, { expiresIn: '2h' }); }

function verificationHash(email, code) {
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${email}:${code}`).digest('hex');
}

function emailTransport() {
  const options = {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true'
  };
  if (process.env.SMTP_USER) {
    options.auth = { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS };
  }
  return nodemailer.createTransport(options);
}

function captchaRequired() {
  return process.env.NODE_ENV === 'production'
    || Boolean(process.env.TURNSTILE_SITE_KEY || process.env.TURNSTILE_SECRET_KEY);
}

function turnstileConfigured() {
  return Boolean(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY);
}

router.get('/signup-config', (req, res) => {
  if (captchaRequired() && !turnstileConfigured()) {
    return res.status(503).json({ error: 'CAPTCHA is not configured yet' });
  }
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
    if (!captcha.configured) return res.status(503).json({ error: 'CAPTCHA is not configured yet' });
    if (!captcha.success) return res.status(400).json({ error: 'Complete the CAPTCHA and try again' });

    const developmentOtpEnabled = process.env.NODE_ENV !== 'production' && process.env.DEV_EMAIL_OTP === 'true';
    const smtpConfigured = Boolean(
      process.env.SMTP_HOST
      && (process.env.SMTP_FROM || process.env.SMTP_USER)
      && (!process.env.SMTP_USER || process.env.SMTP_PASS)
    );
    if (!process.env.JWT_SECRET || (!smtpConfigured && !developmentOtpEnabled)) {
      return res.status(503).json({ error: 'Email verification is not configured yet' });
    }
    if (!developmentOtpEnabled && process.env.SMTP_HOST && !smtpConfigured) {
      return res.status(503).json({ error: 'Email verification is not configured yet' });
    }

    await pool.query('DELETE FROM signup_verifications WHERE expires_at <= NOW()');
    const existing = await pool.query(
      'SELECT 1 FROM users WHERE LOWER(email)=LOWER($1) OR LOWER(username)=LOWER($2)',
      [email, username]
    );
    if (existing.rowCount) return res.status(409).json({ error: 'Email or username already exists' });

    const hash = await bcrypt.hash(password, 12);
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = verificationHash(email, code);
    await pool.query(
      `INSERT INTO signup_verifications(email, username, full_name, password_hash, code_hash, expires_at, attempts)
       VALUES($1, $2, $3, $4, $5, NOW() + INTERVAL '10 minutes', 0)
       ON CONFLICT (email) DO UPDATE SET username=EXCLUDED.username, full_name=EXCLUDED.full_name,
         password_hash=EXCLUDED.password_hash, code_hash=EXCLUDED.code_hash,
         expires_at=EXCLUDED.expires_at, attempts=0, created_at=NOW()`,
      [email, username, fullName, hash, codeHash]
    );
    try {
      if (developmentOtpEnabled) {
        console.info(`Development email OTP for ${email}: ${code}`);
      } else {
        await emailTransport().sendMail({
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
          to: email,
          subject: 'Your Swap2Learn verification code',
          text: `Hi ${fullName},\n\nYour Swap2Learn verification code is ${code}. It expires in 10 minutes.\n\nIf you did not request this, you can ignore this email.`
        });
      }
    } catch (error) {
      await pool.query('DELETE FROM signup_verifications WHERE email=$1 AND code_hash=$2', [email, codeHash]).catch(() => {});
      return res.status(503).json({ error: 'Could not send the verification email. Check the address or try again later.' });
    }

    res.status(200).json({
      message: developmentOtpEnabled ? 'Development verification code ready' : 'Verification code sent',
      ...(developmentOtpEnabled ? { development_code: code } : {})
    });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Email or username already has a pending signup' });
    next(error);
  }
});

router.post('/register/verify', async (req, res, next) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!email || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Enter the 6-digit verification code' });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const pendingResult = await client.query(
      'SELECT * FROM signup_verifications WHERE email=$1 FOR UPDATE',
      [email]
    );
    if (!pendingResult.rowCount) {
      await client.query('COMMIT');
      return res.status(400).json({ error: 'Code expired or not found. Start signup again.' });
    }

    const pending = pendingResult.rows[0];
    if (new Date(pending.expires_at) <= new Date() || pending.attempts >= 5) {
      await client.query('DELETE FROM signup_verifications WHERE email=$1', [email]);
      await client.query('COMMIT');
      return res.status(400).json({ error: 'Code expired. Start signup again.' });
    }

    const submittedHash = verificationHash(email, code);
    const matches = crypto.timingSafeEqual(Buffer.from(pending.code_hash, 'hex'), Buffer.from(submittedHash, 'hex'));
    if (!matches) {
      const attempts = pending.attempts + 1;
      if (attempts >= 5) await client.query('DELETE FROM signup_verifications WHERE email=$1', [email]);
      else await client.query('UPDATE signup_verifications SET attempts=$2 WHERE email=$1', [email, attempts]);
      await client.query('COMMIT');
      return res.status(400).json({ error: 'Incorrect code. Check it and try again.' });
    }

    const result = await client.query(
      'INSERT INTO users(email,username,password_hash,email_verified) VALUES($1,$2,$3,TRUE) RETURNING id,email,username,created_at',
      [pending.email, pending.username, pending.password_hash]
    );
    const user = result.rows[0];
    await client.query('INSERT INTO user_profiles(user_id,full_name) VALUES($1,$2)', [user.id, pending.full_name]);
    await client.query('DELETE FROM signup_verifications WHERE email=$1', [email]);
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
      'SELECT id,email,username,password_hash FROM users WHERE LOWER(email)=LOWER($1) AND is_active=true AND email_verified=true',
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
