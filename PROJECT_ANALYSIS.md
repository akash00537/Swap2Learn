# Swap2Learn — Project Analysis
**Prepared for:** 7th Semester Development  
**Analysis Date:** September 2026  
**Analyst:** Kiro AI  

---

## 1. Existing Technologies

| Layer | Technology | Notes |
|-------|-----------|-------|
| Markup | HTML5 | Semantic, no templating engine |
| Styling | CSS3 | Custom written, no framework (no Bootstrap/Tailwind) |
| Scripting | Vanilla JavaScript (ES6) | No build tool, no module system |
| Storage | `localStorage` (browser) | No server-side database |
| Backend | **None** | Entirely client-side |
| Database | **None** | All data lives in the browser only |
| Authentication | **None** | Name-only input, stored in `localStorage` |
| APIs | **None** | No REST, GraphQL, or external APIs |
| Package Manager | **None** | No `package.json`, no npm/yarn |
| Build Tool | **None** | Files served directly as static HTML |
| Version Control | Not confirmed in workspace | `.vscode/settings.json` present |

---

## 2. Existing Pages / Components

### Pages

| File | Route | Purpose |
|------|-------|---------|
| `index.html` | `/` | Landing / home page with welcome card and CTA button |
| `login.html` | `/login.html` | Name-entry form (pseudo-login) |
| `post-skill.html` | `/post-skill.html` | Form to declare offered skill, wanted skill, level, availability |
| `match.html` | `/match.html` | Displays match result card + score bar |

### Shared Components (inline per page, no reuse mechanism)

| Component | Implementation |
|-----------|---------------|
| Navigation bar | Repeated identically in every HTML file (no include/partial) |
| Footer | Repeated identically in every HTML file |
| Error message banner | `.error-message` div, toggled via JS `showError()` |
| Skill card (`match-card`) | Dynamically injected by `displayMatchResults()` |
| Score bar + shimmer | Dynamically injected by `displayMatchResults()` |

### CSS File

| File | Size / Scope |
|------|-------------|
| `css/style.css` | ~450 lines, covers all pages, fully custom, no external imports |

### JS File

| File | Functions |
|------|----------|
| `js/script.js` | `showError()`, `validateInput()`, `saveUser()`, `postSkill()`, `calculateMatchScore()`, `displayMatchResults()`, `goBack()`, `editSkills()` |

---

## 3. Existing Database Structure

> **There is no database.** All data is stored in `localStorage` on the user's browser and is lost when the browser storage is cleared or when another user opens the app on a different device.

### localStorage Keys (current schema)

| Key | Type | Set In | Used In |
|-----|------|--------|---------|
| `username` | String | `login.html` → `saveUser()` | `match.html` → `displayMatchResults()` |
| `skillOffer` | String | `post-skill.html` → `postSkill()` | `match.html` → `displayMatchResults()` |
| `skillRequest` | String | `post-skill.html` → `postSkill()` | `match.html` → `displayMatchResults()` |
| `skillLevel` | String (`Beginner`/`Intermediate`/`Advanced`) | `post-skill.html` | `match.html` |
| `availability` | String (`Weekdays`/`Weekends`) | `post-skill.html` | `match.html` |
| `updatedAt` | String (locale date string) | `post-skill.html` | `match.html` |

**Critical limitation:** Only a single user's data exists at a time. There is no multi-user storage, no user list, and no way to find or match with other real users.

---

## 4. Existing APIs

**None.** The project makes zero HTTP requests. There are no:
- REST API endpoints
- External third-party API calls
- WebSocket connections
- Fetch / XMLHttpRequest usage

---

## 5. Existing Authentication System

| Aspect | Current State |
|--------|--------------|
| Sign-up | Not implemented — no registration flow |
| Login | Name text field only; no password, no email |
| Session | `localStorage.getItem("username")` — persists until cleared |
| Logout | Not implemented |
| Authorization | Not implemented — all pages are freely accessible |
| Password hashing | Not applicable |
| JWT / Sessions | Not applicable |
| Email verification | Not applicable |

