const { Op } = require('sequelize');
const { User, RideRequest, Match, ChatMessage, ConnectionRequest } = require('../models');
const { getDbReady, getMemoryStore } = require('../utils/helpers');
const { dispatchPush } = require('../services/pushNotifications');

async function canAccessGroupChat(rideRequestId, userId) {
  const numericRequestId = Number(rideRequestId);
  const numericUserId = Number(userId);
  if (!numericRequestId || !numericUserId) return false;
  if (getDbReady()) {
    const rideRequest = await RideRequest.findByPk(numericRequestId);
    if (!rideRequest) return false;
    if (Number(rideRequest.user_id) === numericUserId) return true;
    return Boolean(await ConnectionRequest.findOne({
      where: { ride_request_id: numericRequestId, requester_id: numericUserId, status: 'accepted' }
    }));
  }
  const store = getMemoryStore();
  const rideRequest = store.rideRequests.find((entry) => Number(entry.id) === numericRequestId);
  return Boolean(rideRequest && (
    Number(rideRequest.user_id) === numericUserId ||
    store.connectionRequests.some((entry) => Number(entry.ride_request_id) === numericRequestId && Number(entry.requester_id) === numericUserId && entry.status === 'accepted')
  ));
}

async function getGroupChatParticipants(rideRequestId) {
  const numericRequestId = Number(rideRequestId);
  if (getDbReady()) {
    const rideRequest = await RideRequest.findByPk(numericRequestId);
    const connections = await ConnectionRequest.findAll({ where: { ride_request_id: numericRequestId, status: 'accepted' } });
    const participants = [
      { id: rideRequest?.user_id, confirmed: Boolean(rideRequest?.group_owner_confirmed) },
      ...connections.map((entry) => ({ id: entry.requester_id, confirmed: Boolean(entry.requester_confirmed) }))
    ].filter((entry) => entry.id);
    const users = await User.findAll({ where: { id: participants.map((entry) => entry.id) } });
    return participants.map((participant) => ({
      ...participant,
      name: users.find((user) => Number(user.id) === Number(participant.id))?.name || 'Rider'
    }));
  }
  const store = getMemoryStore();
  const rideRequest = store.rideRequests.find((entry) => Number(entry.id) === numericRequestId);
  const participants = [
    { id: rideRequest?.user_id, confirmed: Boolean(rideRequest?.group_owner_confirmed) },
    ...store.connectionRequests
      .filter((entry) => Number(entry.ride_request_id) === numericRequestId && entry.status === 'accepted')
      .map((entry) => ({ id: entry.requester_id, confirmed: Boolean(entry.requester_confirmed) }))
  ].filter((entry) => entry.id);
  return participants.map((participant) => ({
    ...participant,
    name: store.users.find((user) => Number(user.id) === Number(participant.id))?.name || 'Rider'
  }));
}

async function getMatchRecord(matchId) {
  const numericMatchId = Number(matchId);
  if (!numericMatchId) return null;
  if (getDbReady()) return Match.findByPk(numericMatchId);
  return getMemoryStore().matches.find((entry) => Number(entry.id) === numericMatchId) || null;
}

async function getUserMap(userIds) {
  const uniqueIds = [...new Set(userIds.map(Number).filter((id) => Number.isFinite(id) && id > 0))];
  if (!uniqueIds.length) return new Map();
  const users = getDbReady()
    ? await User.findAll({ where: { id: uniqueIds } })
    : getMemoryStore().users.filter((entry) => uniqueIds.includes(Number(entry.id)));
  const map = new Map();
  users.forEach((user) => map.set(Number(user.id), user));
  return map;
}

