# Placement Portal

Placement Portal is a full-stack recruitment and interview operations platform for managing job opportunities,
candidate applications, recruiter workflows, interview scheduling, and placement reporting.

The system combines a React application with a versioned Express API and two purpose-specific data stores:
PostgreSQL for transactional recruitment records and MongoDB for append-oriented audit and notification data.

## Highlights

- End-to-end application pipeline: apply, shortlist, interview, offer, reject
- Role-based access control for students, recruiters, and placement administrators
- Transaction-safe interview slot booking with database-level duplicate protection
- Resume upload and authorized document delivery
- Audit trail, notifications, statistics, filtering, sorting, and pagination
- Refresh-token rotation and short-lived access tokens
- Interactive OpenAPI documentation and a Postman collection
- Docker Compose setup and Render deployment configuration

## Technology

| Layer | Technology |
| --- | --- |
| Web client | React 19, Vite, React Router, Axios, Tailwind CSS |
| API | Node.js 20+, Express 5, Joi, JWT, Multer, Pino |
| Relational data | PostgreSQL, Sequelize |
| Document data | MongoDB, Mongoose |
| Documentation | OpenAPI 3, Swagger UI |
| Deployment | Docker, Docker Compose, Render, MongoDB Atlas |

## Live environment

| Resource | URL |
| --- | --- |
| Web application | https://placement-client-3cj4.onrender.com |
| API | https://placement-api-obi4.onrender.com/api/v1 |
| API documentation | https://placement-api-obi4.onrender.com/api/docs |
| Health check | https://placement-api-obi4.onrender.com/health |

The hosted API uses a Render free-tier instance and may take up to a minute to respond after an idle period.
Deployment activity and free-tier availability can affect service uptime.

## Features

### Candidate experience

- Registration, authentication, and profile management
- Resume upload with file type, size, and signature validation
- Job discovery with role-aware eligibility
- Application submission and status tracking
- Interview slot selection and booking cancellation
- In-app notifications

### Recruiter operations

- Create and manage company job openings
- View eligible and applied candidates
- Move applications through a controlled status pipeline
- Publish and manage interview slots
- Maintain role-scoped access to company data

### Placement administration

- Approve or reject job openings
- Manage companies and system users
- Correct academic records
- Review immutable audit events
- Monitor placement and application statistics

## Architecture

```text
client/
  React SPA
  |
  | HTTP + Bearer access token
  v
server/
  Express REST API
  |
  +--> PostgreSQL
  |    Users, roles, students, recruiters, companies
  |    Jobs, applications, interview slots, bookings
  |
  +--> MongoDB
       Audit logs and notifications
```

PostgreSQL is the source of truth for entities that require foreign-key constraints and atomic state changes.
MongoDB stores append-oriented audit logs and notification documents whose payloads are independent of the relational
transaction model.

### Application lifecycle

```text
APPLIED --> SHORTLISTED --> INTERVIEWED --> OFFERED
   |             |              |
   +-------------+--------------+--> REJECTED
```

The application state machine allows only predefined transitions. State updates use compare-and-set conditions so
concurrent changes cannot silently overwrite a stale status.

### Interview slot booking

Slot booking is protected by a PostgreSQL transaction:

1. Lock the selected interview slot.
2. Lock and validate the candidate's application.
3. Confirm that neither the slot nor the application is already booked.
4. Insert the booking and commit the transaction.

A unique constraint on `slot_id` provides database-level protection if another code path bypasses the application
locking logic. Concurrent attempts receive deterministic `409` responses instead of creating duplicate bookings.

The concurrency behavior is documented in:

- [`docs/concurrency-output.txt`](docs/concurrency-output.txt)
- [`docs/concurrency-output-live.txt`](docs/concurrency-output-live.txt)

### Authorization

Route authorization is permission-based rather than role-name-based. Permissions are stored in PostgreSQL and
associated with roles through a many-to-many mapping. Contextual checks enforce additional ownership rules, such as
restricting recruiters to their own company jobs and applications.

