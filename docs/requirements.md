# FlimHall — Requirements Specification

**Course:** Advanced Web Applications Project (`ID00CS47-3007`, Oamk)  
**Team G:** Ashish Kumar Nuniya, Sagar Acharya, Rubayat Kabir Tonmoy  
**Client / Supervisor:** Jukka Nevalainen  
**Document Version:** `v1.4` (Approved Final Delivery Baseline)

---

## 1. Project Overview & Business Goals

- **Project name:** FlimHall (Oulu & Tampere Cinema Locations)
- **Technology stack:** React 19 (Vite), Node.js 22, Express 5, PostgreSQL 18, Stripe Test API, Brevo Transactional Email API, Render Cloud.
- **Business purpose:** Provide a web platform where cinema customers can browse current and upcoming movies across Oulu and Tampere auditoriums, inspect real-time seat availability, purchase tickets online without an account or reserve seats for counter payment with a member account, retrieve bookings, and cancel eligible tickets before the cutoff deadline. Theater staff and administrators manage movies, screenings, counter payments, cancellations, and staff accounts through role-protected tools.
- **User roles:**
  - **Guest Customers:** Browse catalogue/trailers, select seats, pay online via Stripe Test Checkout without creating an account, retrieve bookings, and cancel eligible bookings.
  - **Registered Customer Members:** Sign in with an 8-hour customer token to reserve seats for payment at the cinema counter (`PAY_AT_COUNTER`).
  - **Theater Staff:** Authenticate to manage movies, schedule/cancel screenings, view bookings, record counter payments/manual refunds, and cancel eligible bookings.
  - **Theater Administrators:** All staff capabilities plus creating and listing staff accounts.

---

## 2. Scope & Prioritization (MoSCoW)

| Priority | Meaning in This Delivery | Included Capabilities |
|---|---|---|
| **MUST** | Required for acceptable delivery | Movie catalogue & details (`FR-01`, `FR-02`), Oulu/Tampere screenings (`FR-04`), real-time seat map & concurrency lock (`FR-05`, `FR-06`, `BR-07`), EUR price calculation (`FR-07`), guest online Stripe Test Checkout (`FR-08`), staff authentication (`FR-12`), movie/screening/booking administration (`FR-13`–`FR-15`). |
| **SHOULD** | Important capabilities delivered in scope | Title search & genre/location filtering (`FR-03`), member counter reservation & auto-expiry (`FR-09`), booking lookup (`FR-10`), customer & staff cancellation with automatic Stripe refunds (`FR-11`, `FR-16`), admin staff provisioning (`FR-17`). |
| **COULD** | Delivered value-add enhancements | Dynamic 6-movie Featured Hero Carousel with trailers (`FR-01`), *Coming Soon* release-date catalogue (`FR-02`), Brevo HTTPS confirmation & admin alert emails (`FR-18`), clickable auditorium layout explorer & guided seat gap resolver. |
| **WON'T NOW** | **Explicitly outside this delivery** | **`WN-01`:** Direct transfer of a purchased ticket to another movie or screening (customers cancel eligible tickets for a refund and book the new screening).<br>**`WN-02`:** Live real-money card charging (`sk_live_` keys are blocked by server validation; Stripe runs strictly in Test Mode).<br>**`WN-03`:** SMS notifications and food/snack concession ordering. |

---

## 3. Functional Requirements, Acceptance Criteria & Verification

Every approved requirement is linked to its customer source, `Given / When / Then` acceptance criterion, verification method (`Demonstration`, `Test`, `Inspection`, `Analysis`, or `Log / API`), and concrete evidence.

### 3.1 Customer Requirements