async function resolveChatRoomContext({ matchId, rideRequestId, userId }) {
  const numericUserId = Number(userId);
  const numericRequestId = rideRequestId ? Number(rideRequestId) : null;
  const numericMatchId = matchId ? Number(matchId) : null;

  if (!numericUserId) return null;

  if (numericRequestId) {
    if (!await canAccessGroupChat(numericRequestId, numericUserId)) return null;
    const participants = await getGroupChatParticipants(numericRequestId);
    const rideRequest = getDbReady()
      ? await RideRequest.findByPk(numericRequestId)
      : getMemoryStore().rideRequests.find((entry) => Number(entry.id) === numericRequestId);
    const resolvedMatchId = numericMatchId || (rideRequest?.match_id ? Number(rideRequest.match_id) : null);
    return {
      isGroup: true,
      matchId: resolvedMatchId,
      rideRequestId: numericRequestId,
      roomName: `chat:request:${numericRequestId}`,
      roomId: `request:${numericRequestId}`,
      participantIds: participants.map((participant) => Number(participant.id)).filter(Boolean),
      participants,
      receiverId: null,
      rideRequest
    };
  }

  if (numericMatchId) {
    const match = await getMatchRecord(numericMatchId);
    if (!match) return null;
    if (match.match_type === 'group' && match.group_request_id) {
      return resolveChatRoomContext({
        matchId: numericMatchId,
        rideRequestId: match.group_request_id,
        userId: numericUserId
      });
    }
    const isUser1 = Number(match.user1_id) === numericUserId;
    const isUser2 = Number(match.user2_id) === numericUserId;
    if (!isUser1 && !isUser2) return null;
    const participantIds = [Number(match.user1_id), Number(match.user2_id)].filter(Boolean);
    const users = await getUserMap(participantIds);
    const participants = participantIds.map((id) => ({
      id,
      name: users.get(id)?.name || (id === Number(match.user1_id) ? match.user1_name : match.user2_name) || 'Rider'
    }));
    const receiverId = isUser1 ? Number(match.user2_id) : Number(match.user1_id);
    return {
      isGroup: false,
      matchId: numericMatchId,
      rideRequestId: null,
      roomName: `chat:${numericMatchId}`,
      roomId: `match:${numericMatchId}`,
      participantIds,
      participants,
      receiverId,
      match
    };
  }

  return null;
}

function normalizeSeenBy(entry) {
  return Array.isArray(entry?.seen_by) ? entry.seen_by.map(Number).filter(Boolean) : [];
}

function isMessageUnreadForUser(message, userId) {
  const numericUserId = Number(userId);
  if (!numericUserId) return false;
  if (message.ride_request_id) {
    if (Number(message.user_id) === numericUserId) return false;
    const seenBy = normalizeSeenBy(message);
    if (seenBy.length > 0) return !seenBy.includes(numericUserId);
    return !message.seen;
  }
  return Number(message.receiver_id) === numericUserId && !message.seen;
}

