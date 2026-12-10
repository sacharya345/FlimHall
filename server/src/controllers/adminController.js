import pool from '../db.js';
import { httpError, parseId } from '../utils/httpError.js';
import { hashPassword } from '../utils/passwords.js';
<<<<<<< Updated upstream
import { ensureBookingSchema, issueStripeRefundIfPaid } from './bookingController.js';
=======
import { cancelBooking as cancelBookingLifecycle } from '../services/bookingCancellation.js';
>>>>>>> Stashed changes

export function validateMovie(input) {
  input = input && typeof input === 'object' ? input : {};
  const posterUrl = String(input.poster_url || '').trim() || null;
  const backdropUrl = String(input.backdrop_url || '').trim() || posterUrl;
  const trailerUrl = String(input.trailer_url || '').trim() || null;
  const releaseDate = String(input.release_date || '').trim() || null;
  const parsedReleaseDate = releaseDate ? new Date(`${releaseDate}T00:00:00.000Z`) : null;
  const movie = {
    title: String(input.title || '').trim(),
    description: String(input.description || '').trim(),
    genre: String(input.genre || '').trim(),
    duration_min: Number(input.duration_min),
    release_year: Number(input.release_year),
    release_date: releaseDate,
    age_rating: String(input.age_rating || '').trim(),
    poster_url: posterUrl,
    backdrop_url: backdropUrl,
    trailer_url: trailerUrl,
    is_featured: Boolean(input.is_featured)
  };
  if (!movie.title || movie.title.length > 180 || !movie.genre || movie.genre.length > 80
    || !Number.isInteger(movie.duration_min) || movie.duration_min < 1 || movie.duration_min > 600
    || !Number.isInteger(movie.release_year) || movie.release_year < 1888 || movie.release_year > 2100
    || (releaseDate && (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)
      || !Number.isFinite(parsedReleaseDate.getTime())
      || parsedReleaseDate.toISOString().slice(0, 10) !== releaseDate
      || Number(releaseDate.slice(0, 4)) !== movie.release_year))
    || movie.description.length > 5000 || movie.age_rating.length > 20
    || (movie.poster_url && movie.poster_url.length > 2048)
    || (movie.poster_url && !/^(https?:\/\/|\/posters\/)/i.test(movie.poster_url))
    || (movie.backdrop_url && movie.backdrop_url.length > 2048)
    || (movie.trailer_url && movie.trailer_url.length > 2048)) {
    throw httpError(400, 'Enter a title, genre, valid duration and release year, an optional matching release date, and an optional HTTP(S) or /posters/ poster URL.');
  }
  return movie;
}

