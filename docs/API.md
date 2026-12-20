# API Reference

Base path: `/api`. JSON request bodies are used for mutations. Protected requests use `Authorization: Bearer <JWT>`. Do not log or publish bearer tokens.

## Authentication

| Method and path | Access | Purpose |
|---|---|---|
| `POST /auth/login` | Public | Email/password sign-in; returns a short user object and an 8-hour JWT |
| `GET /auth/me` | Authenticated | Verify the token and return its identity claims |
| `GET /health` | Public | General process health |
| `GET /health/database` | Public | Executes `SELECT 1`; returns connected/degraded or HTTP 503 |

Login rejects missing credentials (400), incorrect credentials (401), inactive accounts (403), and non-bcrypt placeholder hashes (503). Password hashes are not included in the login response.

## Admin

All `/admin` routes require a valid JWT with the `Admin` role.

### Dashboard and people

| Routes | Operations |
|---|---|
| `/admin/dashboard` | `GET` aggregate dashboard counts/revenue |
| `/admin/students`, `/admin/students/:studentId` | `GET` list/detail; `POST` create; `PUT` update; `PATCH /:studentId/deactivate`; `DELETE` only when dependent records are absent |
| `/admin/teachers`, `/admin/teachers/:teacherId` | `GET` list/detail; `POST` create; `PUT` update; `PATCH /:teacherId/deactivate`; `DELETE` subject to foreign-key safety |
| `/admin/options/students` | `GET` student options for Admin forms |

Tables: `users`, `roles`, `students`, `teachers`, `batches`, `programs`, `departments`, `faculties`, `campuses`, and `payments`.

### Academic structure and operations

| Routes | Operations |
|---|---|
| `/admin/campuses`, `/faculties`, `/departments`, `/programs`, `/batches`, `/semesters` | `GET` list/detail; `POST`; `PUT`; dependency-checked `DELETE` |
| `/admin/academic-structure/overview` | `GET` module counts |
| `/admin/courses`, `/admin/courses/:id` | `GET` list/detail; `POST`; `PUT`; dependency-checked `DELETE` |
| `/admin/curricula` | `GET` filtered list/detail; `POST`; dependency-checked `DELETE` by `program_id/course_id/semester_id` |
| `/admin/sections`, `/admin/sections/:course_id/:semester_id` | `GET`; `POST`; `PUT` capacity; safe `DELETE` |
| `/admin/schedules`, `/admin/schedules/:course_id/:semester_id/:start_time/:room_id` | `GET`; `POST`; `PUT`; `DELETE` |

Tables: `campuses`, `faculties`, `departments`, `programs`, `batches`, `semesters`, `courses`, `curricula`, `sections`, `class_schedules`, and `rooms`.

### Exams, marks, grades, transcripts

| Routes | Operations |
|---|---|
| `/admin/exams`, `/admin/exams/:course_id/:semester_id/:exam_type` | `GET`; `POST`; `PUT`; safe `DELETE` (marks prevent deletion) |
| `/admin/marks` | `GET` filtered marks; `GET /registered-students`; `GET /:course_id/:semester_id/:exam_type`; `GET /:course_id/:semester_id/:exam_type/:student_id`; `POST`; `PUT`/`DELETE` by composite key |
| `/admin/grades`, `/admin/grades/:student_id/:course_id/:semester_id` | `GET` list/detail |
| `/admin/grades/recalculate` | `POST` transactional calculation from registered courses and complete exam marks |
| `/admin/transcripts`, `/admin/transcripts/:student_id/:semester_id` | `GET` list/detail |
| `/admin/transcripts/generate` | `POST` transactional generation/refresh when registered-course grade data is complete |

Tables: `exams`, `marks`, `grades`, `transcripts`, `course_registration`, `sections`, `students`, `courses`, and `semesters`. Exam and mark routes use their existing composite keys. Student result endpoints are described below.

### Finance

| Routes | Operations |
|---|---|
| `/admin/invoices`, `/admin/invoices/:invoice_id` | `GET`; `POST`; `PUT`; `DELETE` only when there are no dependent payments/fee mappings |
| `/admin/payments`, `/admin/payments/:payment_id` | `GET`; `POST` payment against outstanding invoice balance |
| `/admin/fees` | `GET`; `POST`; `DELETE` mapping |

Tables: `invoices`, `payments`, `fees`, `students`, `programs`, `semesters`, and `users`. There is no payment deletion API or schema-backed idempotency key.

### Library