| Capability | Student | Recruiter | Placement admin |
| --- | :---: | :---: | :---: |
| Manage own profile and resume | Yes | - | - |
| Apply and book interview slots | Yes | - | - |
| Read jobs and interview slots | Yes | Yes | Yes |
| Create and manage company jobs | - | Yes | - |
| Transition applications | - | Yes, scoped to own company | Yes |
| Approve jobs and manage students | - | - | Yes |
| Manage companies and users | - | - | Yes |
| Read audit logs and statistics | - | - | Yes |

Button visibility is only a client-side convenience. All authorization decisions are enforced by API middleware.

## Data model

```mermaid
erDiagram
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : "granted to"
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
    interview_slots ||--o| slot_bookings : "booked by"
    applications ||--o| slot_bookings : "holds"

    users {
        int id PK
        string email UK
        string password_hash
        string full_name
        int role_id FK
        bool is_active
    }
    students {
        int id PK
        int user_id FK
        string roll_no UK
        string branch
        smallint batch
        decimal cgpa
        string resume_path
    }
    recruiters {
        int id PK
        int user_id FK
        int company_id FK
    }
    companies {
        int id PK
        string name UK
        string website
        string industry
    }
    jobs {
        int id PK
        int company_id FK
        string title
        decimal ctc_lpa
        decimal min_cgpa
        timestamp deadline
        string status
    }
    applications {
        int id PK
        int job_id FK
        int student_id FK
        string status
    }
    interview_slots {
        int id PK
        int job_id FK
        timestamp start_time
        timestamp end_time
        string mode
        string location
    }
    slot_bookings {
        int id PK
        int slot_id FK
        int application_id FK
    }
```

MongoDB collections:

- `audit_logs`: append-only records of system state changes
- `notifications`: role-aware and user-aware notification documents

## Repository layout

```text
.
├── client/                 React web application
├── server/
│   ├── src/
│   │   ├── routes/         Versioned API routes
│   │   ├── middleware/     Authentication, authorization, validation, uploads
│   │   ├── services/       Booking, permissions, application state, auditing
│   │   ├── models/         PostgreSQL models
│   │   ├── mongo/          MongoDB models
│   │   └── docs/openapi.yaml
│   ├── scripts/            Database sync, seed, diagnostics, concurrency test
│   ├── postman/            Postman collection
│   └── Dockerfile
├── docs/                   Database and concurrency evidence
├── docker-compose.yml
└── render.yaml
```

## Local development

### Prerequisites

- Node.js 20 or newer
- PostgreSQL 14 or newer
- MongoDB 6 or newer
- Docker, optional for the complete local stack

### API

```bash
cd server
npm install
cp .env.example .env
```

Generate a JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Add the secret and database values to `server/.env`, then initialize and run the API:

```bash
npm run db:reset
npm run dev
```

The API is available at `http://localhost:4000`; Swagger UI is available at
`http://localhost:4000/api/docs`.

### Web client

```bash
cd client
npm install
cp .env.example .env
npm run dev
```

Set `VITE_API_URL=http://localhost:4000/api/v1` in `client/.env`.
The development client runs at `http://localhost:5173`.

### Docker Compose

Create a JWT secret in the repository-level `.env` file:

```bash
JWT_ACCESS_SECRET=<generated-secret>
```

Then start the complete stack:

```bash
docker compose up -d --build
```

## Sample accounts

The local and hosted sample environments contain seed accounts for exercising each role.
All seed accounts use `Password@123`.

| Role | Example account |
| --- | --- |
| Placement administrator | Seeded administrator account |
| Recruiter | Seeded recruiter account |
| Candidate | Seeded candidate account |

Seeded candidates do not receive a resume. Upload one from the profile page before applying to a job.
Do not use public seed credentials for real or production data.

## Available scripts

Run server scripts from the `server/` directory.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API in watch mode |
| `npm run db:sync` | Synchronize database models |
| `npm run db:seed` | Seed development data |
| `npm run db:reset` | Recreate the schema and seed development data |
| `npm run explain` | Run and document indexed query plans |
| `npm run demo:concurrency` | Exercise concurrent booking behavior |