async function persistAndBroadcastChatMessage({ io, matchId, rideRequestId, senderId, message, clientTempId }) {
  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  const numericSenderId = Number(senderId);
  if ((!matchId && !rideRequestId) || !trimmedMessage || !numericSenderId) {
    return { success: false, status: 400, message: 'A valid chat room, sender, and message are required' };
  }

  const context = await resolveChatRoomContext({ matchId, rideRequestId, userId: numericSenderId });
  if (!context) {
    return { success: false, status: 403, message: 'You are not an active rider in this chat' };
  }

  const dbReady = getDbReady();
  const memoryStore = getMemoryStore();
  const sender = dbReady
    ? await User.findByPk(numericSenderId)
    : memoryStore.users.find((entry) => Number(entry.id) === numericSenderId);
  const timestamp = new Date().toISOString();
  const seenBy = [numericSenderId];

  const payload = {
    matchId: context.matchId,
    rideRequestId: context.rideRequestId,
    roomId: context.roomId,
    userId: numericSenderId,
    senderName: sender?.name || 'Rider',
    receiverId: context.receiverId,
    message: trimmedMessage,
    seen: false,
    seenBy,
    timestamp,
    ...(clientTempId ? { clientTempId } : {})
  };

  if (dbReady) {
    try {
      const savedMessage = await ChatMessage.create({
        match_id: context.matchId,
        ride_request_id: context.rideRequestId,
        user_id: payload.userId,
        sender_name: payload.senderName,
        receiver_id: payload.receiverId,
        message: trimmedMessage,
        seen: false,
        seen_by: seenBy
      });
      payload.id = savedMessage.id;
      payload.timestamp = savedMessage.createdAt ? new Date(savedMessage.createdAt).toISOString() : timestamp;
    } catch (error) {
      console.warn('Failed to persist chat message:', error.message);
      return { success: false, status: 500, message: 'Could not save your message. Please try again.' };
    }
  } else {
    payload.id = memoryStore.chatMessages.length + 1;
    memoryStore.chatMessages.push({
      id: payload.id,
      match_id: context.matchId,
      ride_request_id: context.rideRequestId,
      user_id: payload.userId,
      sender_name: payload.senderName,
      receiver_id: payload.receiverId,
      message: trimmedMessage,
      seen: false,
      seen_by: seenBy,
      createdAt: timestamp,
      updatedAt: timestamp
    });
  }

  if (io) {
    context.participantIds.forEach((participantId) => io.to(`user:${participantId}`).emit('chatMessage', payload));
  }

  dispatchPush(context.participantIds.filter((participantId) => participantId !== numericSenderId), {
    type: 'newMessage',
    title: context.rideRequestId ? 'New group chat message' : 'New ride message',
    body: `${payload.senderName} sent a message in your ride chat.`,
    url: context.rideRequestId
      ? `/chat/${encodeURIComponent(context.rideRequestId)}?type=group`
      : `/chat/${encodeURIComponent(context.matchId)}`,
    data: {
      chatId: context.rideRequestId || context.matchId,
      ...(context.rideRequestId ? { rideRequestId: context.rideRequestId } : { matchId: context.matchId })
    }
  });

  return { success: true, message: payload };
}

async function markChatMessageSeen({ io, messageId, matchId, userId }) {
  const numericMessageId = Number(messageId);
  const numericUserId = Number(userId);
  if (!numericMessageId || !numericUserId) return { found: false };

  const dbReady = getDbReady();
  const memoryStore = getMemoryStore();

  const message = dbReady
    ? await ChatMessage.findByPk(numericMessageId)
    : memoryStore.chatMessages.find((entry) => Number(entry.id) === numericMessageId);
  if (!message) return { found: false };

  if (message.ride_request_id) {
    if (!await canAccessGroupChat(message.ride_request_id, numericUserId)) {
      return { found: false, forbidden: true };
    }
    const seenBy = normalizeSeenBy(message);
    if (!seenBy.includes(numericUserId)) seenBy.push(numericUserId);
    const hasRecipientRead = seenBy.some((id) => Number(id) !== Number(message.user_id));

    if (dbReady) {
      await message.update({ seen: Boolean(message.seen || hasRecipientRead), seen_by: seenBy });
    } else {
      message.seen = Boolean(message.seen || hasRecipientRead);
      message.seen_by = seenBy;
    }

    const eventPayload = {
      matchId: message.match_id ? Number(message.match_id) : (matchId ? Number(matchId) : null),
      rideRequestId: Number(message.ride_request_id),
      messageId: numericMessageId,
      userId: numericUserId,
      seen: Boolean(message.seen),
      seenBy
    };
    if (io) {
      io.to(`chat:request:${message.ride_request_id}`).emit('onMessageSeen', eventPayload);
      const participants = await getGroupChatParticipants(message.ride_request_id);
      participants.forEach((participant) => io.to(`user:${participant.id}`).emit('onMessageSeen', eventPayload));
    }
    return { found: true, messageId: numericMessageId, seen: Boolean(message.seen), seenBy };
  }

  if (Number(message.receiver_id) !== numericUserId) {
    if (Number(message.user_id) === numericUserId) {
      return { found: true, messageId: numericMessageId, seen: Boolean(message.seen), seenBy: normalizeSeenBy(message) };
    }
    return { found: false };
  }

  if (matchId && Number(message.match_id) !== Number(matchId)) {
    return { found: false };
  }

  const seenBy = normalizeSeenBy(message);
  if (!seenBy.includes(numericUserId)) seenBy.push(numericUserId);
  if (dbReady) {
    await message.update({ seen: true, seen_by: seenBy });
  } else {
    message.seen = true;
    message.seen_by = seenBy;
  }

  const eventPayload = {
    matchId: Number(message.match_id),
    rideRequestId: null,
    messageId: numericMessageId,
    userId: numericUserId,
    seen: true,
    seenBy
  };
  if (io) {
    io.to(`chat:${message.match_id}`).emit('onMessageSeen', eventPayload);
    if (message.user_id) io.to(`user:${message.user_id}`).emit('onMessageSeen', eventPayload);
    if (message.receiver_id) io.to(`user:${message.receiver_id}`).emit('onMessageSeen', eventPayload);
  }
  return { found: true, messageId: numericMessageId, seen: true, seenBy };
}

