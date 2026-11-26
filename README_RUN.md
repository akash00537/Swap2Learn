# Swap2Learn — Colorful Full-Stack Version

This bundle keeps the existing HTML/CSS/Vanilla JS UI and connects it to the Node.js/Express + PostgreSQL backend.

## Run

1. Create `.env` from `.env.example`; set the PostgreSQL connection and a strong `JWT_SECRET`. For local signup testing, `DEV_EMAIL_OTP=true` shows the OTP on the verification page. For production email, configure `RESEND_API_KEY` and a verified `EMAIL_FROM` sender, or configure SMTP credentials on a host that allows SMTP. Production ignores the development OTP. Cloudflare Turnstile is optional; configure both keys to enable it.
2. Install dependencies:
   `npm install`
3. Run database migration:
   `npm run migrate`
4. Start development server:
   `npm run dev`
5. Open:
   `http://localhost:5000`
6. Health check:
   `http://localhost:5000/api/health`

The frontend uses the same-origin `/api` endpoints, so no separate frontend server is required.

## Deploy publicly

See [DEPLOY.md](DEPLOY.md) for a Render Blueprint that deploys the site, Express API, managed PostgreSQL database, and persistent profile-photo storage.

To run independently of Render and Neon on an always-on VPS, see
[DEPLOY_VPS.md](DEPLOY_VPS.md).
