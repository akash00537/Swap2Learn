# Swap2Learn — Skill Compatibility Matching Algorithm
**Version:** 2.0 (7th Semester)  
**Live source:** `server/routes/matches.js`

> **Status:** Sections 3–9 preserve the original five-factor proposal for reference. The live algorithm and shipped workflow are documented under **Current Implementation and Scope**; remaining work is under **Architecture Roadmap**.

---

## 1. Purpose

The matching algorithm finds active users whose offered/wanted skills overlap with the current user's and sorts candidates by a compatibility score. This document records the intended design as well as the live implementation; the status of each is called out explicitly below.

The algorithm replaces the original single-character comparison (`offer[0] === request[0]`) with a principled, multi-factor approach that can be clearly explained and defended.

---

## 2. Inputs

| Input | Source | Description |
|---|---|---|
| `userId` | JWT token (authenticated user) | UUID of the student requesting matches |
| `user_skills_offered` | Database | Skills this user can teach + their proficiency level |
| `user_skills_wanted` | Database | Skills this user wants to learn + desired level |
| `user_availability` | Database | When the user is free (Weekdays / Weekends / Both) |
| `user_skills_offered` (others) | Database | What every other active user can teach |
| `user_skills_wanted` (others) | Database | What every other active user wants to learn |
| `user_availability` (others) | Database | When each candidate is free |
| `ratings` | Database | Star ratings (1–5) received by each candidate |

---

## 3. Original Target Design — Processing

### Phase 1 — Single SQL Query

One PostgreSQL CTE query collects all raw data in a **single database round-trip**:

```
my_offered  → skills the current user can teach
my_wanted   → skills the current user wants to learn
my_avail    → current user's availability slots

teach_matches → other users who WANT a skill the current user OFFERS
learn_matches → other users who OFFER a skill the current user WANTS
all_candidates → union of both sets

Final SELECT joins candidates with:
  - JSON_AGG of teach_pairs  (skill name, my proficiency, their desired level)
  - JSON_AGG of learn_pairs  (skill name, their proficiency, my desired level)
  - COUNT of availability day_type overlaps
  - JSON_AGG of candidate availability slots
  - AVG of candidate star ratings
```

All filter values use `$N` parameterised placeholders — **no string concatenation** — preventing SQL injection entirely.

### Phase 2 — Original JavaScript Scoring Proposal

After the query returns, JavaScript applies the five-factor formula to each candidate row and builds the result object. Keeping scoring in JavaScript makes it:
- Easy to read, test, and explain
- Independent of database dialect
- Simple to update without changing SQL

---

## 4. Original Proposed Scoring Formula

```
Compatibility Score = F1 + F2 + F3 + F4 + F5   (capped at 100)
```

### Factor 1 — Exchange Direction (max 40 pts)

This is the most important factor. A *true skill swap* (both users teach each other) is worth far more than a one-way relationship.

| Condition | Points |
|---|---|
| **Bidirectional** — I offer what they want AND they offer what I want | **40** |
| **One-way** — only one direction matches | **20** |

```javascript
// Bidirectional
if (hasTeach && hasLearn)  directionScore = 40;
// One-way
else                        directionScore = 20;
```

### Factor 2 — Skill Depth (max 20 pts)

Rewards users who have *multiple* overlapping skills — the breadth of the match.

| Additional skill pairs beyond the first | Points added |
|---|---|
| 0 extra pairs | 0 |
| 1 extra pair  | +5 |
| 2 extra pairs | +10 |
| 3 extra pairs | +15 |
| 4+ extra pairs | **20 (cap)** |

```javascript
const totalPairs = teachPairs.length + learnPairs.length;
const depthScore = Math.min((totalPairs - 1) * 5, 20);
```

### Factor 3 — Proficiency Compatibility (max 20 pts)

Measures how well the teacher's proficiency level suits the learner's needs for each skill pair.

**Raw score per pair (2, 6, or 10):**

| Teacher level vs Learner desired level | Raw score | Why |
|---|---|---|
| Teacher **higher** than learner | **10** | Ideal — teacher knows more |
| Teacher **same** as learner | **6** | Peer learning — still valuable |
| Teacher **lower** than learner | **2** | Sub-optimal but still a connection |

