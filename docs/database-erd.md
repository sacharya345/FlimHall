
# FilmHall Database ERD

## 1. Overview

FilmHall uses PostgreSQL to store movies, auditoriums, screenings, bookings, booking seats, and staff accounts.

The database contains six main tables defined in `database/migrations/001_init.sql`.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    USERS {
        bigint id PK
        text email UK
        text name
        text location
        text password_hash
        text role "customer, staff, admin"
        timestamptz created_at
    }

    MOVIES {
        bigint id PK
        text title UK
        text description
        text genre
        integer duration_min
        text age_rating
        text poster_url
        text backdrop_url
        text trailer_url
        boolean is_featured
        integer release_year
        date release_date
        timestamptz created_at
        timestamptz updated_at
    }

    AUDITORIUMS {
        bigint id PK
        text name UK
        integer seat_rows
        integer seat_columns
    }

    SCREENINGS {
        bigint id PK
        bigint movie_id FK
        bigint auditorium_id FK
        timestamptz starts_at
        numeric base_price
        text status
        timestamptz created_at
    }

    BOOKINGS {
        bigint id PK
        text booking_ref UK
        text customer_name
        text customer_email
        bigint customer_id FK
        bigint screening_id FK
        numeric total_price
        text status
        text payment_status
        text transaction_id
        timestamptz counter_paid_at
        text refund_status
        text refund_id
        timestamptz created_at
    }

    BOOKING_SEATS {
        bigint id PK
        bigint booking_id FK
        bigint screening_id FK
        text seat_label
        numeric price
    }

    MOVIES ||--o{ SCREENINGS : has
    AUDITORIUMS ||--o{ SCREENINGS : hosts
    SCREENINGS ||--o{ BOOKINGS : receives
    USERS ||--o{ BOOKINGS : owns
    BOOKINGS ||--o{ BOOKING_SEATS : contains
    SCREENINGS ||--o{ BOOKING_SEATS : allocates
```

## 3. Database Relationships

| Relationship | Type | Description |
|---|---|---|
| Movies → Screenings | One-to-Many | A movie can have multiple screenings |
| Auditoriums → Screenings | One-to-Many | An auditorium can host multiple screenings |
| Screenings → Bookings | One-to-Many | A screening can have multiple bookings |
| Bookings → Booking Seats | One-to-Many | A booking can contain multiple seats |
| Screenings → Booking Seats | One-to-Many | Seat allocations belong to a screening |

## 4. Database Design Notes

- PostgreSQL is used as the relational database.
- Primary keys uniquely identify each record.
- Foreign keys connect related tables.
- Booking seats store seat labels instead of referencing a separate seats table.
- Auditorium seating capacity is defined using rows and columns.
- Staff accounts are stored in the `users` table.
- Customer information is stored directly in the `bookings` table.
- Migration `002_movie_release_year.sql` adds the movie release year.
- Migration `003_user_accounts.sql` adds staff/customer profile fields and allows customer accounts.
- Migration `004_booking_payment_details.sql` adds booking payment status and transaction details.
- Migration `005_featured_movies.sql` adds featured-movie metadata.

## 5. Database Migration Files

- `database/migrations/001_init.sql` — Creates the six core tables and initial constraints/indexes.
- `database/migrations/002_movie_release_year.sql` — Adds the movie release year.
- `database/migrations/003_user_accounts.sql` — Adds user profile fields and customer role support.
- `database/migrations/004_booking_payment_details.sql` — Adds booking payment details.
- `database/migrations/005_featured_movies.sql` — Adds featured-movie fields and initializes featured titles.
- `database/migrations/006_coming_soon_movies.sql` — Adds release dates and seeds four 2027 Coming Soon movies.
- `database/migrations/007_remove_sonic_from_coming_soon.sql` — Removes Sonic the Hedgehog 4 from the Coming Soon examples.
- `database/migrations/008_booking_payment_lifecycle.sql` — Links customer accounts to counter reservations and tracks payment/refund state.
- `database/seeds/001_demo_data.sql` — Idempotently inserts sample movies, auditoriums, and screenings.
- Applied migration filenames and timestamps are stored in `schema_migrations`.

## 6. Conclusion

The FilmHall database schema supports movie browsing, screening management, seat reservations, and booking records.

The ERD documents the existing database structure and its relationships.
