# University Management System

A React and Express application for university administration and academic services. The project uses the existing MySQL/MariaDB schema in `databses/`; this phase does not change that schema or its seed data. No production deployment has been performed.

## Features

- JWT sign-in with Admin, Student, and Teacher roles.
- Admin student and teacher management, including safe deletion and account deactivation.
- Academic structure, courses, curriculum, sections, and class schedules.
- Exams, marks, grade recalculation, transcripts, and student result views.
- Invoices, payments, and program/semester fee mappings.
- Book catalogue, loans, returns, and fines.
- Hostel rooms and allocations; buses, routes, and transport allocations.
- Lab equipment inventory administration and read-only Student/Teacher inventory views.
- General and database health endpoints.

## Technologies

- React 18, Vite, React Router, Axios, Recharts, and Lucide.
- Node.js, Express 4, `mysql2`, `bcryptjs`, and `jsonwebtoken`.
- MySQL/MariaDB. The supplied schema uses foreign keys, composite keys, CHECK constraints, and triggers.

## Architecture and module map

The client uses a role-level route (`/admin`, `/student`, `/teacher`) and in-dashboard navigation. Individual sidebar selections are client state, not independent URL routes. The Express application mounts `/api/auth`, `/api/admin`, `/api/students`, and `/api/teachers`.

| Frontend page/area | Backend API | Tables used | Role and main operations |
|---|---|---|---|
| Login and session | `/api/auth/login`, `/api/auth/me` | `users`, `roles` | Public login; authenticated identity lookup |
| Admin dashboard, Students, Teachers | `/api/admin/dashboard`, `/api/admin/students`, `/api/admin/teachers` | `users`, `roles`, `students`, `teachers`, `batches`, `departments`, `faculties`, `campuses`, `programs`, `payments` | Admin reads dashboards and performs student/teacher CRUD, deactivation, and dependency-safe deletion |
| Admin academic structure | `/api/admin/campuses`, `/faculties`, `/departments`, `/programs`, `/batches`, `/semesters` | `campuses`, `faculties`, `departments`, `programs`, `batches`, `semesters` | Admin CRUD with parent checks and dependent-record deletion guards |
| Admin courses and scheduling | `/api/admin/courses`, `/curricula`, `/sections`, `/schedules` | `courses`, `curricula`, `sections`, `class_schedules`, `rooms`, `programs`, `semesters`, `departments` | Admin reads/creates/updates/deletes where the schema supports it |
| Admin assessment; Student Results | `/api/admin/exams`, `/marks`, `/grades`, `/transcripts`; `/api/students/results`, `/grades`, `/transcript` | `exams`, `marks`, `grades`, `transcripts`, `course_registration`, `students`, `courses`, `semesters`, `sections`, `users` | Admin manages assessment and recalculates grades/transcripts; Students read only their own registered-course records |
| Admin Finance; Student Finance | `/api/admin/invoices`, `/payments`, `/fees`; `/api/students/finance` | `invoices`, `payments`, `fees`, `students`, `users`, `programs`, `semesters` | Admin manages invoices/payments/fee mappings; Students read only their own financial records |
| Admin Library; Student Library | `/api/admin/books`, `/book-loans`, `/fines`; `/api/students/library` | `book`, `book_loan`, `fines`, `users`, `students` | Admin manages catalogue, circulation, and fines; Students read their own loans |
| Admin Hostels; Student Hostel | `/api/admin/hostel-rooms`, `/hostel-allocations`; `/api/students/hostel` | `hostel_rooms`, `hostel_allocations`, `students` | Admin manages rooms and current allocations; Students read their own allocation |
| Admin Transport; Student Transport | `/api/admin/buses`, `/routes`, `/transport-allocations`; `/api/students/transport` | `buss`, `routes`, `transport_allocations`, `students` | Admin manages buses, routes, and current allocations; Students read their own allocation |
| Admin Lab Equipment; Student/Teacher Laboratory | `/api/admin/lab-equipment`; `/api/students/lab-equipment`; `/api/teachers/lab-equipment` | `lab_equipments` | Admin CRUD; Student and Teacher read-only inventory |
| Teacher dashboard and academic views | `/api/teachers/profile`, `/sections`, `/sections/:courseId/:semesterId/students`, `/attendance`, `/marks`, `/performance` | `teachers`, `users`, `departments`, `courses`, `sections`, `semesters` | Teacher profile/department sections are readable; assignment-dependent student, attendance, marks, and performance routes are intentionally unavailable (503) |

Compatibility endpoints `/api/admin/rooms`, `/attendance`, and `/equipment` remain in the Admin router. `/api/admin/lab-equipment` is the validated dedicated inventory API used by the Lab Equipment page.

The database contains 33 existing tables. The authoritative table definitions and seed statements remain in [`databses/schema.sql`](./databses/schema.sql) and [`databses/seed.sql`](./databses/seed.sql). The code uses the existing names, including `buss` and `book`; do not rename them to match UI labels.

## Folder structure

```text
client/
  src/App.jsx
  src/pages/
    admin/                 Admin management pages
    student/               Student service pages
    LabEquipmentPage.jsx   Admin CRUD and shared read-only inventory
  src/services/api.js      Axios client and bearer-token interceptor
  src/styles.css
  vite.config.js
databses/
  schema.sql               Existing schema; do not rerun on a populated DB
  seed.sql                 Existing seed data; do not rerun on a populated DB
docs/
  API.md                   Role- and module-organized endpoint reference
server/
  .env.example
  src/app.js               Express application and health endpoints
  src/config/db.js         MySQL connection pool
  src/middleware/          Authentication, authorization, async error forwarding
  src/modules/             Auth, Admin, Student, Teacher, and shared inventory routes
```