Run client scripts from the `client/` directory.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Create a production build |
| `npm run lint` | Run the configured frontend linter |
| `npm run preview` | Preview a production build locally |

## API

All application routes are versioned below `/api/v1`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Authentication |
| GET | `/auth/me` | Current user and permissions |
| GET, PUT | `/students/me` | Candidate profile |
| POST | `/students/me/resume` | Resume upload |
| GET | `/students` | Filterable candidate directory |
| GET, PATCH | `/students/:id` | Candidate record |
| GET | `/students/:id/resume` | Authorized resume download |
| GET, POST | `/jobs` | List or create jobs |
| GET, PUT, PATCH | `/jobs/:id` | Job details and updates |
| PATCH | `/jobs/:id/approval`, `/jobs/:id/close` | Approval and closing |
| GET, POST | `/jobs/:id/applications` | Applicants and applications |
| GET, POST | `/jobs/:id/slots` | Interview slot management |
| POST | `/slots/:id/booking` | Create a slot booking |
| DELETE | `/slots/:id`, `/bookings/:id` | Remove a slot or booking |
| GET | `/applications/me`, `/applications`, `/applications/:id` | Application views |
| PATCH | `/applications/:id/status` | State-machine transition |
| GET, POST, PATCH | `/companies`, `/users` | Administration |
| GET | `/audit-logs`, `/notifications/me`, `/stats` | Audit, notifications, and statistics |

Interactive documentation is available at `/api/docs`, and the raw OpenAPI document is available at
`/api/docs.json`. The Postman collection is in [`server/postman/`](server/postman/placement-portal.postman_collection.json).

## API conventions

List responses use:

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0,
    "hasNext": false,
    "hasPrev": false
  }
}
```

Errors use a consistent shape:

```json
{
  "error": {
    "status": 409,
    "code": "SLOT_TAKEN",
    "message": "Sorry, this slot was just booked by another candidate",
    "requestId": "4b0e..."
  }
}
```

## Security

- bcrypt password hashing with configurable work factors
- JWT access tokens with 15-minute default lifetime
- Hashed, single-use refresh tokens with automatic rotation and reuse detection
- Permission-based API authorization and contextual ownership checks
- Joi validation for bodies, query parameters, and route parameters
- PDF uploads restricted by MIME type, size, and file signature
- Helmet security headers
- Explicit CORS origin allow-list
- Authentication and global rate limiting
- Structured JSON logging with request IDs and sensitive-field redaction

## Deployment

[`render.yaml`](render.yaml) defines a Render Blueprint with an API Docker service, static React service, and managed
PostgreSQL. MongoDB is supplied through MongoDB Atlas.

1. Create a MongoDB Atlas cluster and database user.
2. Allow network access from the deployment provider.
3. Create a Render Blueprint from this repository.
4. Provide `MONGO_URI` for the API service.
5. After both services are deployed, set:
   - API `CORS_ORIGINS` to the client URL
   - Client `VITE_API_URL` to `https://<api-host>/api/v1`
6. Redeploy the client because Vite reads environment variables at build time.
7. Verify `/health` and `/api/docs` before testing end-to-end flows.

The API can initialize missing database tables and seed sample data on first startup.
Uploads use local disk storage, so persistent object storage should replace the default setup for production.

## Operational considerations

- Render free-tier services can sleep and cold-start slowly.
- Free-tier databases and hosting resources may have retention or expiration limits.
- Free-hosting instances have ephemeral filesystems; uploaded resumes require external object storage.
- Public seed credentials are intended only for evaluation environments.
- A transactional outbox or queue can close the gap between SQL commits and audit-event delivery.

## Roadmap

- External resume storage through object storage
- Resume parsing and searchable candidate profiles
- Email and calendar notifications
- Offer-letter generation and candidate acceptance
- Transactional audit-event outbox
- Expanded observability and metrics