The raw scores are averaged across all pairs, then scaled from the 2–10 range to 0–20:

```javascript
// Per-pair raw score
function proficiencyScore(teacherLevel, learnerLevel) {
  const rank = { Beginner: 1, Intermediate: 2, Advanced: 3 };
  const t = rank[teacherLevel], l = rank[learnerLevel];
  if (t > l)   return 10;
  if (t === l) return 6;
  return 2;
}

// Scale average raw (2–10) → (0–20)
const profScore = Math.round(((avgRaw - 2) / 8) * 20);
```

### Factor 4 — Availability Overlap (max 15 pts)

Awards points when both users share at least one free time slot, making a real meeting feasible.

| Shared availability slots | Points |
|---|---|
| 0 | 0 |
| 1 | 10 |
| 2 or more | 15 |

```javascript
if      (overlapCount >= 2) availScore = 15;
else if (overlapCount === 1) availScore = 10;
```

A user with `day_type = 'Both'` counts as matching either Weekdays or Weekends.

### Factor 5 — Community Rating Bonus (max 5 pts)

Gives a small preference to candidates the community has rated highly — an implicit trust signal.

| Candidate's average star rating | Bonus |
|---|---|
| ≥ 4.5 ★ | +5 |
| ≥ 3.5 ★ | +3 |
| ≥ 2.5 ★ | +1 |
| No ratings yet | 0 |

---

## 5. Score Interpretation

| Score range | Label | Meaning |
|---|---|---|
| 80–100 | **Excellent Match** | Mutual swap, multi-skill overlap, compatible schedule |
| 60–79  | **Good Match** | Mostly compatible, minor gaps |
| 40–59  | **Fair Match** | One-way or single skill, limited schedule overlap |
| 0–39   | **Potential Match** | Marginal but worth exploring |

---

## 6. Output Fields

Each match result object contains:

| Field | Type | Description |
|---|---|---|
| `user_id` | UUID | Candidate's user ID |
| `username` | string | Candidate's username |
| `full_name` | string | Candidate's full name |
| `university` | string | Candidate's university |
| `profile_picture` | string | Avatar URL |
| `avg_rating` | number | Average star rating (null if none) |
| `availability` | array | Candidate's availability slots |
| `teach_skills` | array | Skills I can teach them |
| `learn_skills` | array | Skills I can learn from them |
| `teach_pairs` | array | Detailed pairs with proficiency levels |
| `learn_pairs` | array | Detailed pairs with proficiency levels |
| `exchange_type` | string | `bidirectional` / `i_teach` / `they_teach` |
| `offered_skill_id` | integer | Top skill ID (for sending a connect request) |
| `wanted_skill_id` | integer | Top skill ID (for sending a connect request) |
| `proficiency_label` | string | `Excellent` / `Good` / `Fair` / `Low` |
| `compatibility_score` | integer | Final score 0–100 |
| `score_breakdown` | object | `{ direction, depth, proficiency, availability, rating }` |
| `reason` | string | Human-readable explanation sentence |

Results are **sorted by `compatibility_score` descending**, then alphabetically by username.

---

## 7. Worked Example

**Setup:**

- **User A** (Alice): Offers *Python (Advanced)*, wants *Guitar (Beginner)*. Available: Weekdays.
- **User B** (Bob): Offers *Guitar (Intermediate)*, wants *Python (Beginner)*. Available: Weekdays. Avg rating: 4.7.

**Step-by-step calculation:**

**Factor 1 — Exchange Direction**
- Alice offers Python → Bob wants Python ✓ (teach direction)
- Bob offers Guitar → Alice wants Guitar ✓ (learn direction)
- Both directions match → **Bidirectional = 40 pts**

**Factor 2 — Skill Depth**
- Total pairs = 2 (one teach + one learn)
- Extra pairs beyond first = 2 − 1 = 1
- Depth score = 1 × 5 = **5 pts**

**Factor 3 — Proficiency Compatibility**
- Teach pair: Alice offers Python *Advanced*, Bob wants Python *Beginner* → teacher higher → raw = 10
- Learn pair: Bob offers Guitar *Intermediate*, Alice wants Guitar *Beginner* → teacher higher → raw = 10
- Average raw = (10 + 10) / 2 = 10
- Scaled = ((10 − 2) / 8) × 20 = (8/8) × 20 = **20 pts**

