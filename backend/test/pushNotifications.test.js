const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { pushNotificationController } = require('../src/controllers/pushNotificationController');
const { setDbReady, setMemoryStore, getMemoryStore } = require('../src/utils/helpers');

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

beforeEach(() => {
  setDbReady(false);
  setMemoryStore({
    users: [{ id: 1 }, { id: 2 }],
    rideRequests: [],
    matches: [],
    chatMessages: [],
    payments: [],
    groups: [],
    groupMembers: [],
    connectionRequests: [],
    pushTokens: []
  });
});

test('push tokens can only be registered and removed by the authenticated owner', async () => {
  const body = { userId: 1, deviceId: 'device-1', token: 'token-1', platform: 'android' };
  const unauthorized = createResponse();
  await pushNotificationController.registerToken({
    body,
    authenticatedUserId: 2
  }, unauthorized);
  assert.equal(unauthorized.statusCode, 403);
  assert.deepEqual(getMemoryStore().pushTokens, []);

  const registered = createResponse();
  await pushNotificationController.registerToken({
    body,
    authenticatedUserId: 1
  }, registered);
  assert.equal(registered.payload.success, true);

  const updated = createResponse();
  await pushNotificationController.registerToken({
    body: { ...body, token: 'token-2' },
    authenticatedUserId: 1
  }, updated);
  assert.equal(updated.payload.success, true);
  assert.equal(getMemoryStore().pushTokens.length, 1);
  assert.equal(getMemoryStore().pushTokens[0].push_token, 'token-2');

  const forbiddenRemoval = createResponse();
  await pushNotificationController.removeToken({
    body: { userId: 1, deviceId: 'device-1' },
    authenticatedUserId: 2
  }, forbiddenRemoval);
  assert.equal(forbiddenRemoval.statusCode, 403);
  assert.equal(getMemoryStore().pushTokens.length, 1);

  const removed = createResponse();
  await pushNotificationController.removeToken({
    body: { userId: 1, deviceId: 'device-1' },
    authenticatedUserId: 1
  }, removed);
  assert.equal(removed.payload.success, true);
  assert.deepEqual(getMemoryStore().pushTokens, []);
});