The current "login" is purely cosmetic — it captures a display name and stores it locally with no identity verification whatsoever.

---

## 6. Existing Matching System

### Algorithm (`calculateMatchScore` in `script.js`)

```
Input:  skillOffer (string)  +  skillRequest (string)
Output: { score: number, message: string, type: string }
```

| Condition | Score | Label | Type |
|-----------|-------|-------|------|
| `offer === request` (case-insensitive) | 100% | "Perfect Match Found!" | `perfect` |
| `offer[0] === request[0]` (first letter same) | 60% | "Partial Match Found" | `partial` |
| Everything else | 30% | "Match Saved for Future" | `saved` |

### Critical Limitations

- Compares a user's own `skillOffer` against their own `skillRequest` — **there is no second user to match with**.
- "Match" is entirely self-referential and meaningless in a real peer-to-peer context.
- No fuzzy matching, synonym detection, or category grouping.
- No persistent queue of users waiting to be matched.
- Score of 30% ("saved") implies future matching but that queue does not exist.

---

## 7. Existing Features (What Works Right Now)

| # | Feature | Status |
|---|---------|--------|
| 1 | Landing page with CTA | ✅ Working |
| 2 | Name capture (pseudo-login) | ✅ Working |
| 3 | Skill offer + request form with level & availability | ✅ Working |
| 4 | Client-side form validation with shake-error animation | ✅ Working |
| 5 | localStorage persistence of user data | ✅ Working |
| 6 | Match result display (own data only) | ✅ Working |
| 7 | Match score bar with shimmer animation | ✅ Working |
| 8 | Edit Skills / Go Back navigation | ✅ Working |
| 9 | Responsive design (768px + 480px breakpoints) | ✅ Working |
| 10 | Purple gradient theme | ✅ Working |
| 11 | Frosted glass cards + navbar | ✅ Working |
| 12 | Hover animations (card lift, button lift) | ✅ Working |
| 13 | Button ripple effect (CSS pseudo-element) | ✅ Working |
| 14 | Animated background (floating radial gradients) | ✅ Working |
| 15 | Page entrance animations (fadeInUp, slideDown, zoomIn) | ✅ Working |
| 16 | Pulsing score percentage | ✅ Working |

---

## 8. Missing Features Required for 7th Semester

### 8.1 Backend & Infrastructure

| # | Missing Feature | Priority |
|---|----------------|----------|
| B1 | Node.js / Express (or equivalent) backend server | 🔴 Critical |
| B2 | Database (MongoDB or PostgreSQL) for persistent multi-user data | 🔴 Critical |
| B3 | RESTful API layer (users, skills, matches, messages) | 🔴 Critical |
| B4 | Environment configuration (`.env`, config files) | 🔴 Critical |
| B5 | CORS, Helmet, rate-limiting middleware | 🟠 High |
| B6 | Input sanitization & server-side validation | 🟠 High |

### 8.2 Authentication & Authorization

| # | Missing Feature | Priority |
|---|----------------|----------|
| A1 | User registration with email + password | 🔴 Critical |
| A2 | Secure login (bcrypt password hashing) | 🔴 Critical |
| A3 | JWT-based session management | 🔴 Critical |
| A4 | Logout functionality | 🟠 High |
| A5 | Protected routes (redirect unauthenticated users) | 🟠 High |
| A6 | Password reset / forgot password flow | 🟡 Medium |
| A7 | Email verification on sign-up | 🟡 Medium |

### 8.3 User Profiles

| # | Missing Feature | Priority |
|---|----------------|----------|
| P1 | Full user profile page (bio, photo, university, department) | 🟠 High |
| P2 | Multiple skills per user (not just one offer + one want) | 🟠 High |
| P3 | Profile editing | 🟠 High |
| P4 | Profile picture upload | 🟡 Medium |
| P5 | User skill portfolio / history | 🟡 Medium |

### 8.4 Real Matching System