async function getGroupChatHistory(rideRequestId, userId) {
  const numericRequestId = Number(rideRequestId);
  const dbReady = getDbReady();
  const memoryStore = getMemoryStore();

  const relatedMatchIds = dbReady
    ? (await Match.findAll({
        where: { [Op.or]: [{ ride1_id: numericRequestId }, { ride2_id: numericRequestId }, { group_request_id: numericRequestId }] },
        attributes: ['id']
      })).map((match) => match.id)
    : memoryStore.matches
        .filter((match) => Number(match.ride1_id) === numericRequestId || Number(match.ride2_id) === numericRequestId || Number(match.group_request_id) === numericRequestId)
        .map((match) => match.id);

  const messages = dbReady
    ? await ChatMessage.findAll({
        where: {
          [Op.or]: [
            { ride_request_id: numericRequestId },
            ...(relatedMatchIds.length ? [{ match_id: { [Op.in]: relatedMatchIds } }] : [])
          ]
        },
        order: [['createdAt', 'ASC']]
      })
    : memoryStore.chatMessages
        .filter((entry) => Number(entry.ride_request_id) === numericRequestId || relatedMatchIds.includes(Number(entry.match_id)))
        .sort((first, second) => new Date(first.createdAt) - new Date(second.createdAt));

  const groupParticipants = await getGroupChatParticipants(numericRequestId);
  const users = await getUserMap(messages.map((entry) => entry.user_id));

  const messagePayloads = messages.map((entry) => ({
    id: entry.id,
    matchId: entry.match_id || null,
    rideRequestId: numericRequestId,
    roomId: `request:${numericRequestId}`,
    userId: entry.user_id,
    senderName: entry.sender_name || users.get(Number(entry.user_id))?.name || 'Rider',
    receiverId: null,
    message: entry.message,
    seen: Boolean(entry.seen),
    seenBy: normalizeSeenBy(entry),
    timestamp: entry.createdAt
  }));

  const rideRequest = dbReady
    ? await RideRequest.findByPk(numericRequestId)
    : memoryStore.rideRequests.find((entry) => Number(entry.id) === numericRequestId);

  return {
    messages: messagePayloads,
    participants: groupParticipants,
    rideRequestId: numericRequestId,
    matchId: rideRequest?.match_id || null,
    status: rideRequest?.status,
    groupOwnerConfirmed: Boolean(rideRequest?.group_owner_confirmed),
    userId
  };
}