| ID | Priority | Source | Requirement Statement | Acceptance Criteria (`AC`) | Verification | Evidence |
|---|---|---|---|---|---|---|
| **FR-01** | Must | Client review | The system shall display up to 6 featured movies (`is_featured = true`) in an auto-rotating hero carousel and all active movies in the catalogue with title, poster, genre, duration, age rating, and release year. | **AC-01.1:** *Given* movies exist in PostgreSQL, *When* a user opens the homepage, *Then* `GET /api/movies/featured` and `GET /api/movies` render the 6 featured slides and full catalogue from the database. | Demonstration, Log / API | Homepage hero & catalogue + `GET /api/movies/featured` (`200 OK`) |
| **FR-02** | Must | Client Q&A | The system shall display movie descriptions, trailers (when configured), and exact release dates, separating future releases (`release_date > CURRENT_DATE`) into a *Coming Soon* tab without bookable showtimes. | **AC-02.1:** *Given* a movie has a future `release_date`, *When* the catalogue loads, *Then* the movie appears under *Coming Soon* and its release year matches `release_date`. | Test, Demonstration | `adminController.test.js` (`TC-02`–`TC-04`) + *Coming Soon* UI tab |
| **FR-03** | Should | Initial brief & review | The system shall allow customers to search movies by case-insensitive title substring (up to 100 characters) and filter by genre and cinema city (Oulu / Tampere). | **AC-03.1:** *Given* a customer enters a title or selects a genre/city, *When* the filter applies, *Then* only matching movies/screenings are displayed, or an empty-state message appears when zero items match. | Demonstration, Inspection | Search bar, genre select & Oulu/Tampere location bar |
| **FR-04** | Must | Client review | The system shall display scheduled future screenings for Now Playing movies within operating hours (`11:00`–`22:00` `Europe/Helsinki`), showing date, start/end times, auditorium name, base EUR price, and remaining available seats. | **AC-04.1:** *Given* a Now Playing movie is selected, *When* `GET /api/movies/:id/screenings` completes, *Then* only `scheduled` future screenings between `11:00` and `22:00` Helsinki time are listed. | Demonstration, Log / API | `GET /api/movies/:id/screenings` JSON & screening cards |
| **FR-05** | Must | Client review | The system shall display the auditorium seat map for a selected screening, visually distinguishing available seats, selected seats, booked seats, staff-only seat `A1`, and front-row wheelchair spaces. | **AC-05.1:** *Given* a screening has confirmed bookings, *When* `GET /api/screenings/:id/seats` is called, *Then* `A1` is marked `staffOnly: true`, booked seats are marked `available: false`, and unbooked seats are `available: true`. | Demonstration, Log / API | Color-coded `SeatMap.jsx` + `GET /api/screenings/:id/seats` |
| **FR-06** | Must | Client review | The system shall allow customers to select 1 to 6 available seats (or front-row open wheelchair spaces) per payment and apply child (50% off) and wheelchair (20% off) ticket pricing rules. | **AC-06.1:** *Given* a customer selects seats on an active screening, *When* they attempt to select `A1` or more than 6 total tickets, *Then* selection is blocked with an explicit rule message. | Demonstration, Inspection | `SeatMap.jsx`, `bookingController.js`, `stripeController.js` |
| **FR-07** | Must | Initial brief | The system shall calculate and display the itemized and total ticket price in Euros (`EUR`, `€`) prior to payment or counter reservation confirmation. | **AC-07.1:** *Given* adult, child, or wheelchair tickets are selected, *When* the selection changes, *Then* the form displays unit prices and exact total EUR before submission. | Demonstration | Booking summary panel & Stripe line item total |
| **FR-08** | Must | Client Q1 & Q2 | The system shall allow a signed-out guest (or signed-in member) to purchase 1–6 tickets online via Stripe Hosted Checkout (Test Mode) and receive a unique `FH-...` booking reference without creating a user account. | **AC-08.1:** *Given* the customer is signed out, *When* they select available seats, enter name and email, and complete Stripe test payment, *Then* `payment_status` becomes `'paid'`, a unique `FH-...` ticket is created, and no user account is created. | Demonstration, Log / API | Stripe Dashboard logs, `server/logs/stripe-payments.log`, PostgreSQL `bookings` row |
| **FR-09** | Should | Client Q1 & Q2 | The system shall allow a signed-in customer member to reserve 1–6 seats for counter payment (`PAY_AT_COUNTER`) up to 2 hours before showtime, and automatically expire unpaid holds at the 2-hour deadline. | **AC-09.1:** *Given* a signed-in customer reserves seats with `PAY_AT_COUNTER` more than 2 hours before `starts_at`, *When* `starts_at <= now() + 2 hours` and payment has not been recorded, *Then* the reservation transitions to `status = 'cancelled'`, `payment_status = 'expired'` and releases its seats. | Test, Demonstration | `auth.test.js` (`TC-06`, `TC-07`) & `bookingLifecycle.test.js` (`TC-15`) |
| **FR-10** | Should | Initial brief | The system shall allow customers to retrieve their booking details only when providing both a valid `FH-...` booking reference and the matching customer email address (case-insensitive). | **AC-10.1:** *Given* a booking exists, *When* a user submits `GET /api/bookings/:reference?email=...`, *Then* booking details are returned for a matching pair (`200 OK`) and `404 Not Found` is returned if either field does not match. | Demonstration, Inspection | *Find booking* view & `retrieveBooking` SQL query |
| **FR-11** | Should | Client Q4 & sprint review | The system shall allow customers to cancel a confirmed booking at least 2 hours before screening `starts_at`, issuing an automatic idempotent Stripe refund for online-paid bookings and releasing the seats. | **AC-11.1:** *Given* a confirmed Stripe-paid booking is more than 2 hours before `starts_at`, *When* the customer cancels with matching reference and email, *Then* Stripe issues a refund (`payment_status = 'refunded'`), `status` becomes `'cancelled'`, and seats become available again. | Test, Log / API | `bookingLifecycle.test.js` (`TC-11`–`TC-14`) & `stripeService.test.js` (`TC-25`, `TC-26`) |

