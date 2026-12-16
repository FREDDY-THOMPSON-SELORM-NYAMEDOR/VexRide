import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import ScreenLayout from '../components/ScreenLayout';
import Avatar from '../components/Avatar';
import ChatUnreadBadge from '../components/ChatUnreadBadge';
import { ChatIcon, ChevronRightIcon } from '../components/Icons';
import { getJson } from '../services/api';
import { getStoredUser } from '../services/user';
import { onSocket } from '../services/socket';
import { friendlyError, logError } from '../services/errorHandling';

export default function MessagesScreen({ navigation, route }) {
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadThreads = useCallback(async () => {
    const user = await getStoredUser();
    if (!user?.id) {
      setThreads([]);
      return;
    }

    const [requestResult, connectionResult] = await Promise.all([
      getJson(`/api/requests?userId=${user.id}&includeHistory=true`),
      getJson(`/api/connections?userId=${user.id}`)
    ]);
    const conversationById = new Map();
    const groupRequestIds = new Set();

    (connectionResult.connections || [])
      .filter((connection) => connection.status === 'accepted')
      .forEach((connection) => {
        const requestId = Number(connection.ride_request_id);
        if (!requestId) return;
        groupRequestIds.add(requestId);
        conversationById.set(`request:${requestId}`, {
          id: requestId,
          roomId: `request:${requestId}`,
          rideRequestId: requestId,
          matchId: connection.match_id || connection.rideRequest?.matchId,
          title: connection.rideRequest?.destination || 'Shared ride',
          subtitle: 'Group ride chat',
          isGroup: true,
          request: connection.rideRequest
        });
      });

    (requestResult.requests || []).forEach((request) => {
      const requestId = Number(request.id || request._id);
      if (!requestId || !request.matchId || request.status !== 'matched') return;
      if (groupRequestIds.has(requestId)) return;
      conversationById.set(`match:${request.matchId}`, {
        id: request.matchId,
        roomId: `match:${request.matchId}`,
        matchId: request.matchId,
        title: request.destination || 'Ride match',
        subtitle: 'Direct ride chat',
        isGroup: false,
        request
      });
    });

    setThreads(Array.from(conversationById.values()));
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      loadThreads()
        .then(() => {
          if (active) setError('');
        })
        .catch((loadError) => {
          if (active) setError(friendlyError(loadError, 'Could not load your conversations.'));
          logError('Load message inbox', loadError);
        })
        .finally(() => active && setLoading(false));
    };

    refresh(true);
    const unsubscribeFocus = navigation.addListener('focus', () => refresh(false));
    const cleanups = [
      onSocket('chatMessage', () => refresh(false)),
      onSocket('connectionAccepted', () => refresh(false)),
      onSocket('groupMatchFound', () => refresh(false))
    ];
    return () => {
      active = false;
      unsubscribeFocus();
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [loadThreads, navigation]);

  return (
    <ScreenLayout navigation={navigation} route={route}>
      <View className="w-full py-1">
        <View className="mb-5 px-0.5">
          <Text className="text-2xl font-extrabold text-white tracking-tight">Messages</Text>
          <Text className="text-slate-400 text-xs mt-1">Coordinate pickup spots and timing with your matched riders.</Text>
        </View>

        {loading ? (
          <View className="py-12 items-center">
            <ActivityIndicator color="#00E5FF" size="large" />
          </View>
        ) : null}

        {error ? (
          <View className="bg-[#FF5E36]/15 border border-[#FF5E36]/35 rounded-2xl p-3.5 mb-4">
            <Text className="text-[#FF9B83] text-xs font-semibold">{error}</Text>
          </View>
        ) : null}

        {!loading && !error && threads.length === 0 ? (
          <View className="bg-[#0C1424] border border-white/[0.08] rounded-3xl p-8 items-center">
            <View className="w-12 h-12 rounded-2xl bg-[#121D33] border border-white/[0.08] items-center justify-center mb-3">
              <ChatIcon size={20} color="#64748B" />
            </View>
            <Text className="text-white font-extrabold text-sm">No ride conversations yet</Text>
            <Text className="text-slate-400 text-xs text-center mt-1 leading-5">
              Once a rider accepts your request, your shared chat room will open here.
            </Text>
          </View>
        ) : null}

        {threads.map((thread) => (
          <TouchableOpacity
            key={thread.roomId}
            accessibilityRole="button"
            className="bg-[#0C1424] border border-white/[0.09] rounded-3xl p-4 mb-3 flex-row items-center gap-3.5 active:bg-[#121D33]"
            onPress={() => navigation.navigate('Chat', {
              matchId: thread.matchId,
              rideRequestId: thread.rideRequestId,
              request: thread.request
            })}
          >
            <Avatar
              name={thread.title}
              size={44}
              color={thread.isGroup ? '#172542' : '#23192D'}
              borderColor={thread.isGroup ? '#00E5FF' : '#FF5E36'}
              borderWidth={1.5}
            />
            <View className="flex-1 min-w-0">
              <Text className="text-white font-extrabold text-sm" numberOfLines={1}>{thread.title}</Text>
              <View className="flex-row items-center gap-2 mt-1">
                <View className={`px-2 py-0.5 rounded-md ${thread.isGroup ? 'bg-[#00E5FF]/12' : 'bg-[#FF5E36]/12'}`}>
                  <Text className={`text-[10px] font-bold ${thread.isGroup ? 'text-[#00E5FF]' : 'text-[#FF9B83]'}`}>
                    {thread.subtitle}
                  </Text>
                </View>
              </View>
            </View>
            <ChatUnreadBadge roomId={thread.roomId} />
            <ChevronRightIcon size={18} color="#94A3B8" />
          </TouchableOpacity>
        ))}
      </View>
    </ScreenLayout>
  );
}