**Factor 4 — Availability Overlap**
- Alice: Weekdays. Bob: Weekdays. Overlap = 1 slot → **10 pts**

**Factor 5 — Community Rating Bonus**
- Bob's avg rating = 4.7 ≥ 4.5 → **5 pts**

**Total:** 40 + 5 + 20 + 10 + 5 = **80 pts** → **Excellent Match**

**Generated reason:**
> "Mutual skill swap: you can teach Python and learn Guitar. You share at least one availability slot. Your proficiency levels are well aligned. Highly rated by the community (4.7★)."

---

## 8. Security Properties

- All SQL uses `$N` placeholders — **no SQL injection possible**.
- Users are only matched against `is_active = TRUE` accounts.
- The current user is automatically excluded from their own results.
- Existing `pending` or `accepted` match requests are excluded — no duplicate requests.
- The `match_score` stored in `match_requests` is the value computed here, not client-supplied.

---

## 9. Original Performance Notes

- Phase 1 is a single SQL query using CTEs — PostgreSQL optimises this as one execution plan.
- `JSON_AGG ... FILTER` aggregates all skill pairs and availability in the same pass.
- Indexes on `user_skills_offered(skill_id)`, `user_skills_wanted(skill_id)`, and `user_availability(user_id)` ensure the join is efficient even with large user tables.
- Phase 2 (JavaScript scoring) is O(n) where n is the number of candidates — extremely fast.

---

*End of Matching Algorithm Documentation — Swap2Learn v7*

---

## Current Implementation and Scope

The live endpoint is `GET /api/matches` in `server/routes/matches.js`. PostgreSQL filters active candidates to overlapping offered/wanted skills, excludes the current user and blocked users, scores and sorts candidates in SQL, then returns one page. The API defaults to 20 results, accepts limits up to 50, and returns `results`, `page`, `limit`, `total`, and `hasMore`. Ordering is stable by score descending, username, then user ID.

The live score totals 100 possible points:

| Factor | Current points |
|---|---:|
| Reciprocal skill overlap | 40 |
| One-way skill overlap | 20 |
| Additional matching pairs | 5 each, capped at 20 |
| Teacher proficiency vs learner's desired level | Average pair score scaled to 0–10 |
| Availability overlap | 0, 10, or 15 |
| Existing average rating | 0, 1, 3, or 5 |
| Completed sessions | 2 per session, capped at 10 |

For each matched skill direction, a teacher above the requested level scores 10, equal scores 6, and below scores 2; the average is scaled to 0–10. The score is capped at 100. Evidence links are shown as **unverified** and do not yet add trust points. The score is a compatibility heuristic, not a measured probability of success.

Availability requires a matching day pattern (`Weekdays`, `Weekends`, or `Both`). When both users specify time ranges, those ranges must intersect; an empty/flexible range can overlap any time. Match requests revalidate that selected skill IDs are still offered by the teacher and wanted by the learner before creating the request.

Skill levels and completed sessions are live matching inputs. Offered-skill evidence can be attached and displayed, but it is not independently reviewed. Attendance history, no-show/cancellation metrics, verified evidence, and admin review are not yet ranking inputs.

Accepted matches can schedule sessions with a selected skill direction, timezone-aware time, duration, learning goal, agenda, and optional HTTPS meeting link. Either participant can accept, decline, reschedule, cancel, or flag an issue. Both participants must confirm that a session happened before feedback unlocks. Learner-to-teacher and teacher-to-learner feedback is blind until both submit; overall satisfaction creates the session rating. Confirmed sessions get durable in-app reminders about 24 hours and one hour before start. The product does not provide built-in video calling or an admin dispute-resolution console.

## Architecture Roadmap

This is the end-to-end product flow. Items marked as not yet live above remain future work.

### 1. Signup, Profile, and Skill Evidence

Signup collects name, email, and password. Email OTP confirms access to any valid email; university affiliation is optional. Users then add skills they offer and want, with a self-reported level of Beginner, Intermediate, or Advanced.