### 3.2 Theater Staff & Administration Requirements

| ID | Priority | Source | Requirement Statement | Acceptance Criteria (`AC`) | Verification | Evidence |
|---|---|---|---|---|---|---|
| **FR-12** | Must | Initial brief | The system shall authenticate staff and admin accounts using `scrypt` password hashes and require a valid HMAC-SHA256 Bearer token on all `/api/admin/*` routes. | **AC-12.1:** *Given* an unauthenticated or customer request hits `/api/admin/*`, *When* the middleware evaluates the header, *Then* the server rejects the request with `401 Unauthorized` (or `403 Forbidden` for non-admin on `/api/admin/staff`). | Test, Analysis | `auth.test.js` (`TC-05`, `TC-08`–`TC-10`) |
| **FR-13** | Must | Initial brief | The system shall allow authorized staff to create, update, and delete movies, rejecting deletion when a movie has existing screening history. | **AC-13.1:** *Given* a movie has associated rows in `screenings`, *When* staff sends `DELETE /api/admin/movies/:id`, *Then* the server returns `409 Conflict` and preserves the movie record. | Test, Demonstration | `adminController.test.js` + Staff Movies panel |
| **FR-14** | Must | Initial brief & review | The system shall allow authorized staff to create, edit, and cancel screenings within `11:00`–`22:00` Helsinki time while preventing auditorium time overlaps and blocking edits/cancellations when confirmed bookings exist. | **AC-14.1:** *Given* an auditorium already has an overlapping scheduled screening, *When* staff submits a conflicting start time, *Then* the server rejects it with `409 Conflict`. | Demonstration, Inspection | `adminController.js` overlap check & `FOR UPDATE` lock |
| **FR-15** | Must | Client Q2 & review | The system shall allow authorized staff to view customer bookings (filtered optionally by screening) and record counter payments (`paid_at_counter`) and manual counter refunds. | **AC-15.1:** *Given* a confirmed `PAY_AT_COUNTER` booking exists, *When* staff triggers `POST /api/admin/bookings/:id/mark-counter-paid`, *Then* `payment_status` updates to `'paid_at_counter'` with `counter_paid_at` timestamp. | Demonstration, Inspection | Staff Bookings panel & `adminController.js` |
| **FR-16** | Should | Client Q4 | The system shall allow authorized staff to cancel eligible confirmed bookings at least 2 hours before showtime, applying the same Stripe refund / manual counter refund rules and releasing seats. | **AC-16.1:** *Given* a confirmed booking is at least 2 hours before `starts_at`, *When* staff cancels it, *Then* the booking status becomes `'cancelled'`, refund lifecycle executes, and seat count updates immediately. | Test, Demonstration | `bookingLifecycle.test.js` (`TC-11`–`TC-14`) |
| **FR-17** | Should | Client review | The system shall allow administrators (`role = 'admin'`) to list and create theater staff accounts. | **AC-17.1:** *Given* an authenticated `staff` (non-admin) user calls `POST /api/admin/staff`, *When* `requireAdmin` runs, *Then* the server rejects the call with `403 Forbidden`. | Test | `auth.test.js` (`TC-10`) |
| **FR-18** | Could | Client Q5 | The system shall send booking confirmation emails to customers and booking alert emails to the cinema alert address via Brevo HTTPS API (`port 443`, with SMTP fallback) without failing the booking if email delivery is unavailable. | **AC-18.1:** *Given* a booking is confirmed, *When* `BREVO_API_KEY` is configured (or unavailable), *Then* the booking commits (`201 Created` / `200 OK`) and `emailStatus` reports `'sent'`, `'failed'`, or `'not_configured'`. | Demonstration, Log / API | Live email inbox on Render & `emailService.js` |

