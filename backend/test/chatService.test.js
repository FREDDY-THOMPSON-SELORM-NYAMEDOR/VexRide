const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveChatRoomContext,
  persistAndBroadcastChatMessage,
  markChatMessageSeen,
  getMatchChatHistory,
  getUnreadMessagesForUser
} = require('../src/services/chatService');
const { setDbReady, setMemoryStore, getMemoryStore } = require('../src/utils/helpers');

function createStore() {
  return {
    users: [
      { id: 1, name: 'Ama', email: 'ama@example.com' },
      { id: 2, name: 'Kojo', email: 'kojo@example.com' },
      { id: 3, name: 'Esi', email: 'esi@example.com' }
    ],
    rideRequests: [
      {
        id: 10,
        user_id: 1,
        user_name: 'Ama',
        origin: 'Madina',
        destination: 'University of Ghana',
        status: 'grouped',
        match_id: 20
      }
    ],
    matches: [
      {
        id: 20,
        ride1_id: 10,
        ride2_id: 10,
        match_type: 'group',
        group_request_id: 10,
        status: 'pending',
        user1_id: 1,
        user1_name: 'Ama'
      },
      {
        id: 21,
        ride1_id: 11,
        ride2_id: 12,
        match_type: 'pair',
        status: 'confirmed',
        user1_id: 1,
        user1_name: 'Ama',
        user2_id: 2,
        user2_name: 'Kojo'
      }
    ],
    connectionRequests: [
      { id: 1, ride_request_id: 10, requester_id: 2, recipient_id: 1, status: 'accepted', match_id: 20 },
      { id: 2, ride_request_id: 10, requester_id: 3, recipient_id: 1, status: 'accepted', match_id: 20 }
    ],
    chatMessages: [],
    pushTokens: []
  };
}

beforeEach(() => {
  setDbReady(false);
  setMemoryStore(createStore());
});

test('group matchId resolves to group chat room and authorizes accepted riders', async () => {
  const ctx = await resolveChatRoomContext({ matchId: 20, userId: 2 });
  assert.ok(ctx);
  assert.equal(ctx.isGroup, true);
  assert.equal(ctx.rideRequestId, 10);
  assert.deepEqual(ctx.participantIds.sort(), [1, 2, 3]);

  const history = await getMatchChatHistory(20, 2);
  assert.equal(history.isGroup, true);
  assert.equal(history.rideRequestId, 10);
  assert.equal(history.participants.length, 3);
});

test('group chat unread counts track per-rider seen status independently', async () => {
  const emitted = [];
  const io = {
    to(room) {
      return { emit: (event, payload) => emitted.push({ room, event, payload }) };
    }
  };

  const sent = await persistAndBroadcastChatMessage({
    io,
    rideRequestId: 10,
    senderId: 1,
    message: 'Meet at Zongo Junction',
    clientTempId: 'tmp-1'
  });
  assert.equal(sent.success, true);
  assert.equal(sent.message.clientTempId, 'tmp-1');
  assert.equal(emitted.filter((e) => e.event === 'chatMessage').length, 3);

  assert.equal((await getUnreadMessagesForUser(1)).unreadCount, 0);
  assert.equal((await getUnreadMessagesForUser(2)).unreadCount, 1);
  assert.equal((await getUnreadMessagesForUser(3)).unreadCount, 1);

  await markChatMessageSeen({ io, messageId: sent.message.id, userId: 2 });

  assert.equal((await getUnreadMessagesForUser(2)).unreadCount, 0);
  assert.equal((await getUnreadMessagesForUser(3)).unreadCount, 1);

  await markChatMessageSeen({ io, messageId: sent.message.id, userId: 3 });
  assert.equal((await getUnreadMessagesForUser(3)).unreadCount, 0);
  assert.equal(getMemoryStore().chatMessages[0].seen, true);
});

test('direct match chat includes senderName and participants and marks seen properly', async () => {
  const emitted = [];
  const io = {
    to(room) {
      return { emit: (event, payload) => emitted.push({ room, event, payload }) };
    }
  };

  const sent = await persistAndBroadcastChatMessage({
    io,
    matchId: 21,
    senderId: 2,
    message: 'On my way'
  });
  assert.equal(sent.success, true);
  assert.equal(sent.message.senderName, 'Kojo');
  assert.equal(sent.message.receiverId, 1);

  const history = await getMatchChatHistory(21, 1);
  assert.equal(history.isGroup, false);
  assert.equal(history.messages[0].senderName, 'Kojo');
  assert.equal(history.participants.length, 2);

  assert.equal((await getUnreadMessagesForUser(1)).unreadCount, 1);
  await markChatMessageSeen({ io, messageId: sent.message.id, matchId: 21, userId: 1 });
  assert.equal((await getUnreadMessagesForUser(1)).unreadCount, 0);
  assert.ok(emitted.some((e) => e.event === 'onMessageSeen' && e.room === 'user:2'));
});
