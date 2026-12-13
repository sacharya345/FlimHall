# FlimHall — Cinema Ticket Booking & Theater Management Platform

FlimHall is a full-stack movie theater booking and administration web application for FlimHall Cinemas (Oulu & Tampere) built with a React 19 + Vite frontend, a Node.js + Express 5 REST API, and a PostgreSQL relational database deployed on Render.

## Live Cloud Deployment

| Service | Live URL |
|---|---|
| Web Application (Frontend) | https://flimhall-frontend.onrender.com |
| Backend REST API | https://flimhall-api.onrender.com |
| API Health Endpoint | https://flimhall-api.onrender.com/api/health |

Note: Free-tier Render services spin down after inactivity; the initial request after an idle period may take 30–50 seconds to wake up.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend (`client/`) | React 19, Vite 8, CSS3 (Responsive Black & Gold Cinema UI), Oxlint, Cypress (E2E) |
| Backend (`server/`) | Node.js 22, Express 5, `pg` (PostgreSQL Pool + `FOR UPDATE` locking), `crypto.scrypt` + HMAC-SHA256 Auth, Node Test Runner |
| Database (`database/`) | PostgreSQL 18, sequential SQL migrations (`001`–`008`) & idempotent demo seed |
| External Integrations | Stripe Hosted Checkout & Refunds API (Test Mode), Brevo Transactional Email HTTPS API (with Nodemailer SMTP fallback) |
| Hosting & Version Control | Render Cloud (Static Site, Web Service, Managed PostgreSQL), Git & GitHub |

## Key Features

### Customer Experience & Auditorium Rules
- Dynamic Featured Movie Hero Carousel: Auto-rotating 6-movie hero showcase fetched from PostgreSQL (`GET /api/movies/featured`) with trailer playback, movie details modal, keyboard navigation, and reduced-motion support.
- Now Playing & Coming Soon Catalogue: Search by title, filter by genre or cinema city (Oulu / Tampere), and browse upcoming releases (`release_date > CURRENT_DATE`) under the Coming Soon tab.
- Official Oulu & Tampere Cinema Venues: Interactive explorer and showtimes (`11:00`–`22:00` `Europe/Helsinki`) for 100-seat (`10x10`) and 200-seat (`20x10`) auditoriums at Oulu (`Kauppurienkatu 45`) and Tampere (`Hämeenkatu 27`).
- Realistic Auditorium Seat Map: Snake seat numbering from the front screen, permanent staff-only lock on Seat 1 (`A1`), automatic skip of Row 13 and Seat 13, single-seat gap detection with guided seat suggestions, 15-minute hold timer, child discount (50% off), and front-row open wheelchair spaces (20% off).
- Concurrency & Seat Lifecycle Protection: PostgreSQL transactions with `SELECT ... FOR UPDATE` row locking prevent double bookings (`HTTP 409 Conflict`), cap single payments to 6 tickets, and automatically release seats for future screenings once a showtime finishes.

### Payments, Counter Reservations, Cancellations & Emails
- Guest Online Checkout (Stripe Test Mode): Purchase 1–6 tickets in Euros (`EUR`, `€`) via Stripe Hosted Checkout (`checkout.stripe.com`) without creating an account and receive a unique `FH-...` booking reference.
- Member Counter Reservations: Registered customers can sign in to reserve seats and pay at the cinema counter (`PAY_AT_COUNTER`) up to 2 hours before showtime; unpaid counter holds automatically expire at the 2-hour deadline.
- Booking Lookup, Cancellation & Automatic Refunds: Retrieve bookings using the `FH-...` reference and matching email address. Confirmed bookings cancelled at least 2 hours before showtime release their seats immediately and automatically trigger an idempotent Stripe refund for online-paid tickets (or flag manual counter refund for counter-paid tickets).
- Cloud Email Notifications: Sends instant customer ticket confirmations and administrator booking alerts over Brevo's HTTPS Email API (`port 443`), with automatic SMTP fallback and non-blocking error isolation so email issues never disrupt confirmed bookings.

### Theater Staff & Admin Workspace
- Role-Based Access Control: `crypto.scrypt` salted password hashing and signed 8-hour HMAC-SHA256 Bearer tokens (`requireCustomer`, `requireStaff`, `requireAdmin`).
- Operations Management: Add, edit, and delete movies (with `release_date` and `is_featured`), schedule/edit/cancel screenings with auditorium time-overlap validation, view bookings, cancel eligible bookings, record box-office counter payments and refunds, inspect Stripe audit logs, and manage staff accounts (Admin role).

## Local Setup & Development

### Prerequisites
- Node.js `20.19+` or `22.12+`
- PostgreSQL `14+`

### 1. Database & Backend API (`server/`)
Create a local PostgreSQL database named `flimhall` (using `createdb` or pgAdmin) and copy the environment template:

```powershell
createdb flimhall
cd server
Copy-Item .env.example .env
```

Edit `server/.env` with your PostgreSQL connection settings and set `JWT_SECRET` to a random string of at least 32 characters. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (at least 12 characters) to provision the initial administrator account during setup. Optionally configure `STRIPE_SECRET_KEY` (`sk_test_...`) for Stripe Hosted Checkout and `BREVO_API_KEY` (or `SMTP_` settings) with `SMTP_FROM` and `BOOKING_ALERT_EMAIL` for booking emails. Ticket prices are calculated in EUR (`€`).

Install dependencies, run migrations and seed data, and start the API server:

