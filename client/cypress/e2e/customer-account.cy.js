import { stubCustomerAuth } from '../support/e2e';

describe('Customer account', () => {
  beforeEach(() => {
    stubCustomerAuth();
  });

  it('shows separate sign-in and sign-up forms and persists the signed-in state', () => {
    cy.visit('/');
    cy.contains('h1', 'Better movie nights start here.');
    cy.contains('h2', 'Find your next film.');
    cy.contains('button', 'Coming Soon');
    cy.contains('button', 'Sign in / Sign up').click();
    cy.contains('h1', 'Welcome back');
    cy.contains('label', 'Full name').should('not.exist');
    cy.contains('form button', 'Sign up').click();

    cy.contains('label', 'Full name (optional)').find('input').type('Cypress Customer');
    cy.contains('label', 'Email').find('input').type('cypress@example.com');
    cy.contains('label', 'Password').find('input').type('test-password');
    cy.contains('button', 'Create account').click();

    cy.wait('@customerAuth').its('request.body.mode').should('eq', 'signup');
    cy.contains('h1', 'Welcome back');
    cy.contains('label', 'Email').find('input').should('have.value', 'cypress@example.com');
    cy.window().then((win) => {
      expect(win.localStorage.getItem('flimhall-customer-token')).to.be.null;
    });
    cy.contains('label', 'Password').find('input').type('test-password');
    cy.contains('form button', 'Sign in').click();

    cy.wait('@customerAuth').its('request.body.mode').should('eq', 'signin');
    cy.contains('Cypress Customer');
    cy.contains('button', 'Movies');
    cy.contains('button', 'Account (Cypress Customer)');
    cy.contains('button', 'Staff');
    cy.get('select[aria-label="Language"]').should('not.exist');
    cy.window().its('localStorage.flimhall-customer-token').should('eq', 'cypress-customer-token');
    cy.window().its('localStorage.flimhall-customer-account').should('include', 'Cypress Customer');
  });

  it('lets an existing customer sign in with only email and password', () => {
    cy.visit('/');
    cy.contains('button', 'Sign in / Sign up').click();
    cy.contains('label', 'Email').find('input').type('cypress@example.com');
    cy.contains('label', 'Password').find('input').type('test-password');
    cy.contains('form button', 'Sign in').click();

    cy.wait('@customerAuth').its('request.body').should((body) => {
      expect(body.mode).to.eq('signin');
      expect(body).not.to.have.property('name');
    });
    cy.contains('Cypress Customer');
  });

  it('rejects invalid sign-in credentials without creating a session', () => {
    cy.visit('/');
    cy.contains('button', 'Sign in / Sign up').click();
    cy.contains('label', 'Email').find('input').type('unknown@example.com');
    cy.contains('label', 'Password').find('input').type('wrong-password');
    cy.contains('form button', 'Sign in').click();

    cy.wait('@customerAuth').its('response.statusCode').should('eq', 401);
    cy.contains('Email or password is incorrect.');
    cy.contains('h1', 'Welcome back');
    cy.window().then((win) => {
      expect(win.localStorage.getItem('flimhall-customer-token')).to.be.null;
    });
  });

  it('switches the guest interface language and remembers the selection', () => {
    cy.visit('/');
    cy.get('select[aria-label="Language"]').select('fi');
    cy.get('input[type="search"]');
    cy.reload();
    cy.get('select[aria-label="Kieli"]').should('have.value', 'fi');
    cy.contains('h2', 'Löydä seuraava elokuvasi.');
  });

  it('prefills registration from the guest landing email form', () => {
    cy.visit('/');
    cy.get('#membership-email').type('member@example.com');
    cy.contains('button', 'Get started').click();

    cy.contains('h1', 'Create your account');
    cy.contains('label', 'Email').find('input').should('have.value', 'member@example.com');
  });

  it('returns to the guest landing page from the account screen', () => {
    cy.visit('/');
    cy.contains('button', 'Sign in / Sign up').click();
    cy.contains('h1', 'Welcome back');
    cy.contains('button', 'Back to movies').click();
    cy.contains('h1', 'Better movie nights start here.');
  });
});