async function getMatchChatHistory(matchId, userId) {
  const numericMatchId = Number(matchId);
  const match = await getMatchRecord(numericMatchId);

  if (match && match.match_type === 'group' && match.group_request_id) {
    if (userId && !await canAccessGroupChat(match.group_request_id, userId)) {
      return { forbidden: true };
    }
    const groupHistory = await getGroupChatHistory(match.group_request_id, userId);
    return {
      ...groupHistory,
      matchId: numericMatchId,
      isGroup: true
    };
  }

  if (match && userId) {
    const numericUserId = Number(userId);
    if (Number(match.user1_id) !== numericUserId && Number(match.user2_id) !== numericUserId) {
      return { forbidden: true };
    }
  }

  const dbReady = getDbReady();
  const memoryStore = getMemoryStore();
  const messages = dbReady
    ? await ChatMessage.findAll({ where: { match_id: numericMatchId }, order: [['createdAt', 'ASC']] })
    : memoryStore.chatMessages
        .filter((message) => Number(message.match_id) === numericMatchId)
        .sort((first, second) => new Date(first.createdAt) - new Date(second.createdAt));

  const participantIds = match
    ? [Number(match.user1_id), Number(match.user2_id)].filter(Boolean)
    : [];
  const userIds = [...participantIds, ...messages.map((entry) => Number(entry.user_id))];
  const users = await getUserMap(userIds);
  const participants = participantIds.map((id) => ({
    id,
    name: users.get(id)?.name || (id === Number(match?.user1_id) ? match?.user1_name : match?.user2_name) || 'Rider'
  }));

  return {
    messages: messages.map((message) => ({
      id: message.id,
      matchId: message.match_id,
      rideRequestId: message.ride_request_id || null,
      roomId: message.ride_request_id ? `request:${message.ride_request_id}` : `match:${message.match_id}`,
      userId: message.user_id,
      senderName: message.sender_name || users.get(Number(message.user_id))?.name || 'Rider',
      receiverId: message.receiver_id,
      message: message.message,
      seen: Boolean(message.seen),
      seenBy: normalizeSeenBy(message),
      timestamp: message.createdAt
    })),
    participants,
    matchId: numericMatchId,
    rideRequestId: null,
    isGroup: false
  };
}

async function getAccessibleGroupRequestIds(userId) {
  const numericUserId = Number(userId);
  if (!numericUserId) return new Set();
  if (getDbReady()) {
    const [ownedRequests, acceptedConnections] = await Promise.all([
      RideRequest.findAll({ where: { user_id: numericUserId }, attributes: ['id'] }),
      ConnectionRequest.findAll({ where: { requester_id: numericUserId, status: 'accepted' }, attributes: ['ride_request_id'] })
    ]);
    return new Set([
      ...ownedRequests.map((entry) => Number(entry.id)),
      ...acceptedConnections.map((entry) => Number(entry.ride_request_id))
    ].filter(Boolean));
  }
  const store = getMemoryStore();
  return new Set([
    ...store.rideRequests.filter((entry) => Number(entry.user_id) === numericUserId).map((entry) => Number(entry.id)),
    ...store.connectionRequests
      .filter((entry) => Number(entry.requester_id) === numericUserId && entry.status === 'accepted')
      .map((entry) => Number(entry.ride_request_id))
  ].filter(Boolean));
}

async function getUnreadMessagesForUser(userId) {
  const numericUserId = Number(userId);
  const unreadByRoom = {};
  const accessibleGroupIds = await getAccessibleGroupRequestIds(numericUserId);
  const groupIdList = [...accessibleGroupIds];

  const candidateMessages = getDbReady()
    ? await ChatMessage.findAll({
        where: {
          [Op.or]: [
            { receiver_id: numericUserId, seen: false },
            ...(groupIdList.length
              ? [{ ride_request_id: { [Op.in]: groupIdList }, user_id: { [Op.ne]: numericUserId } }]
              : [])
          ]
        }
      })
    : getMemoryStore().chatMessages.filter((message) =>
        (Number(message.receiver_id) === numericUserId && !message.seen)
        || (message.ride_request_id && accessibleGroupIds.has(Number(message.ride_request_id)) && Number(message.user_id) !== numericUserId)
      );

  for (const message of candidateMessages) {
    if (!isMessageUnreadForUser(message, numericUserId)) continue;
    const roomId = message.ride_request_id
      ? `request:${message.ride_request_id}`
      : `match:${message.match_id}`;
    unreadByRoom[roomId] = (unreadByRoom[roomId] || 0) + 1;
  }

  const unreadCount = Object.values(unreadByRoom).reduce((total, count) => total + count, 0);
  return { unreadCount, unreadByRoom };
}

module.exports = {
  canAccessGroupChat,
  getGroupChatParticipants,
  resolveChatRoomContext,
  persistAndBroadcastChatMessage,
  markChatMessageSeen,
  getGroupChatHistory,
  getMatchChatHistory,
  getUnreadMessagesForUser,
  isMessageUnreadForUser
};
