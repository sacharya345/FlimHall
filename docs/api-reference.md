# FlimHall REST API Reference

**Base URL (Local):** `http://localhost:3000/api`  
**Base URL (Production):** `https://flimhall-api.onrender.com/api`  
**Content-Type:** `application/json` (except `POST /api/stripe/webhook`, which expects a raw JSON payload for Stripe signature verification)

---

## 1. Health & System Status

### `GET /api/health`
Returns API service availability, process uptime in seconds, and current ISO timestamp.

Response (`200 OK`):
```json
{
  "status": "ok",
  "service": "flimhall-api",
  "uptime": 142.51,
  "timestamp": "2026-12-12T20:00:00.000Z"
}
```

---

## 2. Authentication Endpoints

### `POST /api/auth/login`
Authenticates a theater `staff` or `admin` account using `crypto.scrypt` password verification and returns an 8-hour HMAC-SHA256 Bearer token.

Request Body:
```json
{
  "email": "staff@example.com",
  "password": "your-password"
}
```
Responses: `200 OK` (`{ token, staff }`), `400 Bad Request`, `401 Unauthorized`.

### `POST /api/auth/customer`
Signs in an existing `customer` account or registers a new `customer` account (password >= 6 characters) and returns an 8-hour customer Bearer token required for `PAY_AT_COUNTER` seat reservations.

Request Body:
```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "secretPassword123"
}
```
Responses: `200 OK` (existing customer), `201 Created` (new customer), `400 Bad Request`, `401 Unauthorized`, `409 Conflict` (email belongs to staff).

### `POST /api/auth/staff`
Creates a new `staff` account when authorized with valid Main Admin Owner credentials (`ownerEmail`, `ownerPassword`).

---

## 3. Public Movie, Screening & Seat Endpoints

### `GET /api/movies`
Returns movies ordered alphabetically by title, including `release_date` (`YYYY-MM-DD`), `is_coming_soon`, `is_featured`, `backdrop_url`, `trailer_url`, and `has_upcoming_screenings`.
- Query parameters:
  - `search` (optional, max 100 chars): Case-insensitive title substring filter.
  - `genre` (optional, max 80 chars): Case-insensitive exact genre filter.

### `GET /api/movies/featured`
Returns up to 6 featured movies (`is_featured = true`) with `poster_url`, `backdrop_url`, and `trailer_url` for the homepage hero carousel.

### `GET /api/movies/genres`
Returns a sorted array of distinct non-empty movie genres.

### `GET /api/movies/:id`
Returns full details for a single movie by integer ID (`404 Not Found` if missing).

### `GET /api/movies/:id/screenings`
Expires any overdue unpaid counter reservations, ensures upcoming Oulu & Tampere showtimes exist for active Now Playing movies, and returns scheduled future screenings within operating hours (`11:00`–`22:00` `Europe/Helsinki`), including `auditorium`, `starts_at`, `ends_at`, `base_price` (EUR), and `available_seats`.
- Query parameters:
  - `date` (optional, `YYYY-MM-DD`): Filters screenings by calendar date.

### `GET /api/screenings/:id/seats`
Expires overdue unpaid counter holds and returns screening metadata plus the full auditorium seat array (`label`, `available`, `staffOnly`).
- Seat `A1` always returns `available: false, staffOnly: true`.
- Confirmed booked seats for that `screening_id` return `available: false` until the screening ends (`starts_at + duration_min + 12m`), after which seats return to normal availability for future screenings.
- Responses: `200 OK`, `404 Not Found`, `409 Conflict` (screening cancelled or already started).

---

## 4. Customer Booking, Counter Hold & Cancellation Endpoints

