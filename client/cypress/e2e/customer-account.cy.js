import { stubCustomerAuth } from '../support/e2e';

describe('Customer account', () => {
  beforeEach(() => {
    stubCustomerAuth();
  });

  it('registers or signs in a customer and persists the signed-in state', () => {
    cy.visit('/');
    cy.contains('button', 'Customer Account').click();

    cy.contains('label', 'Full name').find('input').clear().type('Cypress Customer');
    cy.contains('label', 'Email').find('input').clear().type('cypress@example.com');
    cy.contains('label', 'Password').find('input').clear().type('test-password');
    cy.contains('button', 'Sign in / Register').click();

    cy.wait('@customerAuth');
    cy.contains('Cypress Customer');
    cy.window().its('localStorage.flimhall-customer-token').should('eq', 'cypress-customer-token');
    cy.window().its('localStorage.flimhall-customer-account').should('include', 'Cypress Customer');
  });
});