```powershell
npm install
npm run db:setup
npm run dev
```

### 2. Frontend Client (`client/`)
In a second terminal:

```powershell
cd client
npm install
npm run dev
```

- Frontend App: `http://localhost:5173`
- Backend API: `http://localhost:3000`
- Health Check: `http://localhost:3000/api/health`

## Database Migrations & Seed Pipeline

`npm run db:setup` (inside `server/`) applies numbered SQL files from [`database/migrations/`](./database/migrations/) in order and records each applied file in `schema_migrations`. Each migration runs once inside its own transaction:

- `001_init.sql` — Core tables (`users`, `movies`, `auditoriums`, `screenings`, `bookings`, `booking_seats`) and constraints.
- `002_movie_release_year.sql` — Movie `release_year` validation.
- `003_user_accounts.sql` — User profile fields and `customer` / `staff` / `admin` roles.
- `004_booking_payment_details.sql` — Booking `payment_status` and `transaction_id`.
- [`database/seeds/001_demo_data.sql`](./database/seeds/001_demo_data.sql) — Idempotent 40-movie catalogue, Oulu & Tampere auditoriums, and initial showtimes (safe to rerun without duplicating records).
- `005_featured_movies.sql` — Featured hero carousel columns (`backdrop_url`, `trailer_url`, `is_featured`).
- `006_coming_soon_movies.sql` & `007_remove_sonic_from_coming_soon.sql` — Exact `release_date` support and 2027 Coming Soon titles.
- `008_booking_payment_lifecycle.sql` — Member `customer_id`, `counter_paid_at`, `refund_status`, and unique `refund_id` tracking.

To evolve the schema, add a new consecutively numbered SQL file under `database/migrations/` rather than editing an already-applied migration, then run `npm run db:setup`.

## Automated Testing & Code Quality

### Backend Unit Tests (26 Tests)
Covers migration ordering, movie/release-date validation, password hashing, customer/staff/admin token middleware, error sanitization, unpaid counter reservation expiry, cancellation cutoffs, and idempotent Stripe refund handling:

```powershell
cd server
npm test
```

### Frontend Linter & Production Build
```powershell
cd client
npm run lint
npm run build
```

### Cypress End-to-End (E2E) Browser Tests
Runs deterministic browser E2E tests covering public catalogue navigation, Coming Soon filtering, title search, customer authentication, counter seat reservations, booking lookup, and booking cancellation.

With both `server` (`http://localhost:3000`) and `client` (`http://localhost:5173`) running:

```powershell
cd client
npm run cy:run
```

Use `npm run cy:open` to launch the interactive Cypress runner. The E2E suite uses intercepted API fixtures so test runs never charge Stripe or mutate live bookings.

## Business Policies & Configuration Notes

- Booking Verification: Both the `FH-...` booking reference and matching customer email address are required to view or cancel a booking.
- 2-Hour Cutoff Window: Customer/staff cancellations and new counter reservations close 2 hours before `starts_at`; unpaid counter holds expire automatically at that 2-hour mark.
- Refund Integrity: Cancelling a Stripe-paid booking issues an idempotent test refund before releasing seats; if Stripe cannot complete the refund, the booking remains active. Counter-paid refunds are flagged as `manual_required` for staff completion.
- Stripe Test-Only Guard: Live Stripe keys (`sk_live_`) are rejected by the server; all checkout and refund flows run strictly in Stripe Test Mode (`sk_test_`). Configure `STRIPE_WEBHOOK_SECRET` for signed webhook verification.
- Referential Integrity: Movies with screening history cannot be deleted (`409 Conflict`), and screenings with confirmed bookings cannot be edited or cancelled.
- Email Fault Tolerance: Booking confirmation never depends on email availability; if email is unconfigured or fails, the booking still commits and returns the `FH-...` reference on screen.
- Custom API Base URL: Set `VITE_API_BASE_URL` in the client environment when pointing the frontend to a remote API URL.

## Project Structure & Documentation

```text
FlimHall/
├── client/                 # React 19 + Vite frontend SPA & Cypress E2E suite
├── server/                 # Node.js + Express 5 REST API, services & unit tests
├── database/               # PostgreSQL SQL migrations (001–008) & demo seed data
├── docs/                   # Project documentation, requirements, API & ERD specs
├── architecture.md         # Detailed 3-tier system architecture specification
└── README.md               # Project overview, setup & testing guide
```

- System Architecture Diagram (PDF): [`docs/FlimHall_Architecture_Diagram.pdf`](./docs/FlimHall_Architecture_Diagram.pdf)
- System Architecture Specification: [`architecture.md`](./architecture.md)
- Requirements Specification: [`docs/requirements.md`](./docs/requirements.md)
- Product Backlog: [`docs/product-backlog.md`](./docs/product-backlog.md)
- REST API Reference: [`docs/api-reference.md`](./docs/api-reference.md)
- Database ERD: [`docs/database-erd.md`](./docs/database-erd.md)
- Git Workflow & Team Guides: [`docs/git-workflow.md`](./docs/git-workflow.md) · [`docs/team-roles.md`](./docs/team-roles.md) · [`docs/team-rules.md`](./docs/team-rules.md)

## Team G — Oulu University of Applied Sciences (Oamk)

Developed for Advanced Web Applications Project (`ID00CS47-3007`):
- Ashish Kumar Nuniya
- Sagar Acharya
- Rubayat Kabir Tonmoy