---

## 4. Business Rules (`BR`)

| ID | Category | Rule Definition |
|---|---|---|
| **BR-01** | Permission | **Staff-Only Seat `#1` (`A1`):** Seat `A1` in every auditorium is reserved permanently for theater staff and cannot be selected or booked by customers (`400 Bad Request`). |
| **BR-02** | Limit | **6-Ticket Maximum per Payment:** A single booking/payment cannot exceed 6 tickets. Customers purchasing 7 or more tickets complete a second booking and payment for additional seats. |
| **BR-03** | Exception | **Auditorium Layout & Discounts:** Auditoriums use 10 seats per row with snake numbering from the front screen, skipping Row 13 and Seat `#13`. Child tickets (age <= 12) receive a 50% discount; open wheelchair spaces in front of Row 1 receive a 20% discount. |
| **BR-04** | Limit | **FlimHall Cinema Locations & Operating Window:** Supported venues are FlimHall Oulu (`Kauppurienkatu 45, 90100 Oulu`) and FlimHall Tampere (`Hämeenkatu 27, 33100 Tampere`), each operating 100-seat (`10×10`) and 200-seat (`20×10`) halls between `11:00` and `22:00` (`Europe/Helsinki`). |
| **BR-05** | Limit | **Seat Selection Hold & Counter Cutoff:** Active UI seat selections carry a 15-minute countdown timer. Unpaid `PAY_AT_COUNTER` reservations close 2 hours before `starts_at` and automatically expire 2 hours before `starts_at`. |
| **BR-06** | Limit & Success | **2-Hour Cancellation & Refund Rule:** Cancellations are permitted only until 2 hours before `starts_at`. Stripe-paid bookings issue an idempotent Stripe refund before releasing seats; if Stripe cannot complete the refund, the booking remains active. Counter-paid cancellations set `refund_status = 'manual_required'`. |
| **BR-07** | Conflict | **Concurrent Seat Locking:** Seat booking transactions execute `SELECT ... FROM screenings WHERE id = $1 FOR UPDATE`, serializing concurrent requests for the same screening so only the first transaction commits and any conflicting seat request rolls back with `HTTP 409 Conflict`. |
| **BR-08** | Lifecycle | **Per-Screening Seat Isolation & Post-Show Release:** Booked seats lock only for their `screening_id` while `starts_at + duration_min + 12 minutes > now()`. Once a screening ends, seats automatically show available for future screenings. |
| **BR-09** | Failure | **External Service Isolation & Test-Mode Safety:** Email failures never roll back a saved booking. Live Stripe keys (`sk_live_`, `rk_live_`) are rejected by the server so only Stripe Test Mode (`sk_test_`) transactions can execute. |
| **BR-10** | Integrity | **Historical Record Protection:** Foreign keys use `ON DELETE RESTRICT`; movies with screenings cannot be deleted, and screenings with confirmed bookings cannot be modified or cancelled. |

---

## 5. Non-Functional Requirements (`NFR`)

| ID | Quality Attribute | Measurable Requirement | Verification Method |
|---|---|---|---|
| **NFR-01** | **Performance** | The API and frontend shall return and render movie listings within `3 seconds` for at least `95%` of requests under a load of `100` concurrent users in the agreed test environment (excluding free-tier cold spin-up). | Measurement / Log |
| **NFR-02** | **Security** | Passwords shall be hashed with `crypto.scrypt` and unique 16-byte random salts, verified via `timingSafeEqual`. All `/api/admin/*` and counter-hold mutations shall enforce server-side HMAC-SHA256 Bearer token verification and parameterized SQL queries (`$1, $2, ...`). | Test & Code Inspection (`auth.test.js`, `errorHandler.test.js`) |
| **NFR-03** | **Usability** | At least `90%` of first-time test users shall locate a movie, choose an Oulu or Tampere screening, select seats, and reach checkout review within `3 minutes` without external assistance. | Demonstration / Usability Walkthrough |
| **NFR-04** | **Compatibility & Responsiveness** | The UI shall function without overlapping controls across mobile (`>= 320px`), tablet (`768px`), and desktop (`>= 1280px`) viewports on the latest two stable versions of Chrome, Edge, Firefox, and Safari, and respect `prefers-reduced-motion`. | Demonstration & Inspection |
| **NFR-05** | **Booking Integrity** | Zero duplicate confirmed seat allocations shall occur for the same `screening_id` when multiple users submit identical seat selections concurrently. | Inspection & Concurrency Test (`FOR UPDATE` + `409 Conflict`) |

