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
    cy.contains('button', 'Find My Booking').click();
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

  it('shows the refund confirmation returned by the server', () => {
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
      payment_status: 'paid',
      refund_status: 'not_required'
    });
    cy.intercept('POST', '**/api/bookings/FH-CYPRESS123/cancel', {
      statusCode: 200,
      body: {
        message: 'Booking FH-CYPRESS123 cancelled and its Stripe refund was issued.',
        booking: {
          booking_ref: 'FH-CYPRESS123',
          status: 'cancelled',
          payment_status: 'refunded',
          refund_status: 'refunded'
        }
      }
    });

    cy.visit('/');
    cy.contains('button', 'Find My Booking').click();
    cy.contains('label', 'Booking reference').find('input').type('FH-CYPRESS123');
    cy.contains('label', 'Booking email').find('input').type('cypress@example.com');
    cy.contains('button', 'Retrieve booking').click();
    cy.contains('button', 'Cancel booking & release seats').click();

    cy.contains('.result-card', 'Payment: refunded · Refund: refunded');
    cy.contains('.result-card', 'Refund issued: €14.00');
    cy.contains('Booking FH-CYPRESS123 cancelled and its Stripe refund was issued.');
  });

  it('keeps a booking active while its refund is processing', () => {
    cy.intercept('POST', '**/api/bookings/FH-CYPRESS123/cancel', {
      statusCode: 202,
      body: {
        message: 'Your refund is processing. The booking will be cancelled and seats released when Stripe confirms it.',
        booking: {
          booking_ref: 'FH-CYPRESS123',
          status: 'confirmed',
          payment_status: 'paid',
          refund_status: 'pending'
        }
      }
    });

    cy.visit('/');
    cy.contains('button', 'Find My Booking').click();
    cy.contains('label', 'Booking reference').find('input').type('FH-CYPRESS123');
    cy.contains('label', 'Booking email').find('input').type('cypress@example.com');
    cy.contains('button', 'Retrieve booking').click();
    cy.contains('button', 'Cancel booking & release seats').click();

    cy.contains('.result-card', 'BOOKING CONFIRMED');
    cy.contains('.result-card', 'Payment: paid · Refund: pending');
    cy.contains('Your refund is processing.');
    cy.contains('button', 'Cancel booking & release seats');
  });
});
