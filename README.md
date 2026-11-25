# Swap2Learn — Node.js + PostgreSQL Backend

This package connects the existing HTML/JS frontend to a real Express API and PostgreSQL database.

## Requirements
- Node.js 18+
- PostgreSQL 14+

## 1. Install dependencies
npm install

## 2. Create PostgreSQL database
Create a database named `swap2learn` in PostgreSQL.

## 3. Configure environment
Copy `.env.example` to `.env` and set the PostgreSQL connection and a strong JWT secret. For local signup tests, set `DEV_EMAIL_OTP=true`; configure SMTP to send real verification email. Production also requires Cloudflare Turnstile keys. Twilio Verify is optional for SMS OTP.

## 4. Run migration
npm run migrate

## 5. Start server
npm run dev

Open:
http://localhost:5000/index.html

Health check:
http://localhost:5000/api/health

## Main API
POST /api/auth/register
POST /api/auth/login
GET/PUT /api/users/me
GET /api/skills?q=python
POST /api/skills/offer (optional evidence URL)
POST /api/skills/want
POST /api/skills/availability
GET /api/matches?page=1&limit=20
POST /api/matches/request
GET /api/requests
PUT /api/requests/:id/accept
PUT /api/requests/:id/reject
GET/POST /api/sessions
PUT /api/sessions/:id/respond
PUT /api/sessions/:id/complete
POST /api/sessions/:id/feedback
POST/DELETE /api/safety/:userId/block
POST /api/safety/:userId/report
GET /api/notifications

Matching is skill-indexed and paginated. Session feedback becomes available only after both participants confirm completion; ratings are saved with the structured feedback. Session reminders are queued as in-app notifications by the server's PostgreSQL-backed worker.
