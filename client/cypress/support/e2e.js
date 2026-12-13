const now = Date.now();

export const e2eMovie = {
  id: 101,
  title: 'Cypress Test Movie',
  description: 'A deterministic movie used for browser end-to-end tests.',
  genre: 'Sci-Fi',
  duration_min: 120,
  release_year: 2026,
  age_rating: 'PG-13',
  poster_url: '',
  backdrop_url: '',
  trailer_url: '',
  is_featured: true,
  release_date: null
};

export const upcomingMovie = {
  id: 102,
  title: 'Cypress Coming Soon',
  description: 'An upcoming release used for browser end-to-end tests.',
  genre: 'Drama',
  duration_min: 110,
  release_year: 2027,
  age_rating: 'Not rated',
  poster_url: '',
  backdrop_url: '',
  trailer_url: '',
  is_featured: false,
  release_date: '2027-04-16'
};

export const screening = {
  id: 201,
  movie_id: e2eMovie.id,
  movie_title: e2eMovie.title,
  auditorium_id: 1,
  auditorium: 'FlimHall Oulu - Auditorium 1',
  starts_at: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
  base_price: 14,
  status: 'scheduled'
};

export function stubPublicCatalog() {
  cy.intercept('GET', '**/api/movies/featured', [e2eMovie]).as('featuredMovies');
  cy.intercept('GET', '**/api/movies/genres', [e2eMovie.genre, upcomingMovie.genre]).as('movieGenres');
  cy.intercept(
    { method: 'GET', pathname: '/api/movies' },
    [e2eMovie, upcomingMovie]
  ).as('movies');
  cy.intercept('GET', '**/api/movies/101', e2eMovie).as('movieDetails');
  cy.intercept('GET', '**/api/movies/101/screenings', [screening]).as('screenings');
  cy.intercept('GET', '**/api/screenings/201/seats', {
    screening: {
      id: screening.id,
      auditorium: screening.auditorium,
      starts_at: screening.starts_at,
      seat_rows: 10,
      seat_columns: 10
    },
    seats: Array.from({ length: 10 }, (_, rowIndex) =>
      Array.from({ length: 10 }, (_, columnIndex) => ({
        label: `${String.fromCharCode(65 + rowIndex)}${columnIndex + 1}`,
        available: columnIndex + 1 !== 1,
        isStaffOnly: rowIndex === 0 && columnIndex === 0
      }))
    ).flat()
  }).as('seatMap');
}

export function stubCustomerAuth() {
  cy.intercept('POST', '**/api/auth/customer', (req) => {
    const account = {
      id: 501,
      name: 'Cypress Customer',
      email: 'cypress@example.com',
      role: 'customer'
    };
    if (req.body.mode === 'signup') {
      req.reply({ statusCode: 201, body: { isNewAccount: true, account } });
    } else if (req.body.mode === 'signin'
      && req.body.email === account.email
      && req.body.password === 'test-password') {
      req.reply({
        statusCode: 200,
        body: { isNewAccount: false, token: 'cypress-customer-token', account }
      });
    } else {
      req.reply({
        statusCode: 401,
        body: { message: 'Email or password is incorrect.' }
      });
    }
  }).as('customerAuth');
}

export function stubCounterBooking() {
  cy.intercept('POST', '**/api/bookings', (req) => {
    req.reply({
      statusCode: 201,
      body: {
        booking: {
          id: 301,
          booking_ref: 'FH-CYPRESS123',
          customer_name: 'Cypress Customer',
          customer_email: 'cypress@example.com',
          screening_id: screening.id,
          total_price: 14,
          status: 'confirmed',
          payment_status: 'PAY_AT_COUNTER',
          movie_title: e2eMovie.title,
          starts_at: screening.starts_at,
          auditorium: screening.auditorium,
          seats: req.body.seats
        },
        emailStatus: 'sent',
        message: 'Booking confirmed. A confirmation email was sent.'
      }
    });
  }).as('counterBooking');
}
