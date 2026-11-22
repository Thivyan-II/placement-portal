# Campus Placement Portal with Interview Scheduler

A full-stack placement portal for a college Training & Placement cell, built for **CSA406 / CSA409 Full Stack Development**.

* **API:** Node.js, Express 5, PostgreSQL (Sequelize), MongoDB (Mongoose), JWT, Joi, multer, pino, Swagger
* **Client:** React 19 + Vite, React Router, Axios, Tailwind CSS
* **The hard part:** interview-slot booking under contention. When 50 students hit "Book" on the same slot at the same
  moment, exactly one succeeds (`201`) and 49 get a clean `409`. The booking runs in a transaction with
  `SELECT … FOR UPDATE`, and a `UNIQUE(slot_id)` constraint backs it up.

**Live demo**

| | URL |
|---|---|
| Client | https://placement-client-3cj4.onrender.com |
| API | https://placement-api-obi4.onrender.com/api/v1 |
| API docs (Swagger) | https://placement-api-obi4.onrender.com/api/docs |
| Health | https://placement-api-obi4.onrender.com/health |

Hosted on Render's free tier: the API sleeps when idle, so the first request can take up to a minute. Demo accounts
are listed in [section 1](#seeded-accounts). Concurrency proof run against the live deployment:
[`docs/concurrency-output-live.txt`](docs/concurrency-output-live.txt).

```
.
├── server/                 Express API
│   ├── src/
│   │   ├── app.js          middleware pipeline (request ID → logging → helmet → CORS → JSON → routes → errors)
│   │   ├── config/         env loading, logger, RBAC seed definitions
│   │   ├── db/             Sequelize + Mongoose connections
│   │   ├── models/         relational schema (PostgreSQL)
│   │   ├── mongo/          AuditLog, Notification (MongoDB)
│   │   ├── middleware/     requestId, authenticate, authorize, validate, upload, rate limits, errorHandler
│   │   ├── services/       booking transaction, application state machine, scoping helpers, audit
│   │   ├── routes/         /api/v1 resources
│   │   └── docs/openapi.yaml
│   ├── scripts/            sync, seed, explain, concurrent-booking
│   ├── postman/            Postman collection
│   └── Dockerfile
├── client/                 React app (Vite)
├── docs/                   index justification, EXPLAIN output, concurrency proof
├── docker-compose.yml      Postgres + Mongo + API
└── render.yaml             Render blueprint (API + static client + Postgres)
```

---

## 1. Running it locally

### Prerequisites
Node.js 20+, PostgreSQL 14+, MongoDB 6+ (or Docker, see below).

### API

```bash
cd server
npm install
cp .env.example .env          # then edit: PGPASSWORD, PGPORT, JWT_ACCESS_SECRET
npm run db:reset              # creates DB if missing, (re)creates tables, seeds ~20k students
npm run dev                   # http://localhost:4000  ·  docs at http://localhost:4000/api/docs
```

Generate a JWT secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

### Client

```bash
cd client
npm install
cp .env.example .env          # VITE_API_URL=http://localhost:4000/api/v1
npm run dev                   # http://localhost:5173
```

### Seeded accounts

All seeded accounts use the password **`Password@123`**.

| Role | Email | Notes |
|---|---|---|
| TPO Admin | `tpo@campus.edu` | approves jobs, manages users/companies, audit log, stats |
| Recruiter | `recruiter@acme.com` | owns *Concurrency Demo – SDE Intern* (60 shortlisted applicants, 6 slots) |
| Recruiter | `recruiter@globex.com`, `recruiter@initech.com`, … | one per seeded company |
| Student | `student1@campus.edu` … `student20000@campus.edu` | `student1`–`student60` are SHORTLISTED for the demo job |

Seeded students have no resume, so they must upload one (Profile page) before applying to a new job.

### With Docker

```bash
echo "JWT_ACCESS_SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")" > .env
docker compose up -d --build      # API creates tables and seeds demo data on first start
```

### Useful scripts (in `server/`)

| Command | What it does |
|---|---|
| `npm run db:reset` | Drop & recreate schema, then seed (development only; refuses in production) |
| `npm run explain` | Before/after `EXPLAIN ANALYZE` for the indexed queries → `docs/explain-output.txt` |
| `npm run demo:concurrency` | Fires 50 simultaneous bookings at one slot → `docs/concurrency-output.txt` |

---

## 2. ER diagram

```mermaid
erDiagram
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : "granted by"
    roles ||--o{ users : has
    users ||--o{ refresh_tokens : owns
    users ||--o| students : "is a"
    users ||--o| recruiters : "is a"
    companies ||--o{ recruiters : employs
    companies ||--o{ jobs : posts
    users ||--o{ jobs : "created by"
    jobs ||--|{ job_branches : "open to"
    jobs ||--o{ applications : receives
    students ||--o{ applications : submits
    jobs ||--o{ interview_slots : schedules
    interview_slots ||--o| slot_bookings : "booked by (UNIQUE slot_id)"
    applications ||--o| slot_bookings : "holds (UNIQUE application_id)"

    roles {
        int id PK
        string name UK
    }
    permissions {
        int id PK
        string code UK
    }
    role_permissions {
        int role_id PK,FK
        int permission_id PK,FK
    }
    users {
        int id PK
        string email UK
        string password_hash
        string full_name
        int role_id FK
        bool is_active
    }
    refresh_tokens {
        int id PK
        int user_id FK
        string token_hash UK
        timestamp expires_at
        timestamp revoked_at
        int replaced_by_id
    }
    companies {
        int id PK
        string name UK
        string website
        string industry
    }
    recruiters {
        int id PK
        int user_id FK,UK
        int company_id FK
        string designation
    }
    students {
        int id PK
        int user_id FK,UK
        string roll_no UK
        enum branch
        smallint batch
        decimal cgpa
        smallint backlogs
        string resume_path
    }
    jobs {
        int id PK
        int company_id FK
        int created_by_id FK
        string title
        decimal ctc_lpa
        decimal min_cgpa
        smallint max_backlogs
        smallint batch
        timestamp deadline
        enum status
    }
    job_branches {
        int job_id PK,FK
        enum branch PK
    }
    applications {
        int id PK
        int job_id FK
        int student_id FK
        enum status
    }
    interview_slots {
        int id PK
        int job_id FK
        timestamp start_time
        timestamp end_time
        enum mode
        string location
    }
    slot_bookings {
        int id PK
        int slot_id FK,UK
        int application_id FK,UK
    }
```

**Normalisation notes**

* Users hold only authentication data; role-specific data lives in `students` / `recruiters` (1:1), so there are no
  nullable "student-only" columns on `users`.
* Allowed branches for a job are many-valued, so they live in `job_branches` (1NF) instead of a comma-separated column.
  This is also what makes "jobs open to CSE" an indexed lookup.
* Permissions are rows, and roles get them through `role_permissions` (M:N). No code compares role names.
* A booking is its own table rather than a `booked_by` column on the slot, so that `UNIQUE(slot_id)` and
  `UNIQUE(application_id)` can enforce the two booking rules in the database.

**MongoDB collections:** `audit_logs` (immutable, one document per state change) and `notifications`.

---

## 3. Architectural decisions

### Decision 1: Core data in PostgreSQL, logs and notifications in MongoDB

> Core entities are in PostgreSQL because they need transactional integrity and referential constraints.
> Logs are in MongoDB because they are append-only, schema-flexible and high-volume, and they never take part
> in a transaction.

* Booking a slot, transitioning an application, rotating a refresh token: each touches several rows that must change
  together. That needs ACID transactions and foreign keys, so all of it is in PostgreSQL.
* Each audit entry has a different `changes` payload (a status change looks nothing like a resume upload). Entries are
  only ever inserted and read newest-first. That suits a document store, and the `AuditLog` model refuses updates and
  deletes.
* **Trade-off:** the two stores cannot share a transaction. An audit write could fail after the SQL commit succeeds. We
  accept that: the audit write happens after the commit, is fire-and-forget, and failures are logged with the request
  ID. A logging outage can never roll back a placement decision, but in rare failures the audit trail may be missing an
  entry. A transactional outbox table would close that gap, at the cost of a background worker.

### Decision 2: Pessimistic row lock + UNIQUE constraint for slot booking

The booking transaction (`server/src/services/bookingService.js`):

1. `SELECT … FROM interview_slots WHERE id = $1 FOR UPDATE`: concurrent bookers of the same slot queue here.
2. Lock the student's application row and check it is `SHORTLISTED`.
3. Check that no booking exists for the slot, and none for this application.
4. `INSERT INTO slot_bookings`, then commit (which releases the lock).

Under the default READ COMMITTED isolation level, each waiting transaction re-reads after it gets the lock. It sees the
committed booking and fails with `409 SLOT_TAKEN`. `UNIQUE(slot_id)` is the second line of defence: if a future code path
skipped the lock, the database would still reject the second row, and the error handler maps that to `409 DUPLICATE`.

* **Trade-off vs. optimistic concurrency (version column / retry):** the lock serialises bookers of *one* slot. That is
  exactly the contention we want to resolve, and the critical section is a few milliseconds long. Other slots stay
  unaffected. Optimistic locking would avoid holding locks but would need retry logic and give the same answer.
* **Trade-off vs. SERIALIZABLE isolation:** it would also work, but serialization failures would need catching and
  retrying everywhere. The explicit lock is narrower and easier to explain.

Proof: `npm run demo:concurrency` → [`docs/concurrency-output.txt`](docs/concurrency-output.txt) (local) and [`docs/concurrency-output-live.txt`](docs/concurrency-output-live.txt) (against the Render deployment).

### Decision 3: Token storage in the client

* **Access token** (JWT, 15 min): kept **in memory** only. Injected script cannot read it from storage, and it
  disappears with the tab.
* **Refresh token** (opaque, 7 days): kept in **`localStorage`** so a reload restores the session.
* **Trade-off:** `localStorage` can be read by any script running on the page (XSS). This is mitigated server-side:
  refresh tokens are stored only as SHA-256 hashes, are single-use (rotated on every refresh), and presenting an
  already-used token revokes *all* of that user's sessions. The alternative, an `httpOnly` cookie, avoids the XSS
  exposure but needs cross-site cookies (`SameSite=None; Secure`) between the Netlify/Render client and the Render API,
  plus CSRF protection and `credentials` in CORS. For a client and API on different domains, that is more moving parts
  than this project needs. Keeping tokens out of cookies also means CORS needs no credentials mode.

### Decision 4: Permission-based RBAC

Routes ask for a permission (`authorize('job:approve')`), never a role. The `role → permission` mapping is data in
`role_permissions` (seeded from `server/src/config/rbac.js`) and cached for 60 s. **Contextual** checks sit on top:
"a recruiter may transition applications" comes from RBAC, and "…only for their own company's jobs" comes from
`services/scope.js`.

| Permission | Student | Recruiter | TPO |
|---|:-:|:-:|:-:|
| profile:read_own / profile:update_own / resume:upload | ✓ | | |
| application:create / application:read_own / slot:book | ✓ | | |
| job:read / slot:read | ✓ | ✓ | ✓ |
| student:read | | ✓ | ✓ |
| job:create / job:update_own / application:read_job / slot:manage | | ✓ | |
| application:transition | | ✓ (own company) | ✓ |
| job:approve / student:update / application:read_all | | | ✓ |
| company:manage / user:manage / audit:read / stats:read | | | ✓ |

> Hiding a button is a convenience, not a security control. Authorisation is enforced on the server, and the client
> merely reflects it.

### Decision 5: Application lifecycle as a transition table

```
APPLIED ──► SHORTLISTED ──► INTERVIEWED ──► OFFERED
   └─────────────┴───────────────┴──────────► REJECTED
```

The allowed moves are a lookup table (`services/applicationStateMachine.js`), not scattered `if` statements. Invalid moves
return `409 INVALID_TRANSITION` with the allowed alternatives. The update is a compare-and-set
(`UPDATE … WHERE id = ? AND status = <expected>`). If two recruiters act at once, the second gets `409 STALE_STATE`
instead of silently overwriting. Rejecting a shortlisted candidate frees their interview slot in the same transaction.

---

## 4. API overview

Full, interactive documentation: **`/api/docs`** (Swagger UI) · raw spec at `/api/docs.json` ·
Postman collection in [`server/postman/`](server/postman/placement-portal.postman_collection.json).

All routes are versioned under `/api/v1`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` · `/auth/login` · `/auth/refresh` · `/auth/logout` | Authentication (rate limited) |
| GET | `/auth/me` | Current user + permissions |
| GET / PUT | `/students/me` | Own profile (PUT = full replace of the contact fields) |
| POST | `/students/me/resume` | Resume upload (multer, PDF only, 2 MB, magic-byte check) |
| GET | `/students` | Eligibility filter with pagination/sort |
| GET / PATCH | `/students/:id` | Read / partially correct an academic record (TPO) |
| GET | `/students/:id/resume` | Authorised resume download |
| GET / POST | `/jobs` | List (role-scoped) / create |
| GET / PUT / PATCH | `/jobs/:id` | Read / replace (before approval) / partial update |
| PATCH | `/jobs/:id/approval` · `/jobs/:id/close` | TPO review · recruiter close |
| POST / GET | `/jobs/:id/applications` | Apply · list applicants |
| GET / POST | `/jobs/:id/slots` | List · publish interview slots |
| POST | `/slots/:id/booking` | **Book a slot (transaction)** |
| DELETE | `/slots/:id` · `/bookings/:id` | Remove free slot · cancel own booking |
| GET | `/applications/me` · `/applications` · `/applications/:id` | Read applications |
| PATCH | `/applications/:id/status` | State-machine transition |
| GET / POST / PATCH | `/companies`, `/users` | Administration |
| GET | `/audit-logs`, `/notifications/me`, `/stats` | Audit trail, notifications, statistics |

**Status codes used:** `200`, `201` (+ `Location` header) on create, `204` on delete/logout, `400` malformed JSON,
`401` unauthenticated (`TOKEN_EXPIRED` triggers the client's silent refresh), `403` authenticated but not permitted,
`404`, `409` conflicts (duplicate, invalid transition, slot taken), `413` file too large, `415` not a PDF,
`422` validation failure, `429` rate limited.

**Error shape** (every error, from one central handler):

```json
{ "error": { "status": 409, "code": "SLOT_TAKEN", "message": "Sorry, this slot was just booked by another candidate", "requestId": "4b0e…" } }
```

**List shape:** `{ "data": [...], "meta": { "page", "limit", "total", "totalPages", "hasNext", "hasPrev" } }`.

---

## 5. Security checklist

| Concern | Implementation |
|---|---|
| Passwords | bcrypt, 12 salt rounds (`BCRYPT_ROUNDS`); login runs a bcrypt compare even for unknown emails (no user enumeration by timing) |
| Tokens | 15-min JWT access token; opaque refresh token stored hashed, rotated on every use, reuse ⇒ revoke all sessions; deactivating a user revokes their tokens |
| RBAC | permission-driven middleware + contextual ownership checks |
| Validation | Joi on every body/query/param; unknown fields stripped; 422 with per-field details |
| Uploads | multer disk storage, random filenames, 2 MB limit, `application/pdf` MIME check **and** `%PDF-` signature check; resumes served only through an authorised route |
| Headers | `helmet` (CSP relaxed only on `/api/docs` for Swagger UI) |
| CORS | explicit allow-list from `CORS_ORIGINS`; no wildcard; no credentials mode needed |
| Rate limiting | 20 req / 15 min / IP on `/auth/*` (configurable), 1000 req/min globally |
| Logging | pino structured JSON with a request ID on every line (also returned as `X-Request-Id` and in error bodies); `Authorization` header and passwords redacted |
| Config | all secrets from environment variables; `.env` is git-ignored; `.env.example` documents every variable |

---

## 6. Frontend notes

The five pieces the course brief calls out:

1. **Token refresh interceptor** (`client/src/api/client.js`): on a `401`, one shared refresh promise is created. Any
   other requests that fail meanwhile wait on the *same* promise (single-flight), then retry. A failed refresh does a
   clean logout, and a retried request is never retried again.
2. **Token storage:** see Decision 3.
3. **Role-based rendering:** the navigation and action buttons are computed from `user.permissions` (`Layout.jsx`,
   `ProtectedRoute.jsx`). The server enforces the same permissions independently.
4. **API-driven list views:** Students, Jobs, Applications, Users and Audit pages keep `page`, `limit`, `sort` and
   filters in the URL and pass them straight through as query parameters. Pagers use `meta.total`/`hasNext`.
5. **Upload with progress:** Profile page → `onUploadProgress` progress bar. The client checks type and size for quick
   feedback; the server is the authority.

Every data view has explicit loading, error (with HTTP status, error code and request ID) and empty states.

---

## 7. Viva demonstrations

**A. The server refuses what the UI hides (403)**
1. Log in as `student1@campus.edu`. Open any job: there is no Approve button.
2. DevTools → Network → any API request → copy the `Authorization: Bearer …` value.
3. In Postman, run **2. RBAC proof → Student tries to approve a job** with that token: **`403 Forbidden`**,
   `Missing permission: job:approve`.
4. Conclusion: the interface hid the button; the server refused the request.
5. Optional: set `JWT_ACCESS_TTL=1m` in `server/.env`, restart, wait a minute, click around. The Network tab shows
   `401 → POST /auth/refresh → retried request 200`, with no logout.

**B. Two students, one slot (409)**
1. Recruiter `recruiter@acme.com` → *Concurrency Demo – SDE Intern* → publish a new slot.
2. Two browser windows (one normal, one private), logged in as `student1` and `student2`, open the demo job.
3. Click **Book** on the same slot in both. One gets "Interview slot booked!" and the other gets
   "Sorry, this slot was just booked by another candidate" (HTTP 409).

**C. Fifty at once:** `npm run demo:concurrency` → exactly one `201` and forty-nine `409`.

**D. Indexing:** `npm run explain` shows the eligibility query going from a sequential scan to an index scan.

---

## 8. Deployment

The whole stack deploys from [`render.yaml`](render.yaml) (a Render Blueprint): managed PostgreSQL, the API as a
Docker web service, and the client as a static site. MongoDB comes from a free MongoDB Atlas cluster.

1. **MongoDB Atlas:** create a free M0 cluster and a database user. Under *Network Access*, allow `0.0.0.0/0`, because
   Render's outbound IPs are not fixed. Copy the connection string and add the database name, e.g.
   `mongodb+srv://user:pass@cluster0.xxxx.mongodb.net/placement_portal`.
2. **Render:** *New → Blueprint →* choose this repository. When asked, paste the Atlas string as `MONGO_URI`. Leave
   `CORS_ORIGINS` and `VITE_API_URL` blank for now.
3. On its first start the API container creates the tables and, because the database is empty, seeds demo data
   (`SEED_IF_EMPTY=true`, 5,000 students). Later restarts only add missing tables and never reseed. That's handled by
   `scripts/start-production.js`, since Render's free tier has no shell.
4. Once both services have URLs, set:
   * API → `CORS_ORIGINS=https://<client>.onrender.com`
   * client → `VITE_API_URL=https://<api>.onrender.com/api/v1`, then **redeploy the client**. Vite bakes this value in at
     build time.
5. Check `https://<api>.onrender.com/health` and `/api/docs`, then log in at the client URL.

**Netlify / Vercel instead of Render static:** base directory `client/`, build `npm run build`, publish `dist/`, same
`VITE_API_URL`. SPA routing is handled by `netlify.toml` / `public/_redirects`.

**Free-tier caveats:** the API sleeps after 15 minutes without traffic, so the first request takes up to a minute. Open
the site a few minutes before a demo. Render's free PostgreSQL expires after 30 days. The demo password is public in
this README, so treat the deployment as a demo, not as a place for real data.

> Render's free web services have an ephemeral disk: uploaded resumes are lost on redeploy. For production, swap the
> multer disk storage for object storage (S3 / Cloudinary); only `middleware/upload.js` and the resume route change.

---

## 9. Future scope

Resume parsing into MongoDB (variable-shape documents), email reminders for booked interviews via `node-cron`, a
transactional outbox for audit events, and offer-letter upload/acceptance.
