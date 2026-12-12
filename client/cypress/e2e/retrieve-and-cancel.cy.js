import { screening } from '../support/e2e';

describe('Booking retrieval and cancellation', () => {
  beforeEach(() => {
    cy.intercept('GET', '**/api/bookings/FH-CYPRESS123*', {
      booking_ref: 'FH-CYPRESS123',
      customer_name: 'Cypress Customer',
      customer_email: 'cypress@example.com',
      movie_title: 'Cypress Test Movie',
      auditorium: 'FlimHall Oulu - Auditorium 1',
      starts_at: screening.starts_at,
      seats: ['B2'],
      total_price: 14,
      status: 'confirmed',
      payment_status: 'PAY_AT_COUNTER',
      refund_status: 'not_required'
    }).as('retrieveBooking');

    cy.intercept('POST', '**/api/bookings/FH-CYPRESS123/cancel', {
      statusCode: 200,
      body: {
        message: 'Booking FH-CYPRESS123 cancelled and seats released.',
        booking: {
          booking_ref: 'FH-CYPRESS123',
          status: 'cancelled',
          payment_status: 'cancelled'
        }
      }
    }).as('cancelBooking');
  });

  it('retrieves a booking and cancels the whole reservation', () => {
    cy.visit('/');
    cy.contains('button', 'Find booking').click();
    cy.contains('label', 'Booking reference').find('input').type('FH-CYPRESS123');
    cy.contains('label', 'Booking email').find('input').type('cypress@example.com');
    cy.contains('button', 'Retrieve booking').click();
    cy.wait('@retrieveBooking');

    cy.contains('BOOKING CONFIRMED');
    cy.contains('FH-CYPRESS123');
    cy.contains('button', 'Cancel booking & release seats').click();
    cy.wait('@cancelBooking');
    cy.contains('Booking FH-CYPRESS123 cancelled');
  });
});
