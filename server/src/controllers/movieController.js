import pool from '../db.js';
import { httpError, parseId } from '../utils/httpError.js';
import { expireUnpaidCounterReservations } from '../services/counterReservations.js';

let featuredColumnsEnsured = false;

async function ensureFeaturedMovieColumns() {
  if (featuredColumnsEnsured) return;
  try {
    await pool.query(`
      ALTER TABLE movies ADD COLUMN IF NOT EXISTS backdrop_url TEXT;
      ALTER TABLE movies ADD COLUMN IF NOT EXISTS trailer_url TEXT;
      ALTER TABLE movies ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;

      UPDATE movies
      SET is_featured = true,
          backdrop_url = poster_url,
          trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/d9MyW72ELq0')
      WHERE lower(title) = 'avatar: the way of water';

      UPDATE movies
      SET is_featured = true,
          backdrop_url = poster_url,
          trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/Way9Dexny3w')
      WHERE lower(title) = 'dune: part two';

      UPDATE movies
      SET is_featured = true,
          backdrop_url = poster_url,
          trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/zSWdZVtXT7E')
      WHERE lower(title) = 'interstellar';

      UPDATE movies
      SET is_featured = true,
          backdrop_url = poster_url,
          trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/YoHD9XEInc0')
      WHERE lower(title) = 'inception';

      UPDATE movies
      SET is_featured = true,
          backdrop_url = poster_url,
          trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/uYPbbksJxIg')
      WHERE lower(title) = 'oppenheimer';

      UPDATE movies
      SET is_featured = true,
          backdrop_url = poster_url,
          trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/gCcx85zbxz4')
      WHERE lower(title) = 'blade runner 2049';
    `);
    featuredColumnsEnsured = true;
  } catch {
    // Allow read-only or restricted environments to proceed
  }
}

export async function listFeaturedMovies(req, res) {
  await ensureFeaturedMovieColumns();
  const { rows } = await pool.query(
    `SELECT m.id, m.title, m.description, m.genre, m.duration_min, m.age_rating,
            m.release_year, m.poster_url, m.backdrop_url, m.trailer_url, m.is_featured,
            m.created_at
     FROM movies m
     WHERE m.title <> 'FlimHall Feature' AND m.is_featured = true
     ORDER BY CASE
       WHEN lower(m.title) = 'avatar: the way of water' THEN 1
       WHEN lower(m.title) = 'dune: part two' THEN 2
       WHEN lower(m.title) = 'interstellar' THEN 3
       WHEN lower(m.title) = 'inception' THEN 4
       WHEN lower(m.title) = 'oppenheimer' THEN 5
       WHEN lower(m.title) = 'blade runner 2049' THEN 6
       ELSE 7
     END, m.title
     LIMIT 6`
  );
  if (rows.length > 0) {
    return res.json(rows);
  }
  const { rows: fallbackRows } = await pool.query(
    `SELECT m.id, m.title, m.description, m.genre, m.duration_min, m.age_rating,
            m.release_year, m.poster_url, m.backdrop_url, m.trailer_url, m.is_featured,
            m.created_at
     FROM movies m
     WHERE m.title <> 'FlimHall Feature'
     ORDER BY m.id ASC
     LIMIT 6`
  );
  return res.json(fallbackRows);
}

export async function listMovies(req, res) {
  await ensureFeaturedMovieColumns();
  await pool.query(`
    DELETE FROM screenings WHERE movie_id IN (SELECT id FROM movies WHERE title = 'FlimHall Feature')
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.screening_id = screenings.id);
    DELETE FROM movies WHERE title = 'FlimHall Feature'
      AND NOT EXISTS (SELECT 1 FROM screenings s WHERE s.movie_id = movies.id);
  `).catch(() => {});
  const search = String(req.query.search || '').trim();
  const genre = String(req.query.genre || '').trim();
  if (search.length > 100 || genre.length > 80) {
    throw httpError(400, 'Search titles must be 100 characters or fewer and genres 80 characters or fewer.');
  }
  const { rows } = await pool.query(
    `SELECT m.id, m.title, m.description, m.genre, m.duration_min, m.age_rating,
           m.release_year, to_char(m.release_date, 'YYYY-MM-DD') AS release_date,
           COALESCE(m.release_date > CURRENT_DATE, false) AS is_coming_soon,
            m.poster_url, m.backdrop_url, m.trailer_url, m.is_featured, m.created_at,
            EXISTS (
              SELECT 1 FROM screenings s
              WHERE s.movie_id = m.id AND s.status = 'scheduled' AND s.starts_at > now()
            ) AS has_upcoming_screenings
     FROM movies m
     WHERE m.title <> 'FlimHall Feature'
       AND ($1 = '' OR m.title ILIKE '%' || $1 || '%')
       AND (
         $2 = ''
         OR lower(m.genre) = lower($2)
         OR lower($2) = ANY(SELECT trim(lower(part)) FROM unnest(string_to_array(m.genre, '/')) AS part)
       )
     ORDER BY m.title`,
    [search, genre]
  );
  res.json(rows);
}

