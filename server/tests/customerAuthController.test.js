import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pool from '../src/db.js';
import { customerAuth } from '../src/controllers/authController.js';

const originalQuery = pool.query;
const originalSecret = process.env.JWT_SECRET;
let storedCustomer = null;

function createResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

before(() => {
  process.env.JWT_SECRET = 'test-secret-for-customer-auth-unit-tests';
  pool.query = async (query, params = []) => {
    if (query.includes('ALTER TABLE users')) return { rows: [] };
    if (query.includes('SELECT id, email, name, password_hash, role, created_at FROM users')) {
      return {
        rows: storedCustomer?.email === params[0] ? [storedCustomer] : []
      };
    }
    if (query.includes('INSERT INTO users')) {
      storedCustomer = {
        id: 501,
        email: params[0],
        password_hash: params[1],
        role: 'customer',
        name: params[2],
        created_at: '2026-12-13T00:00:00.000Z'
      };
      const { password_hash: _passwordHash, ...account } = storedCustomer;
      return { rows: [account] };
    }
    throw new Error(`Unexpected customer auth query: ${query}`);
  };
});

after(() => {
  pool.query = originalQuery;
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});

test('customer sign-in requires a prior signup and validates the registered password', async () => {
  const credentials = {
    mode: 'signin',
    email: 'new-customer@example.com',
    password: 'correct-password'
  };

  await assert.rejects(
    customerAuth({ body: credentials }, createResponse()),
    (error) => error.status === 401
  );

  const signupResponse = createResponse();
  await customerAuth({ body: { ...credentials, mode: 'signup', name: 'New Customer' } }, signupResponse);
  assert.equal(signupResponse.statusCode, 201);
  assert.equal(signupResponse.body.isNewAccount, true);
  assert.equal(signupResponse.body.token, undefined);

  await assert.rejects(
    customerAuth({ body: { ...credentials, password: 'incorrect-password' } }, createResponse()),
    (error) => error.status === 401
  );

  const signinResponse = createResponse();
  await customerAuth({ body: credentials }, signinResponse);
  assert.equal(signinResponse.statusCode, 200);
  assert.equal(signinResponse.body.account.email, credentials.email);
  assert.equal(typeof signinResponse.body.token, 'string');

  await assert.rejects(
    customerAuth({ body: { ...credentials, mode: 'signup' } }, createResponse()),
    (error) => error.status === 409
  );
});
