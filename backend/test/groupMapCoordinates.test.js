const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { groupController, setIO } = require('../src/controllers/groupController');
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
  setMemoryStore({ users: [], groups: [], groupMembers: [] });
  setIO(null);
});

test('group creation stores valid origin and destination coordinates', async () => {
  const response = createResponse();
  await groupController.createGroup({
    body: {
      location: 'University of Ghana',
      origin: 'Madina',
      originLatitude: 5.67,
      originLongitude: -0.17,
      destinationLatitude: 5.65,
      destinationLongitude: -0.19,
      budget: 120,
      maxMembers: 4,
      scheduleDate: '2027-07-20',
      time: '7:00 PM',
      joinDeadline: '2027-07-19T18:00',
      userId: 7
    }
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.payload.group.origin_latitude, 5.67);
  assert.equal(response.payload.group.origin_longitude, -0.17);
  assert.equal(response.payload.group.destination_latitude, 5.65);
  assert.equal(response.payload.group.destination_longitude, -0.19);
});

test('group creation rejects out-of-range or incomplete coordinate pairs', async () => {
  const response = createResponse();
  await groupController.createGroup({
    body: {
      location: 'University of Ghana',
      origin: 'Madina',
      originLatitude: 95,
      originLongitude: -181,
      destinationLatitude: 5.65,
      destinationLongitude: undefined,
      budget: 120,
      maxMembers: 4,
      scheduleDate: '2027-07-20',
      time: '7:00 PM',
      joinDeadline: '2027-07-19T18:00',
      userId: 7
    }
  }, response);

  assert.equal(response.statusCode, 400);
  assert.equal(response.payload.success, false);
  assert.equal(getMemoryStore().groups.length, 0);
});
