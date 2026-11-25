# Swap2Learn — Database Design
**Version:** 7th Semester  
**Database:** PostgreSQL  
**Migration file:** `server/migrations/001_initial_schema.sql`

---

## Table of Contents

1. [Entity Relationship Overview](#entity-relationship-overview)
2. [Tables](#tables)
   - [users](#1-users)
   - [user_profiles](#2-user_profiles)
   - [skill_categories](#3-skill_categories)
   - [skills](#4-skills)
   - [user_skills_offered](#5-user_skills_offered)
   - [user_skills_wanted](#6-user_skills_wanted)
   - [user_availability](#7-user_availability)
   - [match_requests](#8-match_requests)
   - [notifications](#9-notifications)
   - [sessions](#10-sessions)
   - [ratings](#11-ratings)
   - [messages](#12-messages)
   - [refresh_tokens](#13-refresh_tokens)
   - [_migrations](#14-_migrations)
3. [Relationships Summary](#relationships-summary)
4. [Indexes](#indexes)
5. [Constraints & Business Rules](#constraints--business-rules)
6. [Design Decisions](#design-decisions)

---

## Entity Relationship Overview

```
skill_categories ──< skills
                          │
              ┌───────────┼───────────┐
              │           │           │
     user_skills_offered  │  user_skills_wanted
              │           │           │
users ────────┤           │           │
   │          └───────────┘           │
   │                                  │
   ├──── user_profiles (1:1)          │
   ├──── user_availability            │
   ├──── notifications                │
   ├──── refresh_tokens               │
   │                                  │
   └──── match_requests (requester / addressee)
                  │
                  ├──── messages
                  ├──── sessions
                           │
                           └──── ratings (rater / ratee → users)
```

---

## Tables

---

### 1. `users`

**Purpose:** Core identity table. One row per registered student. Stores credentials and account status only — all profile details live in `user_profiles`.

| Column          | Type           | Nullable | Default              | Notes                              |
|-----------------|----------------|----------|----------------------|------------------------------------|
| `id`            | `UUID`         | NOT NULL | `gen_random_uuid()`  | **Primary Key**                    |
| `email`         | `VARCHAR(255)` | NOT NULL | —                    | Unique, stored lowercase           |
| `password_hash` | `VARCHAR(255)` | NOT NULL | —                    | bcrypt hash, never plain-text      |
| `username`      | `VARCHAR(100)` | NOT NULL | —                    | Unique, case-insensitive index     |
| `is_active`     | `BOOLEAN`      | NOT NULL | `TRUE`               | Soft-delete flag                   |
| `created_at`    | `TIMESTAMPTZ`  | NOT NULL | `NOW()`              | Auto-set on insert                 |
| `updated_at`    | `TIMESTAMPTZ`  | NOT NULL | `NOW()`              | Auto-updated via trigger           |

**Primary Key:** `id`  
**Unique Constraints:** `LOWER(email)`, `LOWER(username)`  
**Trigger:** `set_users_updated_at` — fires `BEFORE UPDATE`

---

### 2. `user_profiles`

**Purpose:** Extended profile data for each user. Separated from `users` so the auth table stays lean and profile fields can evolve independently. Created automatically when a user registers.

| Column            | Type           | Nullable | Default             | Notes                              |
|-------------------|----------------|----------|---------------------|------------------------------------|
| `id`              | `UUID`         | NOT NULL | `gen_random_uuid()` | **Primary Key**                    |
| `user_id`         | `UUID`         | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE) |
| `full_name`       | `VARCHAR(150)` | YES      | NULL                |                                    |
| `bio`             | `TEXT`         | YES      | NULL                | Free-text self-description         |
| `university`      | `VARCHAR(200)` | YES      | NULL                |                                    |
| `department`      | `VARCHAR(200)` | YES      | NULL                |                                    |
| `semester`        | `SMALLINT`     | YES      | NULL                | CHECK: 1–12                        |
| `profile_picture` | `VARCHAR(500)` | YES      | NULL                | URL or relative path               |
| `created_at`      | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             |                                    |
| `updated_at`      | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             | Auto-updated via trigger           |

**Primary Key:** `id`  
**Foreign Keys:** `user_id → users.id` ON DELETE CASCADE  
**Unique Constraint:** `user_id` (enforces 1:1 with users)  
**Trigger:** `set_user_profiles_updated_at`

---

### 3. `skill_categories`

**Purpose:** Controlled taxonomy for grouping skills (e.g. Programming, Music, Languages). Prevents free-text chaos and enables category-based filtering and matching.

| Column        | Type           | Nullable | Default  | Notes                         |
|---------------|----------------|----------|----------|-------------------------------|
| `id`          | `SERIAL`       | NOT NULL | auto-inc | **Primary Key**               |
| `name`        | `VARCHAR(100)` | NOT NULL | —        | Unique, case-insensitive      |
| `description` | `TEXT`         | YES      | NULL     |                               |
| `created_at`  | `TIMESTAMPTZ`  | NOT NULL | `NOW()`  |                               |

**Primary Key:** `id`  
**Unique Constraint:** `LOWER(name)`  
**Seeded with 12 default categories** on first migration.

---

### 4. `skills`

**Purpose:** Normalised master list of skill names. A single canonical row per skill (e.g. "Python") shared across all users. Prevents duplicate skill entries like "python", "Python", "PYTHON".

| Column        | Type           | Nullable | Default  | Notes                                          |
|---------------|----------------|----------|----------|------------------------------------------------|
| `id`          | `SERIAL`       | NOT NULL | auto-inc | **Primary Key**                                |
| `name`        | `VARCHAR(150)` | NOT NULL | —        | Unique, case-insensitive via index             |
| `category_id` | `INTEGER`      | YES      | NULL     | **FK → skill_categories.id** (SET NULL)       |
| `created_at`  | `TIMESTAMPTZ`  | NOT NULL | `NOW()`  |                                                |

**Primary Key:** `id`  
**Foreign Keys:** `category_id → skill_categories.id` ON DELETE SET NULL  
**Unique Constraint:** `LOWER(name)`

---

### 5. `user_skills_offered`

**Purpose:** Records which skills a user can teach. Supports multiple skills per user. Uses an upsert pattern so updating proficiency on an existing skill is idempotent.

| Column             | Type           | Nullable | Default             | Notes                                  |
|--------------------|----------------|----------|---------------------|----------------------------------------|
| `id`               | `UUID`         | NOT NULL | `gen_random_uuid()` | **Primary Key**                        |
| `user_id`          | `UUID`         | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)    |
| `skill_id`         | `INTEGER`      | NOT NULL | —                   | **FK → skills.id** (CASCADE DELETE)   |
| `proficiency_level`| `VARCHAR(20)`  | NOT NULL | —                   | CHECK: Beginner / Intermediate / Advanced |
| `description`      | `TEXT`         | YES      | NULL                | Optional extra detail                  |
| `created_at`       | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             |                                        |
| `updated_at`       | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             | Auto-updated via trigger               |

**Primary Key:** `id`  
**Foreign Keys:** `user_id → users.id` CASCADE, `skill_id → skills.id` CASCADE  
**Unique Constraint:** `(user_id, skill_id)` — one entry per user-skill pair  
**Trigger:** `set_user_skills_offered_updated_at`

---

### 6. `user_skills_wanted`

**Purpose:** Records which skills a user wants to learn. Mirror of `user_skills_offered` for the demand side of the skill swap.

| Column          | Type           | Nullable | Default             | Notes                                       |
|-----------------|----------------|----------|---------------------|---------------------------------------------|
| `id`            | `UUID`         | NOT NULL | `gen_random_uuid()` | **Primary Key**                             |
| `user_id`       | `UUID`         | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)         |
| `skill_id`      | `INTEGER`      | NOT NULL | —                   | **FK → skills.id** (CASCADE DELETE)        |
| `desired_level` | `VARCHAR(20)`  | NOT NULL | `'Beginner'`        | CHECK: Beginner / Intermediate / Advanced   |
| `created_at`    | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             |                                             |
| `updated_at`    | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             | Auto-updated via trigger                    |

**Primary Key:** `id`  
**Foreign Keys:** `user_id → users.id` CASCADE, `skill_id → skills.id` CASCADE  
**Unique Constraint:** `(user_id, skill_id)`  
**Trigger:** `set_user_skills_wanted_updated_at`

---

### 7. `user_availability`

**Purpose:** Stores when a user is available to exchange skills. Multiple rows per user allow flexible scheduling (e.g. Weekdays-Morning AND Weekends-Evening). Used as a bonus factor in match scoring.

| Column       | Type          | Nullable | Default             | Notes                                      |
|--------------|---------------|----------|---------------------|--------------------------------------------|
| `id`         | `UUID`        | NOT NULL | `gen_random_uuid()` | **Primary Key**                            |
| `user_id`    | `UUID`        | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)        |
| `day_type`   | `VARCHAR(20)` | NOT NULL | —                   | CHECK: Weekdays / Weekends / Both          |
| `time_slot`  | `VARCHAR(50)` | YES      | NULL                | e.g. Morning, Evening, Flexible            |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()`             |                                            |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()`             | Auto-updated via trigger                   |

**Primary Key:** `id`  
**Foreign Keys:** `user_id → users.id` CASCADE  
**Unique Constraint:** `(user_id, day_type, time_slot)` — prevents duplicate slots  
**Trigger:** `set_user_availability_updated_at`

---

### 8. `match_requests`

**Purpose:** Central table for peer connection requests. One row represents a request from `requester` to `addressee` to swap a specific offered skill for a wanted skill. Drives the entire matching workflow.

| Column             | Type          | Nullable | Default             | Notes                                             |
|--------------------|---------------|----------|---------------------|---------------------------------------------------|
| `id`               | `UUID`        | NOT NULL | `gen_random_uuid()` | **Primary Key**                                   |
| `requester_id`     | `UUID`        | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)               |
| `addressee_id`     | `UUID`        | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)               |
| `offered_skill_id` | `INTEGER`     | YES      | NULL                | **FK → skills.id** (SET NULL)                    |
| `wanted_skill_id`  | `INTEGER`     | YES      | NULL                | **FK → skills.id** (SET NULL)                    |
| `match_score`      | `SMALLINT`    | YES      | NULL                | CHECK: 0–100, computed by matching algorithm      |
| `status`           | `VARCHAR(20)` | NOT NULL | `'pending'`         | CHECK: pending / accepted / rejected / cancelled  |
| `message`          | `TEXT`        | YES      | NULL                | Optional note from requester                      |
| `created_at`       | `TIMESTAMPTZ` | NOT NULL | `NOW()`             |                                                   |
| `updated_at`       | `TIMESTAMPTZ` | NOT NULL | `NOW()`             | Auto-updated via trigger                          |

**Primary Key:** `id`  
**Foreign Keys:**
- `requester_id → users.id` CASCADE
- `addressee_id → users.id` CASCADE
- `offered_skill_id → skills.id` SET NULL
- `wanted_skill_id → skills.id` SET NULL

**Unique Constraint:** `(requester_id, addressee_id, offered_skill_id, wanted_skill_id)`  
**Check Constraint:** `requester_id <> addressee_id` — prevents self-requests  
**Trigger:** `set_match_requests_updated_at`

---

### 9. `notifications`

**Purpose:** In-app notification inbox per user. Created automatically by the backend whenever a significant event occurs (new match request, message received, session scheduled, rating received).

| Column         | Type           | Nullable | Default             | Notes                                                                   |
|----------------|----------------|----------|---------------------|-------------------------------------------------------------------------|
| `id`           | `UUID`         | NOT NULL | `gen_random_uuid()` | **Primary Key**                                                         |
| `user_id`      | `UUID`         | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE) — recipient                         |
| `type`         | `VARCHAR(50)`  | NOT NULL | —                   | CHECK: match_request / match_accepted / match_rejected / new_message / session_scheduled / session_reminder / rating_received / system |
| `title`        | `VARCHAR(255)` | NOT NULL | —                   | Short heading                                                           |
| `body`         | `TEXT`         | YES      | NULL                | Full notification text                                                  |
| `is_read`      | `BOOLEAN`      | NOT NULL | `FALSE`             | Read/unread state                                                       |
| `reference_id` | `UUID`         | YES      | NULL                | Optional soft-link to related record (match, session, etc.)             |
| `created_at`   | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             |                                                                         |

**Primary Key:** `id`  
**Foreign Keys:** `user_id → users.id` CASCADE  
**Note:** `reference_id` is intentionally not a hard FK — it can reference different tables depending on `type`, keeping the schema flexible without a polymorphic FK.

---

### 10. `sessions`

**Purpose:** A scheduled learning/exchange session within an accepted match. Tracks date, time, location, and completion status. Required before a rating can be submitted.

| Column             | Type           | Nullable | Default             | Notes                                           |
|--------------------|----------------|----------|---------------------|-------------------------------------------------|
| `id`               | `UUID`         | NOT NULL | `gen_random_uuid()` | **Primary Key**                                 |
| `match_request_id` | `UUID`         | NOT NULL | —                   | **FK → match_requests.id** (CASCADE DELETE)    |
| `scheduled_at`     | `TIMESTAMPTZ`  | NOT NULL | —                   | When the session is/was due                     |
| `duration_minutes` | `SMALLINT`     | YES      | `60`                |                                                 |
| `location`         | `VARCHAR(300)` | YES      | NULL                | "Online", "Library Room 3", etc.                |
| `meeting_link`     | `VARCHAR(500)` | YES      | NULL                | Video call URL                                  |
| `status`           | `VARCHAR(20)`  | NOT NULL | `'scheduled'`       | CHECK: scheduled / completed / cancelled / no_show |
| `notes`            | `TEXT`         | YES      | NULL                |                                                 |
| `created_at`       | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             |                                                 |
| `updated_at`       | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             | Auto-updated via trigger                        |

**Primary Key:** `id`  
**Foreign Keys:** `match_request_id → match_requests.id` CASCADE  
**Trigger:** `set_sessions_updated_at`

---

### 11. `ratings`

**Purpose:** Post-session feedback. Each participant rates the other after a completed session. Enforces one rating per rater per session via a unique constraint.

| Column       | Type          | Nullable | Default             | Notes                                      |
|--------------|---------------|----------|---------------------|--------------------------------------------|
| `id`         | `UUID`        | NOT NULL | `gen_random_uuid()` | **Primary Key**                            |
| `session_id` | `UUID`        | NOT NULL | —                   | **FK → sessions.id** (CASCADE DELETE)     |
| `rater_id`   | `UUID`        | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)        |
| `ratee_id`   | `UUID`        | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)        |
| `score`      | `SMALLINT`    | NOT NULL | —                   | CHECK: 1–5                                 |
| `feedback`   | `TEXT`        | YES      | NULL                | Optional written review                    |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()`             |                                            |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | `NOW()`             | Auto-updated via trigger                   |

**Primary Key:** `id`  
**Foreign Keys:**
- `session_id → sessions.id` CASCADE
- `rater_id → users.id` CASCADE
- `ratee_id → users.id` CASCADE

**Unique Constraint:** `(session_id, rater_id)` — one rating per rater per session  
**Check Constraint:** `rater_id <> ratee_id`  
**Trigger:** `set_ratings_updated_at`

---

### 12. `messages`

**Purpose:** Chat messages between two users within an accepted match. Append-only; messages are never edited or deleted (soft read-state via `is_read`).

| Column             | Type          | Nullable | Default             | Notes                                        |
|--------------------|---------------|----------|---------------------|----------------------------------------------|
| `id`               | `UUID`        | NOT NULL | `gen_random_uuid()` | **Primary Key**                              |
| `match_request_id` | `UUID`        | NOT NULL | —                   | **FK → match_requests.id** (CASCADE DELETE) |
| `sender_id`        | `UUID`        | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)          |
| `body`             | `TEXT`        | NOT NULL | —                   | CHECK: `LENGTH(TRIM(body)) > 0`              |
| `is_read`          | `BOOLEAN`     | NOT NULL | `FALSE`             |                                              |
| `created_at`       | `TIMESTAMPTZ` | NOT NULL | `NOW()`             | Used as cursor for pagination                |

**Primary Key:** `id`  
**Foreign Keys:**
- `match_request_id → match_requests.id` CASCADE
- `sender_id → users.id` CASCADE

---

### 13. `refresh_tokens`

**Purpose:** Server-side storage of hashed JWT refresh tokens. Enables true logout (token revocation) and rotation on every refresh. Prevents a stolen token from being reused after the user logs out.

| Column       | Type           | Nullable | Default             | Notes                                        |
|--------------|----------------|----------|---------------------|----------------------------------------------|
| `id`         | `UUID`         | NOT NULL | `gen_random_uuid()` | **Primary Key**                              |
| `user_id`    | `UUID`         | NOT NULL | —                   | **FK → users.id** (CASCADE DELETE)          |
| `token_hash` | `VARCHAR(255)` | NOT NULL | —                   | bcrypt hash of the actual refresh token      |
| `expires_at` | `TIMESTAMPTZ`  | NOT NULL | —                   | Set to 7 days from issue time                |
| `revoked`    | `BOOLEAN`      | NOT NULL | `FALSE`             | Set to TRUE on logout or rotation            |
| `created_at` | `TIMESTAMPTZ`  | NOT NULL | `NOW()`             |                                              |

**Primary Key:** `id`  
**Foreign Keys:** `user_id → users.id` CASCADE  
**Unique Constraint:** `token_hash`

---

### 14. `_migrations`

**Purpose:** Internal migration tracking table. Created and managed by `server/config/migrate.js`. Prevents a SQL file from being applied twice.

| Column       | Type           | Nullable | Default  | Notes           |
|--------------|----------------|----------|----------|-----------------|
| `id`         | `SERIAL`       | NOT NULL | auto-inc | **Primary Key** |
| `filename`   | `VARCHAR(255)` | NOT NULL | —        | Unique          |
| `applied_at` | `TIMESTAMPTZ`  | NOT NULL | `NOW()`  |                 |

---

## Relationships Summary

| Relationship | Type | Description |
|---|---|---|
| `users` → `user_profiles` | 1 : 1 | Every user has exactly one profile row (created on register) |
| `users` → `user_skills_offered` | 1 : many | A user can offer multiple skills |
| `users` → `user_skills_wanted` | 1 : many | A user can want multiple skills |
| `users` → `user_availability` | 1 : many | A user can have multiple availability slots |
| `skill_categories` → `skills` | 1 : many | A category groups many skills |
| `skills` → `user_skills_offered` | 1 : many | A skill can be offered by many users |
| `skills` → `user_skills_wanted` | 1 : many | A skill can be wanted by many users |
| `users` → `match_requests` (requester) | 1 : many | A user can send many match requests |
| `users` → `match_requests` (addressee) | 1 : many | A user can receive many match requests |
| `match_requests` → `sessions` | 1 : many | An accepted match can have multiple sessions |
| `sessions` → `ratings` | 1 : 2 | Each session produces at most 2 ratings (one per participant) |
| `match_requests` → `messages` | 1 : many | An accepted match has a message thread |
| `users` → `notifications` | 1 : many | A user receives many notifications |
| `users` → `refresh_tokens` | 1 : many | A user can have multiple active device sessions |

---

## Indexes

| Table | Index | Type | Purpose |
|---|---|---|---|
| `users` | `idx_users_email` | UNIQUE | Fast email login lookup |
| `users` | `idx_users_username` | UNIQUE | Fast username lookup |
| `user_profiles` | `idx_user_profiles_user_id` | B-tree | Profile join |
| `skill_categories` | `idx_skill_categories_name` | UNIQUE | Prevent duplicate categories |
| `skills` | `idx_skills_name` | UNIQUE | Prevent duplicate skills, ILIKE search |
| `skills` | `idx_skills_category` | B-tree | Filter skills by category |
| `user_skills_offered` | `idx_user_skills_offered_user` | B-tree | Fetch a user's offered skills |
| `user_skills_offered` | `idx_user_skills_offered_skill` | B-tree | Find users who offer a skill |
| `user_skills_wanted` | `idx_user_skills_wanted_user` | B-tree | Fetch a user's wanted skills |
| `user_skills_wanted` | `idx_user_skills_wanted_skill` | B-tree | Find users who want a skill |
| `user_availability` | `idx_user_availability_user` | B-tree | Fetch a user's availability |
| `match_requests` | `idx_match_requests_requester` | B-tree | Requests sent by a user |
| `match_requests` | `idx_match_requests_addressee` | B-tree | Requests received by a user |
| `match_requests` | `idx_match_requests_status` | B-tree | Filter by status |
| `notifications` | `idx_notifications_user` | B-tree | Fetch a user's notifications |
| `notifications` | `idx_notifications_unread` | Partial | Fast unread count (WHERE is_read=FALSE) |
| `sessions` | `idx_sessions_match` | B-tree | Sessions for a match |
| `sessions` | `idx_sessions_scheduled` | B-tree | Sort/filter by date |
| `sessions` | `idx_sessions_status` | B-tree | Filter by status |
| `ratings` | `idx_ratings_session` | B-tree | Ratings for a session |
| `ratings` | `idx_ratings_ratee` | B-tree | Ratings received by a user |
| `messages` | `idx_messages_match` | B-tree | Conversation thread |
| `messages` | `idx_messages_sender` | B-tree | Messages sent by a user |
| `messages` | `idx_messages_unread` | Partial | Unread messages per conversation |
| `refresh_tokens` | `idx_refresh_tokens_user` | B-tree | Tokens per user |
| `refresh_tokens` | `idx_refresh_tokens_expires` | B-tree | Expiry cleanup job |

---

## Constraints & Business Rules

| Rule | Enforced By |
|---|---|
| Email must be unique (case-insensitive) | `UNIQUE INDEX` on `LOWER(email)` |
| Username must be unique (case-insensitive) | `UNIQUE INDEX` on `LOWER(username)` |
| Skill names are unique (case-insensitive) | `UNIQUE INDEX` on `LOWER(name)` |
| A user cannot offer the same skill twice | `UNIQUE (user_id, skill_id)` on `user_skills_offered` |
| A user cannot want the same skill twice | `UNIQUE (user_id, skill_id)` on `user_skills_wanted` |
| A user cannot send duplicate match requests | `UNIQUE (requester_id, addressee_id, offered_skill_id, wanted_skill_id)` |
| A user cannot send a request to themselves | `CHECK (requester_id <> addressee_id)` |
| Match score must be 0–100 | `CHECK (match_score BETWEEN 0 AND 100)` |
| Proficiency must be a valid level | `CHECK (proficiency_level IN ('Beginner','Intermediate','Advanced'))` |
| Session status must be a valid value | `CHECK (status IN ('scheduled','completed','cancelled','no_show'))` |
| Rating score must be 1–5 | `CHECK (score BETWEEN 1 AND 5)` |
| A rater cannot rate themselves | `CHECK (rater_id <> ratee_id)` |
| One rating per rater per session | `UNIQUE (session_id, rater_id)` |
| Messages cannot be empty | `CHECK (LENGTH(TRIM(body)) > 0)` |
| Semester must be 1–12 | `CHECK (semester BETWEEN 1 AND 12)` |
| Availability day_type must be valid | `CHECK (day_type IN ('Weekdays','Weekends','Both'))` |
| Cascading deletes preserve referential integrity | `ON DELETE CASCADE` on all child tables |
| `updated_at` is always current | `BEFORE UPDATE` trigger on all mutable tables |
| Passwords are never stored as plain text | Enforced at application layer (bcrypt, 12 rounds) |
| Refresh tokens are hashed before storage | Enforced at application layer (bcrypt, 10 rounds) |

---

## Design Decisions

**Why PostgreSQL over MongoDB?**  
The data model is highly relational — users, skills, matches, sessions, and ratings are tightly linked with referential integrity requirements. PostgreSQL's foreign keys, check constraints, and partial indexes are a better fit than a document store.

**Why UUID primary keys?**  
UUIDs prevent ID enumeration attacks (a sequential integer ID exposes the total number of records). They also allow IDs to be generated client-side if needed in future, and simplify multi-region merges.

**Why separate `users` and `user_profiles`?**  
The `users` table is the authentication surface — kept minimal and stable. The `user_profiles` table can grow freely (new columns, optional fields) without touching the auth schema. It also makes `SELECT` on the auth path fast by keeping the row narrow.

**Why a normalised `skills` master table?**  
Storing skill names as free text in `user_skills_offered`/`user_skills_wanted` would make matching unreliable ("Python" vs "python" vs "Python 3"). A shared `skills` table with a case-insensitive unique index ensures a canonical form and enables reliable bidirectional matching.

**Why is `notifications.reference_id` not a hard FK?**  
Notifications can reference different entity types (match requests, sessions, ratings). A hard FK would require a separate notification table per entity type, or a polymorphic FK pattern that PostgreSQL does not natively support cleanly. A soft UUID reference with an `type` enum field is the pragmatic choice here.

**Why store refresh tokens server-side?**  
A pure JWT system has no way to invalidate tokens before expiry — logout is cosmetic. Storing a bcrypt hash of the refresh token and checking it on every refresh allows true revocation on logout, password change, or suspicious activity detection.

**Why `ON DELETE CASCADE` everywhere?**  
If a user account is deleted (or deactivated and later purged), all their data should go with it cleanly. Cascades prevent orphaned rows and eliminate the need for multi-step application-layer cleanup.

---

*End of Database Design — Swap2Learn v7*