## Database setup

Use MySQL Workbench or an equivalent database client. On a new, empty development database only:

1. Review `databses/schema.sql` and execute it once.
2. Review `databses/seed.sql` and execute it once if seed data is wanted.
3. Do not run either file against an existing or production database as a reset or upgrade. They are not migrations and may fail or duplicate data.

The application targets `university_management_system` by default, but environment variables can override the connection. Make a separate backup before any manual database change.

## Environment configuration

From the project root in PowerShell:

```powershell
Copy-Item .\server\.env.example .\server\.env
```

Edit `server/.env` with the local MySQL host, port, database, least-privilege application user, that user's password, a high-entropy JWT secret, and the exact frontend origin. The example contains placeholders only; do not commit `.env` or paste secret values into logs or documentation.

Generate a secret locally with Node.js, then put the output directly into the private `.env` file:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

The client uses the relative `/api` base path and Vite proxies it to `http://localhost:5000` in development. It has no client environment variable requirement. In production, serve the frontend and route `/api` to the backend through a same-origin reverse proxy, or add and validate an explicit API base URL before choosing separate origins.

## Install and run

Run each command from the project root in a separate PowerShell terminal.

Backend:

```powershell
Set-Location .\server
npm.cmd install
npm.cmd run dev
```

Frontend:

```powershell
Set-Location .\client
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173`. The API listens on `http://localhost:5000` by default. `npm.cmd start` in `server` starts the non-watch backend process. Ctrl+C/SIGTERM closes the HTTP server and database pool.

### Development access

No default plaintext password is documented or guaranteed. Sign in with credentials provisioned for your local database by the project owner. Student and Teacher users must also have their corresponding profile rows. Login rejects inactive users and password hashes that are not bcrypt hashes. Do not reuse or publish a real account password.

## Testing

There is no repository test-runner script yet. From the project root:

```powershell
Get-ChildItem .\server\src -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $($_.FullName)" } }
Set-Location .\client
npm.cmd run build
```

Check service health while the backend is running:

```powershell
Invoke-RestMethod http://localhost:5000/api/health
Invoke-RestMethod http://localhost:5000/api/health/database
```

For manual regression, use isolated accounts and uniquely identifiable records, record table counts first, remove only those test records in foreign-key order, and compare the final counts/values with the baseline. Do not test by changing seeded rows.

## Roles and permissions

- **Admin:** protected Admin API; manages administrative and academic records.
- **Student:** protected, read-only self-service APIs. Student IDs are derived from the authenticated user profile, not accepted as a selector for personal endpoints.
- **Teacher:** protected profile/section and inventory reads. The schema has no teacher-course assignment relation, so department membership is not treated as an assignment for writes. Assignment-dependent endpoints return 503.
- Invalid/expired bearer tokens return 401; role mismatches return 403. The client stores its JWT in `localStorage` and clears it after an API 401.

See [`docs/API.md`](./docs/API.md) for routes, supported operations, and role restrictions.

## Known schema limitations

- `fees` has no monetary amount; fee rows are program/semester/type mappings to invoices.
- There is no teacher-course assignment relation. Teacher write operations requiring assignment proof remain disabled.
- `class_schedules` has no weekday column; a schedule cannot represent a weekday.
- Transcript CGPA follows the existing simple grade-point average logic; it is not a credit-weighted cumulative calculation.
- Payment retry protection is heuristic; the schema has no durable idempotency key.
- Hostel and transport allocation tables represent current allocations and do not preserve assignment history.
- Lab equipment has no issue/return or reservation history; Students and Teachers receive inventory-only views.
- Lab-equipment names have no database unique constraint. The API checks duplicates, but database-level uniqueness under concurrent inserts cannot be guaranteed without a schema change.
- The final read-only database audit found one current library counter mismatch: `book_id = 1` has 10 total/10 available copies and one active issued loan. This was not changed; reconcile it through an authorized data-maintenance process before relying on that inventory.

## Deployment preparation (not deployed)

Before any future deployment:

1. Provision a managed MySQL/MariaDB database and a dedicated least-privilege application account; never use `root`.
2. Supply secrets through the hosting platform's secret manager, not a committed `.env`. Use a unique high-entropy JWT secret.
3. Restrict `CLIENT_ORIGIN` to the exact HTTPS frontend origin. Terminate TLS at a trusted proxy/load balancer.
4. Build the client with `npm.cmd run build`. Serve `client/dist` from a static host or web server.
5. Configure a same-origin reverse proxy so `/api` reaches the Node backend, or add an explicit, reviewed client API-base configuration before using separate origins.
6. Run `npm.cmd start` under a process supervisor, configure health/readiness probes for `/api/health` and `/api/health/database`, and monitor errors without logging credentials or tokens.
7. Configure database backups, restore drills, log retention, resource limits, and alerting. Verify the app against a staging database before production.
8. Review CORS, authentication/session strategy, rate limiting, data retention, and account bootstrap procedures with the deployment owner.

No hosting platform, production URL, cloud account, or live configuration has been changed by this project phase.
