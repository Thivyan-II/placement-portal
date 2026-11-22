# Index justification

Every column used for filtering, joining or sorting has an index, and each index below says which query it serves.
Primary keys and `UNIQUE` constraints create their own B-tree indexes automatically and are listed for completeness.

The before/after `EXPLAIN ANALYZE` evidence is produced by `npm run explain` (in `server/`) and saved to
[`explain-output.txt`](explain-output.txt).

## PostgreSQL

| Table | Index | Columns | Serves | Why this shape |
|---|---|---|---|---|
| `students` | `idx_students_eligibility` | `(branch, batch, cgpa)` | `GET /students?branch=&batch=&minCgpa=&sort=-cgpa`, the recruiter/TPO eligibility filter | The two **equality** predicates (`branch`, `batch`) come first and the **range** predicate (`cgpa >= x`) last. Postgres can then seek straight to the `(CSE, 2026)` slice and read it in `cgpa` order, which also satisfies `ORDER BY cgpa DESC LIMIT 20` without a sort step. Reversing the order (cgpa first) would force a scan of every row above the CGPA cut-off across all branches. `backlogs` is left as a filter on the few remaining rows; adding it would widen the index for little gain because ~75% of students have 0 backlogs. |
| `students` | unique on `user_id` | `(user_id)` | Loading the student profile of the logged-in user (`studentForUser`) on almost every student request | One-to-one with `users`; unique doubles as the lookup index. |
| `students` | unique on `roll_no` | `(roll_no)` | Uniqueness of roll numbers; `?q=` prefix search on roll number (`ILIKE 'R0001%'`) | |
| `users` | unique on `email` | `(email)` | Login lookup | |
| `users` | `idx_users_role_id` | `(role_id)` | Join users → roles in `authenticate` and in `GET /users?role=` | Foreign key used in a join. |
| `refresh_tokens` | unique on `token_hash` | `(token_hash)` | `POST /auth/refresh` and `/auth/logout` lookup | Every refresh looks up exactly one row by hash. |
| `refresh_tokens` | `idx_refresh_tokens_user_id` | `(user_id)` | Revoking all sessions of a user (deactivation, token-reuse detection) | Without it, revocation scans the whole token table. |
| `jobs` | `idx_jobs_status_deadline` | `(status, deadline)` | Student job board: `WHERE status = 'OPEN' ORDER BY deadline`; TPO approval queue `WHERE status = 'PENDING_APPROVAL'` | Equality on `status`, then the default sort column. |
| `jobs` | `idx_jobs_company_id` | `(company_id)` | Recruiter's job list (`WHERE company_id = ?`), joins jobs → companies in stats | Foreign key used in filters and joins. |
| `job_branches` | primary key | `(job_id, branch)` | Loading branches of a job; prevents duplicate branch rows | |
| `job_branches` | `idx_job_branches_branch` | `(branch)` | `GET /jobs?branch=CSE` and `eligibleOnly=true` (sub-select `WHERE branch = ?`) | The PK leads with `job_id`, so it cannot serve a lookup by branch alone. |
| `applications` | `uq_applications_job_student` | `(job_id, student_id)` UNIQUE | Business rule "one application per student per job" (409 on duplicates); also serves `GET /jobs/:id/applications` (leftmost column `job_id`) | |
| `applications` | `idx_applications_job_status` | `(job_id, status)` | Applicant list filtered by stage: `WHERE job_id = ? AND status = 'SHORTLISTED'` | Both predicates are equality, so both columns are usable. |
| `applications` | `idx_applications_student_id` | `(student_id)` | `GET /applications/me` | The unique index leads with `job_id`, so it cannot serve a lookup by student alone. |
| `interview_slots` | `idx_interview_slots_job_start` | `(job_id, start_time)` | `GET /jobs/:id/slots ORDER BY start_time` | Filter + sort in one index. |
| `slot_bookings` | `uq_slot_bookings_slot_id` UNIQUE | `(slot_id)` | **Second line of defence against double booking**; join slot → booking | |
| `slot_bookings` | `uq_slot_bookings_application_id` UNIQUE | `(application_id)` | One booking per application; join application → booking; "already booked?" check | |
| `recruiters` | `idx_recruiters_company_id` | `(company_id)` | Recruiters of a company | |
| `recruiters` | unique on `user_id` | `(user_id)` | Resolving the caller's company on every recruiter request | |

### What the EXPLAIN output shows

* **Eligibility filter (`idx_students_eligibility`)**: without the index, Postgres does a sequential scan over all
  20,000 students and throws away almost all of them. With it, Postgres does an `Index Scan Backward` straight into the
  `(CSE, 2026)` slice, already in `cgpa DESC` order, and stops after 20 rows. There is no sort step. Expect about
  30× faster.
* **A student's applications (`idx_applications_student_id`)**: this one is subtler, and a good talking point.
  PostgreSQL 18 added **B-tree skip scan**. Without the dedicated index, the planner can still use the composite
  unique index `(job_id, student_id)`: it jumps once per distinct `job_id` (`Index Searches: 45` in the plan).
  That only works because there are few jobs. With the single-column index it is one search, and the page count
  (`Buffers`) drops about 4×. The gap grows linearly with the number of jobs, so the index stays justified. On
  PostgreSQL 17 or older, the "before" plan is a full sequential scan.

### Indexes deliberately *not* added

* `jobs.title` for `?q=` — `ILIKE '%term%'` cannot use a B-tree. With ~60 jobs a sequential scan is cheaper than a
  `pg_trgm` GIN index. If the job table grew, a trigram index would be the next step.
* `users.full_name` for the student name search — same reason; the search is combined with the eligibility filter,
  which already narrows rows via `idx_students_eligibility`.

## MongoDB

| Collection | Index | Serves |
|---|---|---|
| `audit_logs` | `{ createdAt: -1 }` | Default audit page: newest first |
| `audit_logs` | `{ action: 1 }`, `{ actorId: 1 }` | Filters on the audit page |
| `audit_logs` | `{ entity: 1, entityId: 1, createdAt: -1 }` | History of one entity (e.g. one application's transitions) |
| `notifications` | `{ userId: 1, createdAt: -1 }` | `GET /notifications/me` newest first, and the unread count |
