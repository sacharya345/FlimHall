import { stubCounterBooking, stubCustomerAuth, stubPublicCatalog } from '../support/e2e';

describe('Counter reservation flow', () => {
  beforeEach(() => {
    stubPublicCatalog();
    stubCustomerAuth();
    stubCounterBooking();
  });

  it('signs in, chooses a screening and seat, and reserves for counter payment', () => {
    cy.visit('/');
    cy.contains('button', 'Customer Account').click();
    cy.contains('label', 'Full name').find('input').type('Cypress Customer');
    cy.contains('label', 'Email').find('input').type('cypress@example.com');
    cy.contains('label', 'Password').find('input').type('test-password');
    cy.contains('button', 'Sign in / Register').click();
    cy.wait('@customerAuth');

    cy.contains('button', 'Browse movies').click();
    cy.contains('.movie-card', 'Cypress Test Movie').within(() => {
      cy.contains('button', 'Movie details & showtimes').click();
    });
    cy.contains('button', 'View showtimes').click();

    cy.wait('@screenings');
    cy.get('.screening-option').first().click();
    cy.wait('@seatMap');

    cy.get('button[aria-label*="(B2), available"]').click();
    cy.get('input[name="paymentMode"][value="counter"]').check();
    cy.contains('button', 'Reserve seats (Pay at counter)').click();
    cy.wait('@counterBooking');
    cy.contains('Your seats are reserved.');
    cy.contains('FH-CYPRESS123');
    cy.contains('Unpaid — Pay at Counter');
  });
});