export async function getMovie(req, res) {
  const { rows } = await pool.query(
    `SELECT id, title, description, genre, duration_min, age_rating, release_year,
            to_char(release_date, 'YYYY-MM-DD') AS release_date,
            poster_url, backdrop_url, trailer_url, is_featured, created_at, updated_at
     FROM movies WHERE id = $1`,
    [parseId(req.params.id, 'Movie ID')]
  );
  if (!rows[0]) throw httpError(404, 'Movie not found.');
  res.json(rows[0]);
}

export async function listGenres(req, res) {
  const { rows } = await pool.query(
    `SELECT DISTINCT genre
     FROM movies
     WHERE genre IS NOT NULL AND genre <> '' AND position('/' in genre) = 0
     ORDER BY genre`
  );
  res.json(rows.map((row) => row.genre));
}

const DEFAULT_RIO_SLOTS = [
  { name: 'Oulu — Auditorium 1 (100 seats)', rows: 10, cols: 10, time: '11:00' },
  { name: 'Oulu — Auditorium 2 (200 seats)', rows: 20, cols: 10, time: '15:30' },
  { name: 'Tampere — Auditorium 1 (100 seats)', rows: 10, cols: 10, time: '11:00' },
  { name: 'Tampere — Auditorium 2 (200 seats)', rows: 20, cols: 10, time: '15:30' }
];

async function queryUpcomingScreenings(movieId, date) {
  const { rows } = await pool.query(
    `SELECT s.id, s.starts_at, s.base_price, s.status, a.name AS auditorium,
            m.duration_min,
            s.starts_at + make_interval(mins => m.duration_min + 12) AS ends_at,
            GREATEST(
              0,
              a.seat_rows * a.seat_columns - 1 -
                (SELECT count(*) FROM booking_seats bs
                 JOIN bookings b ON b.id = bs.booking_id
                 WHERE bs.screening_id = s.id
                   AND b.status = 'confirmed'
                   AND s.starts_at + make_interval(mins => m.duration_min + 12) > now())
            ) AS available_seats
     FROM screenings s
     JOIN auditoriums a ON a.id = s.auditorium_id
     JOIN movies m ON m.id = s.movie_id
     WHERE s.movie_id = $1 AND s.status = 'scheduled' AND s.starts_at > now()
       AND ((s.starts_at AT TIME ZONE 'Europe/Helsinki')::time BETWEEN TIME '11:00' AND TIME '22:00')
       AND ($2 = '' OR s.starts_at::date = $2::date)
     ORDER BY s.starts_at, s.id`,
    [movieId, date]
  );
  return rows;
}

