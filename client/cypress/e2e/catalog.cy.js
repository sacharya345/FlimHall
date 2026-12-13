import { stubPublicCatalog } from '../support/e2e';

describe('Public movie catalogue', () => {
  beforeEach(() => {
    stubPublicCatalog();
  });

  it('loads the app and switches between Now Playing and Coming Soon', () => {
    cy.visit('/');
    cy.contains('Find your next film.');
    cy.contains('Cypress Test Movie');

    cy.contains('button', 'Coming Soon').click();
    cy.contains('h2', 'Find your next film.');
    cy.contains('button[aria-pressed="true"]', 'Coming Soon');
    cy.contains('Cypress Coming Soon');
  });

  it('filters movies by title', () => {
    cy.visit('/');
    cy.get('input[type="search"]').type('Cypress Test');
    cy.contains('Cypress Test Movie');
    cy.get('.guest-film-row').should('contain', 'Cypress Test Movie');
  });

  it('shows only guest account entry in the header and keeps staff access in the footer', () => {
    cy.visit('/');
    cy.get('.nav').should('not.exist');
    cy.contains('button', 'Sign in / Sign up').click();
    cy.contains('h1', 'Welcome back');

    cy.contains('button', 'Staff Portal').click();
    cy.contains('Welcome back.');
  });
});
