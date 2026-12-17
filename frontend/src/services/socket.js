import { io } from 'socket.io-client';
import { API_BASE_URL } from './api';

export const socket = io(API_BASE_URL, {
  transports: ['websocket', 'polling'],
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000
});

let activeUserId = null;

socket.on('connect', () => {
  if (activeUserId) socket.emit('joinUser', activeUserId);
});

export function joinUser(userId, acknowledge) {
  const numericUserId = Number(userId);
  if (!numericUserId) return;
  activeUserId = numericUserId;
  if (socket.connected) socket.emit('joinUser', numericUserId, acknowledge);
  else socket.connect();
}

export function leaveUser(userId) {
  const numericUserId = Number(userId);
  if (!numericUserId || activeUserId !== numericUserId) return;
  if (socket.connected) socket.emit('leaveUser', numericUserId);
  activeUserId = null;
  socket.disconnect();
}

export function joinChatRoom(matchId, rideRequestId, acknowledge) {
  socket.emit('joinChat', { matchId, rideRequestId, userId: activeUserId }, acknowledge);
}

export function sendChatMessage(payload, acknowledge) {
  socket.emit('sendChatMessage', { ...payload, userId: payload.userId || activeUserId }, acknowledge);
}

export function markMessageSeen(payload) {
  socket.emit('messageSeen', { ...payload, userId: payload.userId || activeUserId });
}

export function sendTypingStart(matchId, rideRequestId) {
  socket.emit('typing:start', { matchId, rideRequestId, userId: activeUserId });
}

export function sendTypingStop(matchId, rideRequestId) {
  socket.emit('typing:stop', { matchId, rideRequestId, userId: activeUserId });
}

export function onSocket(event, handler) {
  socket.on(event, handler);
  return () => socket.off(event, handler);
}

export function onSocketConnect(handler) {
  socket.on('connect', handler);
  return () => socket.off('connect', handler);
}