Skills are explicitly labelled **self-reported**. Offered skills can include a portfolio, GitHub, certificate, project, or demo URL. Evidence is not automatically verified and does not prove ability. Future work: moderation/verification states and skill-specific peer endorsements.

### 2. Candidate Retrieval and Ranking

Use skill indexes to retrieve only users offering the requested skill. Filter inactive users, self-matches, and blocked relationships before scoring. Check the reverse direction to distinguish reciprocal matches from useful one-way matches. Consider proficiency, overlapping availability, and demonstrated trust only when supported by recorded data.

The live score weights are listed above. A future evaluation may compare alternatives; do not ship alternate weights without testing completed-session satisfaction and match outcomes.

| Proposed factor | Initial weight |
|---|---:|
| Skill compatibility | 40% |
| Reciprocal match | 20% |
| Proficiency compatibility | 10% |
| Availability | 10% |
| Trust evidence | 10% |
| Previous successful sessions | 5% |
| Ratings and reviews | 5% |

Keep one-way matches in results and rank reciprocal matches higher. Current pages load 20 by default (up to 50 per API request); score-aware pagination is implemented with SQL `LIMIT/OFFSET` and stable ordering. Consider keyset pagination only if measurements show deep-page offsets are slow.

### 3. Request and Session Scheduling

After a match request is accepted, either participant can propose a session with a date/time, timezone, duration, learning goal, and agenda. The other participant accepts or proposes a change. Only an agreed proposal becomes confirmed. Send in-app reminders before the scheduled time.

An optional meeting URL can point to Google Meet, Zoom, or another service. This avoids building and operating video infrastructure initially. A built-in call can be considered later if usage justifies a managed video provider.

Suggested session states: `proposed`, `confirmed`, `rescheduled`, `in_progress`, `completed`, `cancelled`, `no_show`, and `disputed`.

### 4. Completion, Feedback, and Trust

After a session, each participant independently confirms whether it happened. Only mutual confirmation marks it completed and unlocks feedback. If either reports a problem, keep the session out of success metrics and provide a dispute/report path rather than awarding an automatic rating.

Collect feedback in both directions:

| Learner rates teacher | Teacher rates learner |
|---|---|
| Teaching clarity | Participation |
| Skill accuracy | Engagement |
| Communication | Reliability |
| Learning goal achieved | Attendance |
| Overall satisfaction | Overall satisfaction |

Use verified completed sessions, feedback, and evidence to show separate indicators such as skill-specific peer endorsements and exchange reliability. Do not present self-reported levels as verified, and do not let a global star rating stand in for proof of skill.

### 5. Database and Growth Plan

Keep PostgreSQL as the source of truth. Add indexes that match candidate lookup and request history, especially skill IDs on offered/wanted records and `(requester_id, created_at)` for daily request limits. Use `EXPLAIN ANALYZE` and slow-query monitoring to confirm index usefulness.

The current match endpoint limits returned rows and ranks filtered candidates in SQL, but PostgreSQL still scores the full compatible candidate pool to compute a globally correct order and total count. Measure query plans and candidate-pool size before adding background matching or caching. Keep the existing pool; introduce additional infrastructure only when measurements justify it.

Suggested delivery order:

1. Add evidence review states, moderator tooling, and skill-specific peer endorsements.
2. Add attendance/no-show metrics and evaluate their effect on candidate ranking.
3. Add a dispute review workflow and session reminder delivery monitoring.
4. Compare the live scoring weights with observed learning-goal and satisfaction outcomes.

```mermaid
flowchart TD
  A[Signup and verify email] --> B[Create profile]
  B --> C[Add offered and wanted skills]
  C --> D[Self-reported level and optional evidence]
  D --> E[Indexed candidate retrieval]
  E --> F[Reciprocity, level, availability, trust scoring]
  F --> G[Ranked paginated matches]
  G --> H[Request accepted]
  H --> I[Agree on time, timezone, goal, and agenda]
  I --> J[Session with optional external meeting link]
  J --> K[Both confirm completion]
  K --> L[Two-way feedback and rating]
  L --> M[Update evidence-based trust signals]
  M --> E
```