| Routes | Operations |
|---|---|
| `/admin/books`, `/admin/books/:book_id` | `GET`; `POST`; `PUT`; safe `DELETE` |
| `/admin/book-loans`, `/admin/book-loans/:loan_id` | `GET`; `POST`; `POST /:loan_id/return`; `/book-loans/overdue` is `GET` |
| `/admin/fines` | `GET`; `POST`; `PATCH /:fine_id/pay` |

Tables: `book`, `book_loan`, `fines`, `users`, and `students`.

### Hostel and transport

| Routes | Operations |
|---|---|
| `/admin/hostel-rooms`, `/admin/hostel-rooms/:room_id` | `GET`; `POST`; `PUT`; safe `DELETE` |
| `/admin/hostel-allocations`, `/admin/hostel-allocations/:allocation_id` | `GET`; `POST`; `DELETE` current allocation |
| `/admin/buses`, `/admin/buses/:bus_id` | `GET`; `POST`; `PUT`; safe `DELETE` |
| `/admin/routes`, `/admin/routes/:route_id` | `GET`; `POST`; `PUT`; safe `DELETE` |
| `/admin/transport-allocations`, `/admin/transport-allocations/:allocation_id` | `GET`; `POST`; `PUT`; `DELETE` current allocation |

Tables: `hostel_rooms`, `hostel_allocations`, `buss`, `routes`, `transport_allocations`, and `students`. The schema does not record allocation history or define bus-route compatibility.

### Lab equipment and compatibility routes

| Routes | Operations |
|---|---|
| `/admin/lab-equipment`, `/admin/lab-equipment/:id` | `GET` list/detail, optional `search` and `condition`; `POST`; `PUT`; `DELETE` |
| `/admin/rooms` | Legacy `GET` and CRUD compatibility route |
| `/admin/equipment` | Legacy `GET` and CRUD compatibility route for `lab_equipments` |
| `/admin/attendance` | Legacy `GET` |

Tables: `lab_equipments`, `rooms`, `attendance_logs`, `students`, `users`, and `courses`. Use `/admin/lab-equipment` for validated equipment management.

## Student

All `/students` routes require a valid JWT with the `Student` role. Personal record IDs are derived from the authenticated `userId` and the matching `students` profile; callers cannot select another student by URL or request body.

| Method and path | Purpose |
|---|---|
| `GET /students/profile` | Own profile and academic hierarchy |
| `GET /students/courses` | Own registered courses |
| `GET /students/schedule` | Schedules for own registrations |
| `GET /students/attendance` | Own attendance |
| `GET /students/results` | Own registered-course exam marks, grades, and transcripts |
| `GET /students/grades` | Own grades |
| `GET /students/transcript` | Own grades and transcripts |
| `GET /students/finance` | Own invoices, payments, and fee mappings |
| `GET /students/library` | Own loans and fines |
| `GET /students/hostel` | Own current hostel allocation |
| `GET /students/transport` | Own current transport allocation |
| `GET /students/lab-equipment` | Shared, read-only inventory |

Personal data tables include `students`, `users`, `course_registration`, `courses`, `semesters`, `class_schedules`, `rooms`, `attendance_logs`, `exams`, `marks`, `grades`, `transcripts`, `invoices`, `payments`, `fees`, `book_loan`, `book`, `fines`, `hostel_allocations`, `hostel_rooms`, `transport_allocations`, `buss`, and `routes`. The lab view reads `lab_equipments`.

## Teacher

All `/teachers` routes require a valid JWT with the `Teacher` role.

| Method and path | Purpose |
|---|---|
| `GET /teachers/profile` | Own Teacher profile |
| `GET /teachers/sections` | Department section overview; this is not an assignment record |
| `GET /teachers/lab-equipment` | Shared, read-only inventory |
| `GET /teachers/sections/:courseId/:semesterId/students` | Intentionally returns 503 until the schema can prove Teacher-course assignment |
| `PUT /teachers/attendance` | Intentionally returns 503; no assignment relationship |
| `PUT /teachers/marks` | Intentionally returns 503; no assignment relationship |
| `GET /teachers/performance` | Intentionally returns 503; no assignment relationship |

## Status and error conventions

- 200: successful reads/updates; 201: created.
- 400: invalid input/reference; 401: missing/invalid/expired token; 403: wrong role.
- 404: missing record/profile; 409: duplicate/dependent/conflicting operation.
- 500: unexpected backend error; 503: database unavailable or an explicitly unsupported assignment-dependent Teacher operation.

Responses use JSON. Error responses normally include a `message`; some modules also include a stable `code`. Never treat an HTTP error as an empty successful dataset.
