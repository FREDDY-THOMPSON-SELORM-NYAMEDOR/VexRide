const { test } = require('node:test');
const assert = require('node:assert/strict');
const { User } = require('../src/models');
const {
  buildUserMirrorPayload,
  createUserMirrorSyncWorker,
} = require('../src/services/userMirrorSync');

const syncConfig = {
  AB_USER_SYNC_URL: 'https://website.example/api/integrations/vexride/users',
  AB_USER_SYNC_SECRET: 'a'.repeat(32),
};

function createMemoryUser(overrides = {}) {
  return {
    id: 21,
    name: 'Rider Example',
    email: 'rider@example.com',
    phone: '+123456789',
    password_hash: 'must-not-be-sent',
    website_sync_status: 'pending',
    website_sync_attempts: 0,
    website_sync_next_attempt_at: new Date('2025-01-01T00:00:00.000Z'),
    website_sync_locked_until: null,
    ...overrides,
  };
}

test('profile payload contains no password material', () => {
  const payload = buildUserMirrorPayload(createMemoryUser());

  assert.deepEqual(payload, {
    vexRideUserId: '21',
    name: 'Rider Example',
    email: 'rider@example.com',
    phone: '+123456789',
  });
  assert.equal('password_hash' in payload, false);
});

test('website sync bookkeeping is not exposed in user JSON', () => {
  const user = User.build({
    id: 21,
    name: 'Rider Example',
    email: 'rider@example.com',
    website_sync_status: 'pending',
    website_sync_attempts: 1,
  });

  const json = user.toJSON();
  assert.equal('website_sync_status' in json, false);
  assert.equal('website_sync_attempts' in json, false);
});

test('worker marks a successfully mirrored signup complete', async () => {
  const user = createMemoryUser();
  let request;
  const worker = createUserMirrorSyncWorker({
    isDatabaseReady: () => false,
    memoryStore: () => ({ users: [user] }),
    env: syncConfig,
    now: () => new Date('2025-01-01T00:01:00.000Z'),
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200 };
    },
    logger: { warn() {}, error() {} },
  });

  await worker.processPending();

  assert.equal(user.website_sync_status, 'complete');
  assert.equal(user.website_sync_attempts, 1);
  assert.equal(request.url, syncConfig.AB_USER_SYNC_URL);
  assert.deepEqual(JSON.parse(request.options.body), {
    vexRideUserId: '21',
    name: 'Rider Example',
    email: 'rider@example.com',
    phone: '+123456789',
  });
});

test('worker schedules a retry after the website rejects a profile', async () => {
  const user = createMemoryUser();
  const timestamp = new Date('2025-01-01T00:01:00.000Z');
  const errors = [];
  const worker = createUserMirrorSyncWorker({
    isDatabaseReady: () => false,
    memoryStore: () => ({ users: [user] }),
    env: syncConfig,
    now: () => timestamp,
    fetchImpl: async () => ({ ok: false, status: 503 }),
    logger: { warn() {}, error: (message) => errors.push(message) },
  });

  await worker.processPending();

  assert.equal(user.website_sync_status, 'pending');
  assert.equal(user.website_sync_attempts, 1);
  assert.equal(user.website_sync_next_attempt_at.getTime(), timestamp.getTime() + 30000);
  assert.match(user.website_sync_last_error, /HTTP 503/);
  assert.equal(errors.length, 1);
});