async function ensureUpcomingScreeningsForMovie(movieId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: movieRows } = await client.query(
      `SELECT id, COALESCE(release_date > CURRENT_DATE, false) AS is_coming_soon
       FROM movies
       WHERE id = $1
       FOR UPDATE`,
      [movieId]
    );
    if (!movieRows[0] || movieRows[0].is_coming_soon) {
      await client.query('COMMIT');
      return;
    }

    const { rows: countRows } = await client.query(
      `SELECT count(*)::int AS cnt
       FROM screenings s
       WHERE s.movie_id = $1
         AND s.status = 'scheduled'
         AND s.starts_at > now()
         AND ((s.starts_at AT TIME ZONE 'Europe/Helsinki')::time BETWEEN TIME '11:00' AND TIME '22:00')`,
      [movieId]
    );
    if (countRows[0]?.cnt > 0) {
      await client.query('COMMIT');
      return;
    }

    for (const slot of DEFAULT_RIO_SLOTS) {
      const { rows: audRows } = await client.query(
        `INSERT INTO auditoriums (name, seat_rows, seat_columns)
         VALUES ($1, $2, $3)
         ON CONFLICT (name) DO UPDATE SET
           seat_rows = auditoriums.seat_rows
         RETURNING id`,
        [slot.name, slot.rows, slot.cols]
      );
      const auditoriumId = audRows[0].id;

      await client.query(
        `INSERT INTO screenings (movie_id, auditorium_id, starts_at, base_price, status)
         VALUES (
           $1,
           $2,
           CASE
             WHEN (((now() AT TIME ZONE 'Europe/Helsinki')::date + $3::time) AT TIME ZONE 'Europe/Helsinki') > now() + interval '15 minutes'
             THEN (((now() AT TIME ZONE 'Europe/Helsinki')::date + $3::time) AT TIME ZONE 'Europe/Helsinki')
             ELSE ((((now() AT TIME ZONE 'Europe/Helsinki')::date + 1) + $3::time) AT TIME ZONE 'Europe/Helsinki')
           END,
           14.00,
           'scheduled'
         )`,
        [movieId, auditoriumId, slot.time]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(`Failed to auto-provision upcoming screenings for movie ${movieId}:`, err);
  } finally {
    client.release();
  }
}

export async function listScreenings(req, res) {
  await expireUnpaidCounterReservations();
  const movieId = parseId(req.params.id, 'Movie ID');
  const date = String(req.query.date || '');
  const parsedDate = date ? new Date(`${date}T00:00:00.000Z`) : null;
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date)) {
    throw httpError(400, 'Date must use YYYY-MM-DD format.');
  }

  let rows = await queryUpcomingScreenings(movieId, date);
  if (rows.length === 0 && !date) {
    await ensureUpcomingScreeningsForMovie(movieId);
    rows = await queryUpcomingScreenings(movieId, date);
  }
  res.json(rows);
}

export async function getSeats(req, res) {
  await expireUnpaidCounterReservations();
  const screeningId = parseId(req.params.id, 'Screening ID');
  const { rows } = await pool.query(
    `SELECT s.id, s.status, s.starts_at, s.base_price,
            m.duration_min,
            s.starts_at + make_interval(mins => m.duration_min + 12) AS ends_at,
            a.seat_rows, a.seat_columns, a.name AS auditorium
     FROM screenings s
     JOIN auditoriums a ON a.id = s.auditorium_id
     JOIN movies m ON m.id = s.movie_id
     WHERE s.id = $1`,
    [screeningId]
  );
  const screening = rows[0];
  if (!screening) throw httpError(404, 'Screening not found.');
  if (screening.status !== 'scheduled' || new Date(screening.starts_at) <= new Date()) {
    throw httpError(409, 'This screening is no longer available.');
  }

  // Only treat confirmed bookings for this specific active screening as reserved.
  // Once a screening ends (ends_at <= now()), its seats are released for future screenings/movies.
  const { rows: bookedRows } = await pool.query(
    `SELECT bs.seat_label FROM booking_seats bs
     JOIN bookings b ON b.id = bs.booking_id
     JOIN screenings s ON s.id = bs.screening_id
     JOIN movies m ON m.id = s.movie_id
     WHERE bs.screening_id = $1
       AND b.status = 'confirmed'
       AND s.starts_at + make_interval(mins => m.duration_min + 12) > now()`,
    [screeningId]
  );
  const booked = new Set(bookedRows.map((row) => row.seat_label));
  const seats = [];
  for (let row = 0; row < screening.seat_rows; row += 1) {
    for (let col = 1; col <= screening.seat_columns; col += 1) {
      const label = `${String.fromCharCode(65 + row)}${col}`;
      const isStaffOnly = label === 'A1';
      seats.push({
        label,
        available: !isStaffOnly && !booked.has(label),
        staffOnly: isStaffOnly
      });
    }
  }
  res.json({
    screening: {
      id: screening.id,
      starts_at: screening.starts_at,
      ends_at: screening.ends_at,
      duration_min: screening.duration_min,
      base_price: screening.base_price,
      auditorium: screening.auditorium
    },
    seats
  });
}
