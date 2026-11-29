const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.AUTH_TOKEN_SECRET = 'test-secret-with-at-least-32-characters';
const { createAuthToken, authenticateToken } = require('../src/utils/authTokens');

function createResponse() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    }
  };
}

test('signed auth tokens identify their user to protected device routes', () => {
  const token = createAuthToken(42);
  const request = { get: () => `Bearer ${token}` };
  const response = createResponse();
  let continued = false;

  authenticateToken(request, response, () => { continued = true; });

  assert.equal(continued, true);
  assert.equal(request.authenticatedUserId, 42);
});

test('tampered auth tokens are rejected', () => {
  const token = createAuthToken(42);
  const request = { get: () => `Bearer ${token.slice(0, -1)}x` };
  const response = createResponse();

  authenticateToken(request, response, () => assert.fail('Invalid tokens must not continue'));

  assert.equal(response.statusCode, 401);
  assert.equal(response.payload.success, false);
});