async function withTransaction(work) {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    const result = await work(client);
    await client.query('COMMIT');
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Screening transaction rollback failed:', rollbackError);
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function listAdminMovies(req, res) {
  const { rows } = await pool.query(
    `SELECT id, title, description, genre, duration_min, age_rating, release_year,
            to_char(release_date, 'YYYY-MM-DD') AS release_date,
            poster_url, backdrop_url, trailer_url, is_featured, created_at, updated_at
     FROM movies ORDER BY title`
  );
  res.json(rows);
}

export async function createMovie(req, res) {
  const movie = validateMovie(req.body);
  const { rows } = await pool.query(
    `INSERT INTO movies (title, description, genre, duration_min, release_year, release_date, age_rating, poster_url, backdrop_url, trailer_url, is_featured)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [movie.title, movie.description, movie.genre, movie.duration_min, movie.release_year, movie.release_date, movie.age_rating, movie.poster_url, movie.backdrop_url, movie.trailer_url, movie.is_featured]
  );
  res.status(201).json(rows[0]);
}

export async function updateMovie(req, res) {
  const movie = validateMovie(req.body);
  const { rows } = await pool.query(
    `UPDATE movies SET title = $1, description = $2, genre = $3, duration_min = $4,
       release_year = $5, release_date = $6, age_rating = $7, poster_url = $8, backdrop_url = $9,
       trailer_url = $10, is_featured = $11, updated_at = now()
     WHERE id = $12 RETURNING *`,
    [movie.title, movie.description, movie.genre, movie.duration_min, movie.release_year, movie.release_date, movie.age_rating, movie.poster_url, movie.backdrop_url, movie.trailer_url, movie.is_featured, parseId(req.params.id, 'Movie ID')]
  );
  if (!rows[0]) throw httpError(404, 'Movie not found.');
  res.json(rows[0]);
}

export async function deleteMovie(req, res) {
  const { rows } = await pool.query(
    `DELETE FROM movies m WHERE m.id = $1
     AND NOT EXISTS (SELECT 1 FROM screenings s WHERE s.movie_id = m.id) RETURNING m.id`,
    [parseId(req.params.id, 'Movie ID')]
  );
  if (!rows[0]) {
    const { rowCount } = await pool.query('SELECT id FROM movies WHERE id = $1', [req.params.id]);
    if (!rowCount) throw httpError(404, 'Movie not found.');
    throw httpError(409, 'Movies with screening history cannot be deleted.');
  }
  res.status(204).end();
}

export async function listAuditoriums(req, res) {
  const { rows } = await pool.query(
    'SELECT id, name, seat_rows, seat_columns FROM auditoriums ORDER BY name'
  );
  res.json(rows);
}

async function validateScreening(input, screeningId, client) {
  input = input && typeof input === 'object' ? input : {};
  const movieId = Number(input.movie_id);
  const auditoriumId = Number(input.auditorium_id);
  const startsAt = new Date(input.starts_at);
  const basePrice = Number(input.base_price);
  if (!Number.isSafeInteger(movieId) || movieId < 1
    || !Number.isSafeInteger(auditoriumId) || auditoriumId < 1
    || !Number.isFinite(startsAt.getTime()) || startsAt <= new Date()
    || !Number.isFinite(basePrice) || basePrice <= 0 || basePrice > 10000) {
    throw httpError(400, 'Choose a movie, auditorium, future date and time, and positive ticket price.');
  }

  const helsinkiParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Helsinki',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(startsAt);
  const startHour = Number(helsinkiParts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const startMin = Number(helsinkiParts.find((p) => p.type === 'minute')?.value ?? 0);
  const startTotalMinutes = startHour * 60 + startMin;
  if (startTotalMinutes < 11 * 60 || startTotalMinutes > 22 * 60) {
    throw httpError(400, 'Screenings can only be scheduled between 11:00 AM and 10:00 PM.');
  }

  const { rows: movieRows } = await client.query('SELECT duration_min FROM movies WHERE id = $1', [movieId]);
  if (!movieRows[0]) throw httpError(400, 'Selected movie does not exist.');
  const { rows: auditoriumRows } = await client.query(
    'SELECT id FROM auditoriums WHERE id = $1 FOR UPDATE',
    [auditoriumId]
  );
  if (!auditoriumRows[0]) throw httpError(400, 'Selected auditorium does not exist.');

  const { rows: conflicts } = await client.query(
    `SELECT s.id FROM screenings s JOIN movies existing_movie ON existing_movie.id = s.movie_id
     WHERE s.auditorium_id = $1 AND s.status = 'scheduled' AND s.id IS DISTINCT FROM $3
       AND s.starts_at < $2::timestamptz + ($4 * interval '1 minute')
       AND s.starts_at + (existing_movie.duration_min * interval '1 minute') > $2::timestamptz
     LIMIT 1`,
    [auditoriumId, startsAt.toISOString(), screeningId || null, movieRows[0].duration_min]
  );
  if (conflicts[0]) throw httpError(409, 'This auditorium already has a screening at that time.');
  return { movieId, auditoriumId, startsAt, basePrice };
}

export async function listAdminScreenings(req, res) {
  const { rows } = await pool.query(
    `SELECT s.id, s.movie_id, s.auditorium_id, s.starts_at, s.base_price, s.status,
            m.title AS movie_title, a.name AS auditorium
     FROM screenings s JOIN movies m ON m.id = s.movie_id
     JOIN auditoriums a ON a.id = s.auditorium_id
     ORDER BY s.starts_at DESC LIMIT 200`
  );
  res.json(rows);
}

export async function createScreening(req, res) {
  const screening = await withTransaction(async (client) => {
    const values = await validateScreening(req.body, null, client);
    const { rows } = await client.query(
      `INSERT INTO screenings (movie_id, auditorium_id, starts_at, base_price)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [values.movieId, values.auditoriumId, values.startsAt.toISOString(), values.basePrice]
    );
    return rows[0];
  });
  res.status(201).json(screening);
}

export async function updateScreening(req, res) {
  const screeningId = parseId(req.params.id, 'Screening ID');
  const screening = await withTransaction(async (client) => {
    const { rows: existing } = await client.query(
      `SELECT id FROM screenings
       WHERE id = $1 AND status = 'scheduled' FOR UPDATE`,
      [screeningId]
    );
    if (!existing[0]) throw httpError(404, 'Scheduled screening not found.');

    const { rows: bookings } = await client.query(
      `SELECT id FROM bookings
       WHERE screening_id = $1 AND status = 'confirmed' LIMIT 1`,
      [screeningId]
    );
    if (bookings[0]) {
      throw httpError(409, 'Screenings with confirmed bookings cannot be edited.');
    }

    const values = await validateScreening(req.body, screeningId, client);
    const { rows } = await client.query(
      `UPDATE screenings SET movie_id = $1, auditorium_id = $2, starts_at = $3, base_price = $4
       WHERE id = $5 RETURNING *`,
      [values.movieId, values.auditoriumId, values.startsAt.toISOString(), values.basePrice, screeningId]
    );
    return rows[0];
  });
  res.json(screening);
}

export async function cancelScreening(req, res) {
  const { rows } = await pool.query(
    `UPDATE screenings SET status = 'cancelled'
     WHERE id = $1 AND status = 'scheduled' AND starts_at > now()
     AND NOT EXISTS (
       SELECT 1 FROM bookings b WHERE b.screening_id = screenings.id AND b.status = 'confirmed'
     ) RETURNING id`,
    [parseId(req.params.id, 'Screening ID')]
  );
  if (!rows[0]) throw httpError(409, 'Screening cannot be cancelled because it is unavailable or has confirmed bookings.');
  res.json({ message: 'Screening cancelled.' });
}

