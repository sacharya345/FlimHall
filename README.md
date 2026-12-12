# FlimHall

FlimHall is a full-stack movie theater booking application with a React/Vite
frontend, an Express API, and PostgreSQL persistence.

## Features

- Browse, search, and filter movies by genre; view release years, details, and future showtimes.
- Browse movies with future release dates through the Coming Soon tab; staff can manage release dates.
- View seat availability, choose seats, check prices, and confirm bookings.
- Retrieve a booking using its reference and booking email.
- Staff sign-in and protected tools to manage movies, screenings, and bookings.
- Cancel eligible bookings (at least two hours before showtime).
- Require a verified customer account to reserve seats for payment at the counter.
- Expire unpaid counter reservations two hours before showtime; Stripe-paid bookings cancelled within the cancellation window are automatically refunded.
- Send confirmation emails when SMTP is configured.

## Requirements

- Node.js 20.19+ or 22.12+
- PostgreSQL 14+

## Run locally

Configure PostgreSQL, then set up the API:

```powershell
createdb flimhall
cd server
Copy-Item .env.example .env
```

If `createdb` is unavailable, create the `flimhall` database using your
PostgreSQL administration tool. Edit `server/.env` with the database
credentials and set `JWT_SECRET` to a private random value of at least 32
characters. To provision the initial staff account, set `ADMIN_EMAIL` and
`ADMIN_PASSWORD` (at least 12 characters) before running setup. Configure the
optional `SMTP_*` settings to send confirmation emails. Demo ticket prices are
shown in USD.

```powershell
npm install
npm run db:setup
npm run dev
```

In another terminal:

```powershell
cd client
npm install
npm run dev
```

The website runs at `http://localhost:5173`, and the API runs at
`http://localhost:3000`. The health check is
`http://localhost:3000/api/health`.

## Cypress end-to-end tests

The Cypress suite runs deterministic browser tests against the local frontend.
It covers public catalogue navigation, Coming Soon filtering, customer
authentication, counter reservations, booking retrieval, and cancellation.

Start the API and frontend in two terminals:

```powershell
cd server
npm run dev
```

```powershell
cd client
npm run dev
```

Then run the browser suite from the `client` directory:

```powershell
npm run cy:run
```

Use `npm run cy:open` for the interactive Cypress runner. The tests use
intercepted API responses for stable fixtures and do not charge Stripe or
cancel real bookings.

The database setup command applies numbered SQL files from
[`database/migrations/`](./database/migrations/) in order and records each
successful migration in the `schema_migrations` table. Each migration runs
once, in its own transaction. The demo seed
[`database/seeds/001_demo_data.sql`](./database/seeds/001_demo_data.sql) runs
after migration `004` on every setup; it is safe to rerun and does not duplicate
sample movies, auditoriums, or screenings. Migration `005` runs after that seed
so it can initialize featured-movie data. Migration `006` adds movie release
dates and 2027 Coming Soon examples. Migration `007` removes Sonic the Hedgehog
4 from that sample list.
Migration `008` links account reservations to customers and records counter
payments and refund status.

To change the schema, add a new, consecutively numbered migration file rather
than editing an already-applied migration. From the `server` directory, run
`npm run db:setup` to apply it.
In the Staff movie form, set a future release date to put a movie in the Coming
Soon tab; it moves to the Now Playing catalogue once that date arrives. Do not
schedule screenings until showtimes should be bookable.

## Policies and configuration

- A booking reference and matching customer email are both required to retrieve
  booking details.
- Booking cancellation is available to staff until two hours before the
  screening.
- Customer cancellation of a Stripe-paid booking issues a full Stripe refund.
  Cancellation must be at least two hours before showtime. Counter payments
  are recorded by staff and any counter refund is handled manually by staff.
- Configure `STRIPE_WEBHOOK_SECRET` for signed Stripe refund updates; a refund
  still processing will keep its booking active and seats held until Stripe
  confirms completion.
- Stripe is restricted to test mode in this application; refunds are test
  refunds until a production payment configuration is deliberately introduced.
- A screening cannot be cancelled if it has confirmed bookings.
- A screening with confirmed bookings cannot be edited.
- A movie with screening history cannot be deleted; edit it or cancel its
  future screenings instead.
- Booking confirmation does not depend on email delivery. If SMTP is missing or
  delivery fails, the booking remains saved and the result tells the customer
  to keep their reference.
- Set `VITE_API_BASE_URL` in the client environment to use a different API URL.

## Project structure
- `client/` contains of the frontend application
- `server/` contains of the API layer and business logic
- `database/` contains schema and seed-related files
- `docs/` contains project planning and requirements assets
  
- `client/` — React application
- `server/` — Express API, authentication, and business logic
- `database/` — PostgreSQL migration and demo seed
- `docs/` — planning and requirements
