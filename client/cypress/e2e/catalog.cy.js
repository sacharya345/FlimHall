import { stubPublicCatalog } from '../support/e2e';

describe('Public movie catalogue', () => {
  beforeEach(() => {
    stubPublicCatalog();
  });

  it('loads the app and switches between Now Playing and Coming Soon', () => {
    cy.visit('/');
    cy.contains('Find your film.');
    cy.contains('Cypress Test Movie');

    cy.contains('button', 'Coming Soon').click();
    cy.contains('On the horizon.');
    cy.contains('Cypress Coming Soon');
  });

  it('filters movies by title', () => {
    cy.visit('/');
    cy.get('input[aria-label="Search movies by title"]').type('Cypress Test');
    cy.contains('Cypress Test Movie');
    cy.get('.movie-grid').should('contain', 'Cypress Test Movie');
  });

  it('opens the customer account and staff navigation views', () => {
    cy.visit('/');
    cy.contains('button', 'Customer Account').click();
    cy.contains('Member access.');

    cy.contains('button', 'Staff').click();
    cy.contains('Welcome back.');
  });
});