---

## 6. Resolved Client Decisions

- **Q1 — Customer Accounts vs. Guest Checkout:** Guests can purchase tickets online without registering; optional customer registration/login is required only for *Reserve & Pay at Theater Counter*.
- **Q2 — Payment Methods:** Both online payment (Stripe Hosted Checkout in Test Mode) and cinema counter reservation (`PAY_AT_COUNTER`, closing/expiring 2 hours before showtime) are supported in Euros (`EUR`).
- **Q3 — Cinema Locations & Capacities:** Multi-location support for FlimHall Oulu (`Kauppurienkatu 45`) and FlimHall Tampere (`Hämeenkatu 27`) with 100-seat and 200-seat auditoriums.
- **Q4 — Cancellation & Refunds:** Both customers and staff can cancel confirmed bookings up to 2 hours before showtime; online Stripe payments trigger automatic idempotent Stripe refunds, and counter-paid tickets flag manual staff refund completion.
- **Q5 — Confirmation & Alerts:** Customers receive an on-screen receipt (`FH-...`) plus an email confirmation via Brevo HTTPS API (`port 443`); administrators receive a new-booking alert email.
- **Q6 — Auditorium Seat Rules:** Seat `A1` is reserved for staff only, Row 13 and Seat `#13` are skipped, single-seat gaps are detected, maximum 6 tickets per payment, child 50% discount, and front-row open wheelchair area 20% discount.

---

## 7. Constraints, Assumptions & External Dependencies

### Constraints
- **C1:** Payment processing must operate strictly in Stripe Test Mode (`sk_test_`); no real financial charges or live card data storage are permitted.
- **C2:** Free-tier Render web instances block outbound SMTP ports (`25`, `465`, `587`), requiring transactional emails in production to use HTTPS (`port 443`).
- **C3:** Final project delivery, public GitHub repository, live deployment links, Architecture Diagram PDF, and Self/Peer reviews must be submitted before **Monday, 14 December 2026 at 09:00**.

### Assumptions
- **A1:** All screening schedules and cancellation deadlines operate in Finnish cinema time (`Europe/Helsinki`).
- **A2:** Theater staff verify child age eligibility and collect/refund counter cash or card payments physically at the box office.

### External Dependencies
- **D1:** Render Cloud Platform (`flimhall-frontend`, `flimhall-api`, `flimhall-db` PostgreSQL 18).
- **D2:** Stripe Test API (`api.stripe.com` / `checkout.stripe.com`) for hosted test payments and refunds.
- **D3:** Brevo Transactional Email REST API (`api.brevo.com`) for cloud email delivery.

---

## 8. Approved Baseline & Change Log

| Version | Date | Source | Classification | Summary of Agreed Change | Status |
|---|---|---|---|---|---|
| `v1.0` | 2026-10-30 | Initial client brief | Baseline | Core movie browsing, seat selection, guest booking (`FR-01`–`FR-15`), measurable `NFR-01`–`NFR-05`, PostgreSQL schema `001`–`002`. | Approved |
| `v1.1` | 2026-11-19 | Weekly client review | Scope clarification | Added FlimHall Oulu & Tampere 100/200-seat auditoriums, snake numbering, Row 13/#13 skip, single-seat gap check, EUR pricing, child (50%) & wheelchair (20%) discounts (`003`–`004`). | Approved |
| `v1.2` | 2026-12-03 | Weekly client review | Added requirements | Integrated Stripe Hosted Checkout (Test Mode), enforced max 6 tickets per single payment (`BR-02`), locked Seat `A1` for staff only (`BR-01`), and set `11:00`–`22:00` screening hours. | Approved |
| `v1.3` | 2026-12-08 | Weekly client review | Added requirements | Added dynamic 6-movie Featured Hero Carousel (`005_featured_movies.sql`) and *Coming Soon* `release_date` support (`006`–`007`). | Approved |
| `v1.4` | 2026-12-11 | Final sprint review | Change & verification | Finalized 2-hour cancellation & unpaid counter expiry lifecycle (`008_booking_payment_lifecycle.sql`), automatic idempotent Stripe refunds, Brevo HTTPS email delivery on Render, and 26 automated backend unit tests. | Approved |