### `POST /api/bookings`
Creates a member **Reserve & Pay at Theater Counter** (`paymentStatus: "PAY_AT_COUNTER"`) reservation for **1 to 6 seats** inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` row locking to prevent double bookings.
- **Authorization:** Requires `Authorization: Bearer <customer_token>` (`401 Unauthorized` if missing, expired, or non-customer).
- **Business validations:**
  - Maximum 6 tickets per reservation (`400 Bad Request` if `> 6`).
  - Seat `A1` is rejected (`400 Bad Request`, reserved for staff).
  - Closes 2 hours before `starts_at` (`409 Conflict`).
  - Rejects already-occupied seats with `409 Conflict` and rolls back cleanly.
  - Triggers non-blocking customer confirmation and admin alert emails via Brevo HTTPS API (with SMTP fallback).

Request Body:
```json
{
  "screeningId": 12,
  "seats": ["B4", "B5"],
  "totalPrice": 28.00,
  "paymentStatus": "PAY_AT_COUNTER"
}
```
Responses: `201 Created` (`{ booking, emailStatus, message }`), `400 Bad Request`, `401 Unauthorized`, `409 Conflict`.

### `GET /api/bookings/:reference?email=<customer_email>`
Retrieves booking details (`booking_ref`, `movie_title`, `auditorium`, `starts_at`, `seats`, `total_price`, `status`, `payment_status`, `refund_status`) when both reference and email match (`404 Not Found` otherwise).

### `POST /api/bookings/:reference/cancel`
Cancels an eligible confirmed customer booking **at least 2 hours before `starts_at`**.
- Verifies matching `reference` and `body.email`.
- **Stripe-paid bookings (`payment_status = 'paid'`):** Issues an idempotent Stripe refund (`stripe.refunds.create`) before marking `status = 'cancelled'`, `payment_status = 'refunded'`, `refund_status = 'refunded'` and releasing seats. If Stripe refund fails, the booking remains active (`502 Bad Gateway`).
- **Counter-paid bookings (`paid_at_counter`):** Marks `status = 'cancelled'`, `refund_status = 'manual_required'` for box-office staff refund.
- **Unpaid counter holds (`PAY_AT_COUNTER`):** Marks `status = 'cancelled'`, `payment_status = 'cancelled'` and releases seats immediately.

Request Body:
```json
{
  "email": "jane@example.com"
}
```
Responses: `200 OK`, `400 Bad Request`, `404 Not Found`, `409 Conflict` (already cancelled or within 2 hours of showtime), `502 Bad Gateway`.

---

## 5. Stripe Test Mode Checkout & Webhook Endpoints

### `POST /api/checkout-sessions`
Locks 1–6 available seats (`FOR UPDATE`) as `pending_payment` and creates a real **Stripe Hosted Checkout Session** (`checkout.stripe.com`, EUR currency, Test Mode `sk_test_` only). Available to both signed-out guests and signed-in members.

Responses: `201 Created` (`{ url, sessionId, bookingRef, paymentStatus }`), `400 Bad Request`, `409 Conflict` (seat taken), `503 Service Unavailable` (Stripe key not configured).

### `POST /api/stripe/verify-session`
Retrieves the Checkout Session from Stripe after redirect, updates the booking to `payment_status = 'paid'` with the Stripe PaymentIntent ID (`pi_...`), writes to the Stripe audit log, and sends customer + admin booking emails via Brevo HTTPS API.

### `POST /api/stripe/cancel-session`
Cancels an unpaid `pending_payment` hold when a customer clicks Back/Cancel on Stripe Hosted Checkout, immediately releasing the held seats.

### `POST /api/stripe/webhook`
Processes Stripe webhook events (`checkout.session.completed`, `checkout.session.expired`, `payment_intent.payment_failed`) using raw-body signature verification when `STRIPE_WEBHOOK_SECRET` is configured.

### `GET /api/stripe/status` & `GET /api/stripe/logs`
Returns current Stripe Test Mode connection status (masked `sk_test_` key, prohibiting `sk_live_` keys) and recent Stripe payment/webhook/refund audit entries.

---

## 6. Protected Staff & Admin Endpoints (`Authorization: Bearer <staff_token>`)

All `/api/admin/*` routes enforce `requireStaff` (`401 Unauthorized` if missing/invalid).

- `GET /api/admin/movies` — List all movies (including `release_date` and `is_featured`).
- `POST /api/admin/movies` — Create a movie (validates release year/date consistency and URLs).
- `PUT /api/admin/movies/:id` — Update movie metadata, poster/backdrop/trailer URLs, release date, or `is_featured`.
- `DELETE /api/admin/movies/:id` — Delete a movie with zero screening history (`204 No Content`, or `409 Conflict` if screenings exist).
- `GET /api/admin/auditoriums` — List auditoriums and row/column dimensions.
- `GET /api/admin/screenings` — List up to 200 screenings with movie and auditorium details.
- `POST /api/admin/screenings` — Schedule a new screening (`11:00`–`22:00` Helsinki time; checks auditorium duration overlaps with `FOR UPDATE`).
- `PUT /api/admin/screenings/:id` — Edit a scheduled screening that has no confirmed bookings (`409 Conflict` if bookings exist).
- `POST /api/admin/screenings/:id/cancel` — Cancel a future screening without confirmed bookings.
- `GET /api/admin/bookings` — List bookings with seats, `payment_status`, and `refund_status` (optional `?screeningId=` filter).
- `POST /api/admin/bookings/:id/cancel` — Cancel an eligible booking (>= 2 hours before showtime) and trigger the refund/seat-release lifecycle.
- `POST /api/admin/bookings/:id/mark-counter-paid` — Record box-office payment (`payment_status = 'paid_at_counter'`, `counter_paid_at = now()`) for a `PAY_AT_COUNTER` reservation.
- `POST /api/admin/bookings/:id/mark-counter-refund-complete` — Mark a `manual_required` counter refund as completed (`payment_status = 'refunded'`, `refund_status = 'refunded'`).
- `GET /api/admin/staff` *(`requireAdmin` — Admin role only, `403` for regular staff)* — List staff and admin accounts.
- `POST /api/admin/staff` *(`requireAdmin` — Admin role only, `403` for regular staff)* — Create a new `staff` or `admin` account.
