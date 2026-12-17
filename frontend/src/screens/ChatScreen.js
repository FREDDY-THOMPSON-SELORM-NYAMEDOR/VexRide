import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { getJson, patchJson, postJson } from '../services/api';
import ScreenLayout from '../components/ScreenLayout';
import Avatar from '../components/Avatar';
import { getStoredUser } from '../services/user';
import {
  joinChatRoom,
  joinUser,
  markMessageSeen,
  onSocket,
  onSocketConnect,
  sendChatMessage,
  sendTypingStart,
  sendTypingStop,
  socket
} from '../services/socket';
import { getChatRoomId, isActiveChatMatch, resetUnread, setActiveChatMatchId } from '../services/chatBadge';
import { ArrowRightIcon, CheckDoubleIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';

function getSenderId(message) {
  return message?.userId ?? message?.user_id;
}

function getMessageKey(message) {
  if (message?.id) return `id:${message.id}`;
  if (message?.uuid) return `uuid:${message.uuid}`;
  if (message?.clientTempId) return `tmp:${message.clientTempId}`;
  return `raw:${getSenderId(message) || ''}|${message?.timestamp || ''}|${message?.message || ''}`;
}

function normalizeMessage(message) {
  return {
    ...message,
    id: message.id || message.uuid || null,
    userId: getSenderId(message),
    seen: Boolean(message.seen),
    seenBy: Array.isArray(message.seenBy) ? message.seenBy.map(Number) : []
  };
}

function mergeMessages(existingMessages, incomingMessages) {
  const byKey = new Map();
  const tempToRealKey = new Map();

  existingMessages.map(normalizeMessage).forEach((message) => {
    const key = getMessageKey(message);
    byKey.set(key, message);
    if (message.clientTempId && message.id) {
      tempToRealKey.set(`tmp:${message.clientTempId}`, key);
    }
  });

  incomingMessages.map(normalizeMessage).forEach((incoming) => {
    if (incoming.clientTempId && byKey.has(`tmp:${incoming.clientTempId}`)) {
      byKey.delete(`tmp:${incoming.clientTempId}`);
    }
    const key = getMessageKey(incoming);
    const existing = byKey.get(key) || (incoming.clientTempId ? byKey.get(tempToRealKey.get(`tmp:${incoming.clientTempId}`)) : null);
    if (existing) {
      const mergedSeenBy = [...new Set([...(existing.seenBy || []), ...(incoming.seenBy || [])])];
      byKey.set(key, {
        ...existing,
        ...incoming,
        pending: false,
        failed: false,
        seen: Boolean(existing.seen || incoming.seen),
        seenBy: mergedSeenBy
      });
    } else {
      byKey.set(key, { ...incoming, pending: Boolean(incoming.pending), failed: Boolean(incoming.failed) });
    }
  });

  return Array.from(byKey.values()).sort((first, second) => {
    const firstTime = first.timestamp ? new Date(first.timestamp).getTime() : 0;
    const secondTime = second.timestamp ? new Date(second.timestamp).getTime() : 0;
    if (firstTime !== secondTime) return firstTime - secondTime;
    return Number(first.id || 0) - Number(second.id || 0);
  });
}

export default function ChatScreen({ navigation, route }) {
  const params = route.params || {};
  const initialIsGroup = Boolean(params.rideRequestId || (params.type === 'group' && params.chatId));
  const initialRideRequestId = params.rideRequestId || (params.type === 'group' ? params.chatId : undefined);
  const initialMatchId = params.matchId || (!initialIsGroup ? params.chatId : undefined);
  const { request, counterParty } = params;

  const [resolvedRoom, setResolvedRoom] = useState({
    rideRequestId: initialRideRequestId,
    matchId: initialMatchId,
    isGroup: initialIsGroup
  });
  const isGroupChat = Boolean(resolvedRoom.rideRequestId || initialIsGroup);
  const rideRequestId = resolvedRoom.rideRequestId || initialRideRequestId;
  const matchId = resolvedRoom.matchId || initialMatchId;
  const chatRoomId = rideRequestId || matchId;
  const chatRoomKey = getChatRoomId(matchId, rideRequestId);

  const [currentUser, setCurrentUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chatError, setChatError] = useState('');
  const [draft, setDraft] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [matchDetails] = useState({ matchId: initialMatchId, request, counterParty });
  const [participants, setParticipants] = useState([]);

  const flatListRef = useRef(null);
  const typingTimer = useRef(null);
  const partnerTypingClearTimer = useRef(null);
  const lastTypingSentAt = useRef(0);
  const seenSentIdsRef = useRef(new Set());
  const markVisibleMessagesSeenRef = useRef(null);
  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    markVisibleMessagesSeenRef.current?.(viewableItems);
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 30 }).current;

  useEffect(() => {
    setResolvedRoom({
      rideRequestId: initialRideRequestId,
      matchId: initialMatchId,
      isGroup: initialIsGroup
    });
  }, [initialRideRequestId, initialMatchId, initialIsGroup]);

  useEffect(() => {
    getStoredUser().then(setCurrentUser);
  }, []);

  const markMessageAsSeen = useCallback((message, userId) => {
    if (!message?.id || !userId) return;
    if (String(getSenderId(message)) === String(userId)) return;
    const seenKey = `${message.id}:${userId}`;
    const alreadySeenByUser = Array.isArray(message.seenBy) && message.seenBy.map(Number).includes(Number(userId));
    if ((!isGroupChat && message.seen) || alreadySeenByUser || seenSentIdsRef.current.has(seenKey)) return;
    seenSentIdsRef.current.add(seenKey);

    markMessageSeen({ matchId: message.matchId || matchId, messageId: message.id, userId });
    patchJson(`/messages/${message.id}/seen`, { userId }).catch((error) => {
      seenSentIdsRef.current.delete(seenKey);
      logError('Mark message seen', error);
    });
  }, [isGroupChat, matchId]);

  useEffect(() => {
    if (!chatRoomId || !currentUser?.id) return undefined;

    setActiveChatMatchId(chatRoomKey);
    resetUnread(chatRoomKey);

    let active = true;
    let initialLoaded = false;

    const loadMessages = async () => {
      try {
        const result = await getJson(isGroupChat
          ? `/api/requests/${rideRequestId}/chat?userId=${currentUser.id}`
          : `/match/${matchId}/chat?userId=${currentUser.id}`);
        if (!active) return;
        setChatError('');
        if (result.isGroup && result.rideRequestId && !isGroupChat) {
          setResolvedRoom({
            rideRequestId: result.rideRequestId,
            matchId: result.matchId || matchId,
            isGroup: true
          });
        }
        const loadedMessages = result.messages || [];
        setMessages((existingMessages) => mergeMessages(existingMessages, loadedMessages));
        if (Array.isArray(result.participants)) setParticipants(result.participants);
        const effectiveRoomKey = getChatRoomId(result.matchId || matchId, result.rideRequestId || rideRequestId);
        setActiveChatMatchId(effectiveRoomKey);
        resetUnread(effectiveRoomKey);

        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          loadedMessages.forEach((message) => markMessageAsSeen(message, currentUser.id));
        }
      } catch (error) {
        if (active) {
          setChatError(friendlyError(error, 'Could not load chat messages.'));
          logError('Load chat messages', error);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const joinAndLoadMessages = (shouldReload = false) => {
      joinChatRoom(matchId, rideRequestId, ({ success } = {}) => {
        if (active && success && shouldReload) loadMessages();
      });
    };

    loadMessages().then(() => { initialLoaded = true; });
    joinUser(currentUser.id, () => {
      if (active) joinAndLoadMessages(false);
    });
    const cleanConnection = onSocketConnect(() => {
      joinUser(currentUser.id, () => {
        if (active) joinAndLoadMessages(initialLoaded);
      });
    });
    if (socket.connected) joinAndLoadMessages(false);

    const cleanMessage = onSocket('chatMessage', (incomingMessage) => {
      const incomingRoomId = isGroupChat
        ? incomingMessage.rideRequestId
        : (incomingMessage.matchId || incomingMessage.rideRequestId);
      if (String(incomingRoomId) !== String(chatRoomId)) return;

      const isOwnMessage = String(getSenderId(incomingMessage)) === String(currentUser.id);
      setMessages((previousMessages) => mergeMessages(previousMessages, [incomingMessage]));
      if (!isOwnMessage) {
        markMessageAsSeen(incomingMessage, currentUser.id);
        resetUnread(chatRoomKey);
      }
    });

    const cleanSeen = onSocket('onMessageSeen', ({ matchId: incomingMatchId, rideRequestId: incomingRequestId, messageId, seenBy }) => {
      const matchesRoom = isGroupChat
        ? String(incomingRequestId) === String(rideRequestId)
        : String(incomingMatchId) === String(matchId);
      if (!matchesRoom) return;
      setMessages((previousMessages) => previousMessages.map((message) => (
        String(message.id || message.uuid) === String(messageId)
          ? {
              ...message,
              seen: true,
              seenBy: Array.isArray(seenBy) ? seenBy.map(Number) : message.seenBy
            }
          : message
      )));
    });

    const cleanTypingStart = onSocket('onTypingStart', ({ matchId: incomingMatchId, rideRequestId: incomingRequestId, userId }) => {
      const incomingRoomId = isGroupChat ? incomingRequestId : incomingMatchId;
      if (String(incomingRoomId) === String(chatRoomId) && String(userId) !== String(currentUser.id)) {
        setPartnerTyping(true);
        if (partnerTypingClearTimer.current) clearTimeout(partnerTypingClearTimer.current);
        partnerTypingClearTimer.current = setTimeout(() => setPartnerTyping(false), 3500);
      }
    });

    const cleanTypingStop = onSocket('onTypingStop', ({ matchId: incomingMatchId, rideRequestId: incomingRequestId, userId }) => {
      const incomingRoomId = isGroupChat ? incomingRequestId : incomingMatchId;
      if (String(incomingRoomId) === String(chatRoomId) && String(userId) !== String(currentUser.id)) {
        if (partnerTypingClearTimer.current) clearTimeout(partnerTypingClearTimer.current);
        setPartnerTyping(false);
      }
    });

    return () => {
      active = false;
      if (isActiveChatMatch(chatRoomKey)) setActiveChatMatchId(null);
      cleanConnection();
      cleanMessage();
      cleanSeen();
      cleanTypingStart();
      cleanTypingStop();
      if (typingTimer.current) clearTimeout(typingTimer.current);
      if (partnerTypingClearTimer.current) clearTimeout(partnerTypingClearTimer.current);
      sendTypingStop(matchId, rideRequestId);
    };
  }, [matchId, rideRequestId, chatRoomId, chatRoomKey, isGroupChat, currentUser?.id, markMessageAsSeen]);

  useEffect(() => {
    resetUnread(chatRoomKey);
  }, [chatRoomKey]);

  useEffect(() => {
    if (!messages.length) return;
    const timer = setTimeout(() => {
      flatListRef.current?.scrollToEnd?.({ animated: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [messages.length]);

  function handleDraftChange(value) {
    setDraft(value);
    if (!chatRoomId || !currentUser?.id) return;
    const now = Date.now();
    if (value.trim() && now - lastTypingSentAt.current > 900) {
      lastTypingSentAt.current = now;
      sendTypingStart(matchId, rideRequestId);
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      lastTypingSentAt.current = 0;
      sendTypingStop(matchId, rideRequestId);
    }, 1200);
  }

  function markVisibleMessagesSeen(viewableItems) {
    if (!currentUser?.id) return;
    const unseenPartnerMessages = viewableItems
      .map(({ item }) => item)
      .filter((message) => {
        if (String(getSenderId(message)) === String(currentUser.id)) return false;
        if (isGroupChat) {
          return !(Array.isArray(message.seenBy) && message.seenBy.map(Number).includes(Number(currentUser.id)));
        }
        return !message.seen;
      });

    if (!unseenPartnerMessages.length) return;
    setMessages((previousMessages) => previousMessages.map((message) => (
      unseenPartnerMessages.some((visibleMessage) => getMessageKey(visibleMessage) === getMessageKey(message))
        ? {
            ...message,
            seen: true,
            seenBy: [...new Set([...(message.seenBy || []), Number(currentUser.id)])]
          }
        : message
    )));
    unseenPartnerMessages.forEach((message) => markMessageAsSeen(message, currentUser.id));
    resetUnread(chatRoomKey);
  }

  markVisibleMessagesSeenRef.current = markVisibleMessagesSeen;

  async function deliverMessageViaHttp(trimmedMessage, clientTempId) {
    const endpoint = isGroupChat
      ? `/api/requests/${rideRequestId}/chat`
      : `/match/${matchId}/chat`;
    const result = await postJson(endpoint, {
      userId: currentUser.id,
      matchId,
      message: trimmedMessage,
      clientTempId
    });
    if (result.message) {
      setMessages((previous) => mergeMessages(previous, [result.message]));
    }
  }

  async function sendPayload(trimmedMessage, clientTempId) {
    try {
      if (socket.connected) {
        const ackResult = await new Promise((resolve) => {
          let settled = false;
          const timeout = setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve({ timeout: true });
            }
          }, 3000);
          sendChatMessage({
            matchId,
            rideRequestId,
            message: trimmedMessage,
            userId: currentUser.id,
            clientTempId
          }, (response) => {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              resolve(response || { success: false });
            }
          });
        });

        if (ackResult?.success && ackResult.message) {
          setMessages((previous) => mergeMessages(previous, [ackResult.message]));
          return;
        }
        if (ackResult && !ackResult.timeout && ackResult.success === false) {
          throw new Error(ackResult.message || 'Could not send message.');
        }
      }

      await deliverMessageViaHttp(trimmedMessage, clientTempId);
    } catch (sendError) {
      logError('Send chat message', sendError);
      setChatError(friendlyError(sendError, 'Could not deliver your message. Tap retry on the message.'));
      setMessages((previous) => previous.map((entry) => (
        entry.clientTempId === clientTempId ? { ...entry, pending: false, failed: true } : entry
      )));
    }
  }

  function handleSend() {
    const trimmedMessage = draft.trim();
    if (!trimmedMessage || !chatRoomId || !currentUser?.id) return;

    const clientTempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticMessage = {
      clientTempId,
      matchId: matchId || null,
      rideRequestId: rideRequestId || null,
      userId: currentUser.id,
      senderName: currentUser.name || 'You',
      message: trimmedMessage,
      seen: false,
      seenBy: [Number(currentUser.id)],
      timestamp: new Date().toISOString(),
      pending: true
    };

    setChatError('');
    setMessages((previous) => mergeMessages(previous, [optimisticMessage]));
    setDraft('');
    if (typingTimer.current) clearTimeout(typingTimer.current);
    lastTypingSentAt.current = 0;
    sendTypingStop(matchId, rideRequestId);

    void sendPayload(trimmedMessage, clientTempId);
  }

  function handleRetryFailed(failedMessage) {
    if (!failedMessage?.clientTempId || !failedMessage?.message) return;
    setChatError('');
    setMessages((previous) => previous.map((entry) => (
      entry.clientTempId === failedMessage.clientTempId ? { ...entry, pending: true, failed: false } : entry
    )));
    void sendPayload(failedMessage.message, failedMessage.clientTempId);
  }

  const otherParticipants = participants.filter(
    (participant) => String(participant.id) !== String(currentUser?.id)
  );
  const partnerName = isGroupChat
    ? (otherParticipants.map((participant) => participant.name).filter(Boolean).join(', ')
      || participants.map((participant) => participant.name).filter(Boolean).join(', ')
      || 'Accepted riders')
    : (otherParticipants[0]?.name
      || matchDetails?.counterParty?.name
      || matchDetails?.counterParty?.user_name
      || (typeof counterParty === 'string' ? counterParty : null)
      || request?.userName
      || request?.name
      || request?.user_name
      || 'Matched rider');

  const badgePill = (
    <View className="bg-[#00E5FF]/12 border border-[#00E5FF]/25 px-3 py-1 rounded-full">
      <Text className="text-[#00E5FF] font-extrabold text-[10px] uppercase tracking-wider">
        {isGroupChat ? `Crew #${rideRequestId}` : `Ride #${matchId || '—'}`}
      </Text>
    </View>
  );

  return (
    <ScreenLayout
      navigation={navigation}
      route={route}
      hideBottomNav
      scrollable={false}
      headerTitle={isGroupChat ? 'Group Chat' : 'Ride Chat'}
      headerRight={badgePill}
    >
      <View className="flex-1 w-full max-w-lg self-center min-h-0">
        <View className="flex-1 min-h-0 rounded-3xl border border-white/[0.10] bg-[#0C1424] overflow-hidden shadow-2xl">

          {/* Chat Partner Strip */}
          <View className="px-4 py-3.5 border-b border-white/[0.08] bg-[#0F192D] flex-row items-center gap-3">
            <Avatar name={partnerName} size={38} color="#172542" borderColor="#00E5FF" borderWidth={1.5} />
            <View className="flex-1 min-w-0">
              <Text className="text-white font-extrabold text-sm" numberOfLines={1}>{partnerName}</Text>
              <Text className="text-slate-400 text-[11px] mt-0.5" numberOfLines={1}>
                {isGroupChat
                  ? `${participants.length || 'Group'} riders • Shared pickup room`
                  : 'Private conversation for this trip'}
              </Text>
            </View>
          </View>

          {chatError ? (
            <View className="mx-4 mt-3 bg-[#FF5E36]/15 border border-[#FF5E36]/35 rounded-2xl px-3.5 py-2.5">
              <Text className="text-[#FF9B83] text-xs font-semibold">{chatError}</Text>
            </View>
          ) : null}

          {loading ? (
            <View className="flex-1 items-center justify-center">
              <ActivityIndicator color="#00E5FF" size="large" />
            </View>
          ) : (
            /* Message Stream */
            <FlatList
              ref={flatListRef}
              className="flex-1 px-4 py-4"
              data={messages}
              keyExtractor={(item, index) => String(item.id || item.uuid || item.clientTempId || `${item.timestamp || 'message'}-${index}`)}
              onViewableItemsChanged={onViewableItemsChanged}
              viewabilityConfig={viewabilityConfig}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd?.({ animated: false })}
              renderItem={({ item }) => {
                const senderId = getSenderId(item);
                const isOwnMessage = String(senderId) === String(currentUser?.id);
                const seenByOthers = Array.isArray(item.seenBy)
                  && item.seenBy.some((id) => String(id) !== String(currentUser?.id));
                const showSeen = isOwnMessage && !item.pending && !item.failed && (seenByOthers || (!isGroupChat && item.seen));

                return (
                  <View className={`mb-3 flex-row ${isOwnMessage ? 'justify-end' : 'justify-start'}`}>
                    <TouchableOpacity
                      activeOpacity={item.failed ? 0.7 : 1}
                      disabled={!item.failed}
                      onPress={() => handleRetryFailed(item)}
                      className={`max-w-[82%] px-4 py-3 ${
                        isOwnMessage
                          ? `${item.failed ? 'bg-[#992B18]' : 'bg-[#FF5E36]'} rounded-3xl rounded-br-lg`
                          : 'bg-[#121D33] border border-white/[0.08] rounded-3xl rounded-bl-lg'
                      }`}
                    >
                      {!isOwnMessage ? (
                        <Text className="text-[#00E5FF] text-[11px] font-bold mb-1">
                          {item.senderName || partnerName}
                        </Text>
                      ) : null}
                      <Text className="text-white text-sm leading-5">{item.message}</Text>
                      <View className={`flex-row items-center gap-1.5 mt-1.5 ${isOwnMessage ? 'justify-end' : 'justify-start'}`}>
                        <Text className={`text-[10px] font-semibold ${isOwnMessage ? 'text-white/75' : 'text-slate-400'}`}>
                          {item.pending
                            ? 'Sending...'
                            : item.failed
                              ? 'Failed · Tap to retry'
                              : item.timestamp
                                ? new Date(item.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                                : ''}
                        </Text>
                        {showSeen ? (
                          <View className="flex-row items-center gap-1">
                            <CheckDoubleIcon size={12} color="rgba(255,255,255,0.9)" />
                            <Text className="text-[10px] font-extrabold text-white/90">Seen</Text>
                          </View>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  </View>
                );
              }}
              contentContainerStyle={{ flexGrow: 1, justifyContent: messages.length === 0 ? 'center' : 'flex-end' }}
              ListEmptyComponent={
                <View className="items-center justify-center py-10">
                  <Text className="text-slate-300 font-bold text-sm">Start the conversation</Text>
                  <Text className="text-slate-500 text-xs text-center mt-1 px-6">
                    Share your exact meeting landmark or let riders know when you’re stepping out.
                  </Text>
                </View>
              }
            />
          )}

          {partnerTyping ? (
            <View className="px-4 py-2 bg-[#09101E] border-t border-white/[0.05]">
              <Text className="text-[#00E5FF] text-xs font-semibold">Typing...</Text>
            </View>
          ) : null}

          {/* Docked Composer */}
          <View className="p-3 border-t border-white/[0.08] bg-[#09101E] flex-row items-end gap-2">
            <TextInput
              className="flex-1 min-h-[46px] max-h-[120px] rounded-2xl px-4 py-3 text-white text-sm border border-white/[0.10] bg-[#121D33]"
              placeholder="Write a message..."
              placeholderTextColor="#64748B"
              value={draft}
              onChangeText={handleDraftChange}
              multiline
            />
            <TouchableOpacity
              className={`h-[46px] w-[46px] rounded-2xl items-center justify-center ${
                draft.trim() ? 'bg-[#FF5E36]' : 'bg-[#121D33] border border-white/[0.08]'
              }`}
              onPress={handleSend}
              disabled={!draft.trim()}
              accessibilityRole="button"
              accessibilityLabel="Send message"
            >
              <ArrowRightIcon size={18} color={draft.trim() ? '#ffffff' : '#64748B'} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </ScreenLayout>
  );
}