export async function listBookings(req, res) {
  const screeningId = req.query.screeningId
    ? parseId(req.query.screeningId, 'Screening ID')
    : null;
  const { rows } = await pool.query(
    `SELECT b.id, b.booking_ref, b.customer_name, b.customer_email, b.total_price,
            b.status, b.payment_status, b.refund_status, b.counter_paid_at,
            b.created_at, m.title AS movie_title, s.starts_at,
            COALESCE(array_agg(bs.seat_label ORDER BY bs.seat_label)
              FILTER (WHERE bs.seat_label IS NOT NULL), '{}') AS seats
     FROM bookings b JOIN screenings s ON s.id = b.screening_id
     JOIN movies m ON m.id = s.movie_id
     LEFT JOIN booking_seats bs ON bs.booking_id = b.id
     WHERE ($1::integer IS NULL OR b.screening_id = $1)
     GROUP BY b.id, m.title, s.starts_at ORDER BY b.created_at DESC LIMIT 500`,
    [screeningId]
  );
  res.json(rows);
}

export async function cancelBooking(req, res) {
<<<<<<< Updated upstream
  await ensureBookingSchema();
  const bookingId = parseId(req.params.id, 'Booking ID');
  const { rows: foundRows } = await pool.query(
    `SELECT b.id, b.booking_ref, b.total_price, b.status, b.payment_status,
            b.transaction_id, b.stripe_session_id, s.starts_at, s.status AS screening_status
     FROM bookings b
     JOIN screenings s ON s.id = b.screening_id
     WHERE b.id = $1`,
    [bookingId]
  );
  const target = foundRows[0];
  if (
    !target ||
    target.status !== 'confirmed' ||
    target.screening_status !== 'scheduled' ||
    new Date(target.starts_at).getTime() <= Date.now() + 2 * 3600_000
  ) {
    throw httpError(409, 'Booking is not eligible for cancellation. Cancellations close two hours before showtime.');
  }

  const { nextPaymentStatus } = await issueStripeRefundIfPaid(target);

  const { rows } = await pool.query(
    `UPDATE bookings b
     SET status = 'cancelled',
         payment_status = $2
=======
  const result = await cancelBookingLifecycle({
    bookingId: parseId(req.params.id, 'Booking ID')
  });
  res.status(result.statusCode).json(result);
}

export async function markCounterBookingPaid(req, res) {
  const { rows } = await pool.query(
    `UPDATE bookings b
     SET payment_status = 'paid_at_counter', counter_paid_at = now()
>>>>>>> Stashed changes
     FROM screenings s
     WHERE b.id = $1 AND s.id = b.screening_id
       AND b.status = 'confirmed' AND b.payment_status = 'PAY_AT_COUNTER'
       AND s.status = 'scheduled' AND s.starts_at > now() + interval '2 hours'
<<<<<<< Updated upstream
     RETURNING b.booking_ref, b.payment_status`,
    [bookingId, nextPaymentStatus]
  );
  if (!rows[0]) throw httpError(409, 'Booking is not eligible for cancellation. Cancellations close two hours before showtime.');
  const refundMsg =
    rows[0].payment_status === 'refunded'
      ? ` Stripe refund (€${Number(target.total_price).toFixed(2)}) issued.`
      : '';
  res.json({ message: `Booking ${rows[0].booking_ref} cancelled.${refundMsg}` });
=======
     RETURNING b.id, b.payment_status, b.counter_paid_at`,
    [parseId(req.params.id, 'Booking ID')]
  );
  if (!rows[0]) {
    throw httpError(409, 'This counter reservation cannot be marked paid; it may already be paid, cancelled, or past the payment deadline.');
  }
  res.json({ booking: rows[0], message: 'Counter payment recorded.' });
}

export async function markCounterRefundComplete(req, res) {
  const { rows } = await pool.query(
    `UPDATE bookings
     SET payment_status = 'refunded_at_counter', refund_status = 'refunded'
     WHERE id = $1 AND status = 'cancelled'
       AND payment_status = 'paid_at_counter' AND refund_status = 'manual_required'
     RETURNING id, payment_status, refund_status`,
    [parseId(req.params.id, 'Booking ID')]
  );
  if (!rows[0]) {
    throw httpError(409, 'This booking does not have a pending counter refund.');
  }
  res.json({ booking: rows[0], message: 'Counter refund marked as completed.' });
>>>>>>> Stashed changes
}

export async function listStaffAccounts(req, res) {
  const { rows } = await pool.query(
    'SELECT id, email, role, created_at FROM users ORDER BY created_at DESC'
  );
  res.json(rows);
}

export async function createStaffAccount(req, res) {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const role = body.role === 'admin' ? 'admin' : 'staff';

  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) {
    throw httpError(400, 'Enter a valid email address and a password of at least 12 characters.');
  }

  const passwordHash = await hashPassword(password);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, role)
     VALUES ($1, $2, $3)
     RETURNING id, email, role, created_at`,
    [email, passwordHash, role]
  );
  res.status(201).json(rows[0]);
}