| # | Missing Feature | Priority |
|---|----------------|----------|
| M1 | Multi-user skill matching (match user A against all other users) | 🔴 Critical |
| M2 | Match listing page showing all compatible peers | 🔴 Critical |
| M3 | Improved algorithm: category-based + keyword matching | 🟠 High |
| M4 | Bidirectional match validation (A offers what B wants AND vice versa) | 🟠 High |
| M5 | Match request / accept / reject workflow | 🟠 High |
| M6 | Match history and status tracking | 🟡 Medium |
| M7 | Match scoring with availability overlap | 🟡 Medium |
| M8 | Skill category taxonomy (predefined categories) | 🟡 Medium |

### 8.5 Communication

| # | Missing Feature | Priority |
|---|----------------|----------|
| C1 | In-app messaging between matched users | 🟠 High |
| C2 | Notification system (new match, new message) | 🟡 Medium |
| C3 | Email notifications | 🟡 Medium |
| C4 | Real-time chat (WebSockets / Socket.io) | 🟢 Nice-to-have |

### 8.6 Session & Exchange Management

| # | Missing Feature | Priority |
|---|----------------|----------|
| S1 | Schedule a learning session (date, time, topic) | 🟠 High |
| S2 | Session history / completed sessions log | 🟡 Medium |
| S3 | Session status tracking (pending / confirmed / completed) | 🟡 Medium |
| S4 | Calendar integration | 🟢 Nice-to-have |

### 8.7 Ratings & Reviews

| # | Missing Feature | Priority |
|---|----------------|----------|
| R1 | Post-session rating system (1–5 stars) | 🟡 Medium |
| R2 | Written review / feedback per session | 🟡 Medium |
| R3 | Average rating display on profile | 🟡 Medium |

### 8.8 Search & Discovery

| # | Missing Feature | Priority |
|---|----------------|----------|
| D1 | Search users by skill name | 🟠 High |
| D2 | Filter by availability, skill level, category | 🟡 Medium |
| D3 | Browse all available skills / users | 🟡 Medium |

### 8.9 Admin Panel

| # | Missing Feature | Priority |
|---|----------------|----------|
| AD1 | Admin dashboard (user management, reported content) | 🟡 Medium |
| AD2 | Content moderation (flag/remove inappropriate skill posts) | 🟡 Medium |

### 8.10 UI/UX Improvements

| # | Missing Feature | Priority |
|---|----------------|----------|
| U1 | Dashboard page (post-login landing with stats + matches) | 🟠 High |
| U2 | Toast notification component | 🟡 Medium |
| U3 | Loading spinners for async operations | 🟡 Medium |
| U4 | Empty state illustrations | 🟡 Medium |
| U5 | Pagination / infinite scroll for match lists | 🟡 Medium |

---

## 9. Recommended Implementation Order

The following phased plan builds each layer on top of the previous, keeping the existing UI intact throughout.

### Phase 1 — Backend Foundation (Week 1–2)
> Goal: Replace localStorage with a real server and database.

1. Initialize Node.js + Express project (`package.json`, folder structure)
2. Connect MongoDB (Mongoose) or PostgreSQL (Prisma)
3. Define User schema/model (name, email, passwordHash, skills, availability)
4. Define Skill schema/model (linked to user)
5. Set up `.env` for secrets (DB URI, JWT secret)
6. Add middleware: CORS, Helmet, express-validator, rate-limiter

### Phase 2 — Authentication (Week 2–3)
> Goal: Real sign-up, login, sessions.

7. `POST /api/auth/register` — create user, hash password with bcrypt
8. `POST /api/auth/login` — verify password, return JWT
9. `POST /api/auth/logout` — clear token
10. Auth middleware — protect private routes
11. Update `login.html` → full register + login form
12. Store JWT in `httpOnly` cookie or `localStorage` with expiry

### Phase 3 — User Profiles & Skills API (Week 3–4)
> Goal: Users can manage rich profiles and multiple skills.

