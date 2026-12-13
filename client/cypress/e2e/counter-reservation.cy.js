import {
  screening,
  stubCounterBooking,
  stubCustomerAuth,
  stubPublicCatalog
} from '../support/e2e';

describe('Counter reservation flow', () => {
  beforeEach(() => {
    stubPublicCatalog();
    stubCustomerAuth();
    stubCounterBooking();
  });

  it('signs in, chooses a screening and seat, and reserves for counter payment', () => {
    cy.visit('/');
    cy.wait('@movies');
    cy.wait('@movieGenres');
    cy.contains('button', 'Sign in / Sign up').click();
    cy.contains('form button', 'Sign up').click();
    cy.contains('label', 'Full name (optional)').find('input').type('Cypress Customer');
    cy.contains('label', 'Email').find('input').type('cypress@example.com');
    cy.contains('label', 'Password').find('input').type('test-password');
    cy.contains('button', 'Create account').click();
    cy.wait('@customerAuth').its('request.body.mode').should('eq', 'signup');

    cy.contains('label', 'Password').find('input').type('test-password');
    cy.contains('form button', 'Sign in').click();
    cy.wait('@customerAuth').its('request.body.mode').should('eq', 'signin');

    cy.contains('button', 'Browse movies').click();
    cy.contains('.movie-card', 'Cypress Test Movie').within(() => {
      cy.contains('button', 'Movie details & showtimes').click();
    });
    cy.contains('button', 'View showtimes').click();

    cy.wait('@screenings')
      .its('response.body')
      .should('deep.equal', [screening]);
    cy.get('.screening-option').should('have.length', 1);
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
