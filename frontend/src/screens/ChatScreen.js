import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList } from 'react-native';
import { getJson, patchJson } from '../services/api';
import ScreenLayout from '../components/ScreenLayout';
import Avatar from '../components/Avatar';
import { getStoredUser } from '../services/user';
import { joinChatRoom, joinUser, markMessageSeen, onSocket, onSocketConnect, sendChatMessage, sendTypingStart, sendTypingStop, socket } from '../services/socket';
import { getChatRoomId, isActiveChatMatch, resetUnread, setActiveChatMatchId } from '../services/chatBadge';
import { ArrowRightIcon, CheckDoubleIcon } from '../components/Icons';
import { logError } from '../services/errorHandling';

export default function ChatScreen({ navigation, route }) {
  const params = route.params || {};
  const isGroupChat = Boolean(params.rideRequestId || (params.type === 'group' && params.chatId));
  const rideRequestId = params.rideRequestId || (params.type === 'group' ? params.chatId : undefined);
  const matchId = params.matchId || (!isGroupChat ? params.chatId : undefined);
  const { request, counterParty } = params;
  const chatRoomId = rideRequestId || matchId;
  const chatRoomKey = getChatRoomId(matchId, rideRequestId);
  const [currentUser, setCurrentUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [matchDetails] = useState({ matchId, request, counterParty });
  const [participants, setParticipants] = useState([]);
  const typingTimer = useRef(null);
  const markVisibleMessagesSeenRef = useRef(null);
  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    markVisibleMessagesSeenRef.current?.(viewableItems);
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  function getSenderId(message) {
    return message.userId ?? message.user_id;
  }

  function getMessageKey(message) {
    return message.id || message.uuid || `${message.matchId || matchId}|${getSenderId(message) || ''}|${message.timestamp || ''}|${message.message || ''}`;
  }

  function normalizeMessage(message) {
    return {
      ...message,
      id: message.id || message.uuid,
      userId: getSenderId(message),
      seen: Boolean(message.seen)
    };
  }

  function mergeMessages(existingMessages, incomingMessages) {
    const merged = existingMessages.map(normalizeMessage);
    const seenKeys = new Set(merged.map(getMessageKey));

    incomingMessages.forEach((message) => {
      const normalizedMessage = normalizeMessage(message);
      const key = getMessageKey(normalizedMessage);
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      merged.push(normalizedMessage);
    });

    return merged;
  }

  useEffect(() => {
    getStoredUser().then(setCurrentUser);
  }, []);

  useEffect(() => {
    if (!chatRoomId || !currentUser?.id) return undefined;

    setActiveChatMatchId(chatRoomKey);

    let active = true;
    const loadMessages = async () => {
      try {
        const result = await getJson(isGroupChat
          ? `/api/requests/${rideRequestId}/chat?userId=${currentUser?.id}`
          : `/match/${matchId}/chat`);
        if (!active) return;
        setMessages((existingMessages) => mergeMessages(existingMessages, result.messages || []));
        setParticipants(result.participants || []);
        resetUnread(chatRoomKey);
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        if (!isGroupChat && matchId) {
          (result.messages || [])
            .filter((message) => currentUser?.id && String(getSenderId(message)) !== String(currentUser.id) && !message.seen)
            .forEach((message) => {
              if (!message.id) return;
              markMessageSeen({ matchId, messageId: message.id, userId: currentUser.id });
              patchJson(`/messages/${message.id}/seen`, { userId: currentUser.id }).catch((error) => {
                logError('Mark message seen', error);
              });
            });
        }
      } catch (error) {
        if (active) logError('Load chat messages', error);
      }
    };
    const joinAndLoadMessages = () => {
      joinChatRoom(matchId, rideRequestId, async ({ success } = {}) => {
        if (active && success) loadMessages();
      });
    };

    loadMessages();
    const cleanConnection = onSocketConnect(joinAndLoadMessages);
    joinUser(currentUser.id);
    if (socket.connected) joinAndLoadMessages();

    const cleanMessage = onSocket('chatMessage', (incomingMessage) => {
      const incomingRoomId = isGroupChat ? incomingMessage.rideRequestId : incomingMessage.matchId;
      if (String(incomingRoomId) !== String(chatRoomId)) return;
      const isOwnMessage = String(getSenderId(incomingMessage)) === String(currentUser?.id);
      const message = { ...incomingMessage, seen: Boolean(incomingMessage.seen) };
      setMessages((previousMessages) => mergeMessages(previousMessages, [message]));
      if (!isOwnMessage && !isGroupChat && matchId && incomingMessage.id) {
        markMessageSeen({ matchId, messageId: incomingMessage.id, userId: currentUser?.id });
        patchJson(`/messages/${incomingMessage.id}/seen`, { userId: currentUser?.id }).catch(() => {});
      }
      if (!isOwnMessage) resetUnread(chatRoomKey);
    });

    const cleanSeen = onSocket('onMessageSeen', ({ matchId: incomingMatchId, messageId }) => {
      if (isGroupChat) return;
      if (String(incomingMatchId) !== String(matchId)) return;
      setMessages((previousMessages) => previousMessages.map((message) => (
        String(message.id || message.uuid) === String(messageId) ? { ...message, seen: true } : message
      )));
    });

    const cleanTypingStart = onSocket('onTypingStart', ({ matchId: incomingMatchId, rideRequestId: incomingRequestId, userId }) => {
      const incomingRoomId = isGroupChat ? incomingRequestId : incomingMatchId;
      if (String(incomingRoomId) === String(chatRoomId) && String(userId) !== String(currentUser?.id)) setPartnerTyping(true);
    });

    const cleanTypingStop = onSocket('onTypingStop', ({ matchId: incomingMatchId, rideRequestId: incomingRequestId, userId }) => {
      const incomingRoomId = isGroupChat ? incomingRequestId : incomingMatchId;
      if (String(incomingRoomId) === String(chatRoomId) && String(userId) !== String(currentUser?.id)) setPartnerTyping(false);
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
      sendTypingStop(matchId, rideRequestId);
    };
  }, [matchId, rideRequestId, chatRoomId, chatRoomKey, isGroupChat, currentUser?.id]);

  useEffect(() => {
    resetUnread(chatRoomKey);
  }, [chatRoomKey]);

  function handleDraftChange(value) {
    setDraft(value);
    if (!chatRoomId) return;
    sendTypingStart(matchId, rideRequestId);
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => sendTypingStop(matchId, rideRequestId), 1200);
  }

  function markVisibleMessagesSeen(viewableItems) {
    const unseenPartnerMessages = viewableItems
      .map(({ item }) => item)
      .filter((message) => !message.seen && String(getSenderId(message)) !== String(currentUser?.id));

    if (!unseenPartnerMessages.length) return;
    setMessages((previousMessages) => previousMessages.map((message) => (
      unseenPartnerMessages.some((visibleMessage) => getMessageKey(visibleMessage) === getMessageKey(message))
        ? { ...message, seen: true }
        : message
    )));
    unseenPartnerMessages.forEach((message) => {
      if (message.id && !isGroupChat && matchId) {
        markMessageSeen({ matchId, messageId: message.id, userId: currentUser?.id });
        patchJson(`/messages/${message.id}/seen`, { userId: currentUser?.id }).catch(() => {});
      }
    });
    resetUnread(chatRoomKey);
  }

  markVisibleMessagesSeenRef.current = markVisibleMessagesSeen;

  function handleSend() {
    const trimmedMessage = draft.trim();
    if (!trimmedMessage || !chatRoomId) return;

    sendChatMessage({ matchId, rideRequestId, message: trimmedMessage, userId: currentUser?.id });
    setDraft('');
  }

  const partnerName = isGroupChat
    ? participants.map((participant) => participant.name).filter(Boolean).join(', ') || 'Accepted riders'
    : matchDetails?.counterParty?.name || matchDetails?.counterParty?.user_name || counterParty?.name || counterParty?.user_name || request?.name || request?.user_name || counterParty || 'Matched rider';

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

          {/* Message Stream */}
          <FlatList
            className="flex-1 px-4 py-4"
            data={[...messages].reverse()}
            inverted
            keyExtractor={(item, index) => String(item.id || item.uuid || `${item.timestamp || 'message'}-${index}`)}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            renderItem={({ item }) => {
              const senderId = item.userId ?? item.user_id;
              const isOwnMessage = String(senderId) === String(currentUser?.id);

              return (
                <View className={`mb-3 flex-row ${isOwnMessage ? 'justify-end' : 'justify-start'}`}>
                  <View
                    className={`max-w-[82%] px-4 py-3 ${
                      isOwnMessage
                        ? 'bg-[#FF5E36] rounded-3xl rounded-br-lg'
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
                        {item.timestamp ? new Date(item.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}
                      </Text>
                      {isOwnMessage && item.seen ? (
                        <View className="flex-row items-center gap-1">
                          <CheckDoubleIcon size={12} color="rgba(255,255,255,0.9)" />
                          <Text className="text-[10px] font-extrabold text-white/90">Seen</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            }}
            contentContainerStyle={{ flexGrow: 1 }}
            ListEmptyComponent={
              <View className="flex-1 items-center justify-center py-10">
                <Text className="text-slate-300 font-bold text-sm">Start the conversation</Text>
                <Text className="text-slate-500 text-xs text-center mt-1 px-6">
                  Share your exact meeting landmark or let riders know when you’re stepping out.
                </Text>
              </View>
            }
          />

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