13. `GET /api/users/:id` — fetch public profile
14. `PUT /api/users/:id` — update profile
15. `POST /api/skills` — add a skill offering
16. `GET /api/skills` — list all skills (for discovery)
17. Build `profile.html` page
18. Update `post-skill.html` to call API instead of localStorage

### Phase 4 — Real Matching Engine (Week 4–5)
> Goal: Match users against each other, not against themselves.

19. `GET /api/matches` — server-side bidirectional matching algorithm
20. Match scoring: exact skill name → 100, same category → 70, availability overlap bonus
21. `POST /api/matches/request` — send a match request to another user
22. `PUT /api/matches/:id/accept` / `reject` — respond to requests
23. Update `match.html` → list of real matched users with profiles

### Phase 5 — Messaging (Week 5–6)
> Goal: Matched users can communicate.

24. `GET /api/messages/:matchId` — fetch conversation
25. `POST /api/messages/:matchId` — send message
26. Build `messages.html` page
27. (Optional) Add Socket.io for real-time delivery

### Phase 6 — Sessions & Ratings (Week 6–7)
> Goal: Track learning exchanges and collect feedback.

28. `POST /api/sessions` — propose a session on an accepted match
29. `GET /api/sessions` — list the signed-in user's sessions
30. `PUT /api/sessions/:id/respond` and `PUT /api/sessions/:id/complete` — agree to the session and mutually confirm attendance
31. `POST /api/sessions/:id/feedback` — submit blind, role-specific feedback; the session rating is stored with it
32. Display average rating on profile cards

### Phase 7 — Search, Dashboard & Polish (Week 7–8)
> Goal: Discoverability and a complete user experience.

32. `GET /api/skills/search?q=` — keyword search endpoint
33. Build `dashboard.html` — post-login home with stats, recent matches, quick actions
34. Add filter UI (availability, level, category) to match page
35. Add toast notifications, loading states, empty states
36. Final responsive QA across all pages

---

## 10. File Structure Recommendation for 7th Semester

```
Swap2learn/
├── client/                     ← existing frontend (reorganized)
│   ├── index.html
│   ├── login.html
│   ├── register.html           ← NEW
│   ├── dashboard.html          ← NEW
│   ├── profile.html            ← NEW
│   ├── post-skill.html
│   ├── match.html
│   ├── messages.html           ← NEW
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── script.js
│       ├── auth.js             ← NEW
│       ├── api.js              ← NEW (fetch wrapper)
│       └── dashboard.js        ← NEW
├── server/                     ← NEW backend
│   ├── index.js
│   ├── config/
│   │   └── db.js
│   ├── models/
│   │   ├── User.js
│   │   ├── Skill.js
│   │   ├── Match.js
│   │   ├── Message.js
│   │   └── Session.js
│   ├── routes/
│   │   ├── auth.js
│   │   ├── users.js
│   │   ├── skills.js
│   │   ├── matches.js
│   │   └── messages.js
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   └── errorHandler.js
│   └── controllers/
│       ├── authController.js
│       ├── userController.js
│       ├── skillController.js
│       └── matchController.js
├── .env                        ← NEW (gitignored)
├── .gitignore                  ← NEW
├── package.json                ← NEW
├── PROJECT_ANALYSIS.md
└── FEATURES.md
```

---

## Summary Table

| Category | Current State | Target State (Sem 7) |
|----------|--------------|---------------------|
| Frontend pages | 4 static HTML | 8+ pages with dynamic API data |
| Backend | None | Node.js + Express REST API |
| Database | localStorage only | MongoDB / PostgreSQL |
| Authentication | Name field only | Email + password + JWT |
| Matching | Self-comparison, 3-case logic | Multi-user, bidirectional algorithm |
| Communication | None | In-app messaging |
| Sessions | None | Schedulable learning sessions |
| Ratings | None | Post-session star ratings |
| Search | None | Keyword + filter search |
| Admin | None | Basic admin dashboard |

---

*End of Project Analysis — Swap2Learn v7*
