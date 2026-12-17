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

    const [requestResult, connectionResult, activeRidesResult] = await Promise.all([
      getJson(`/api/requests?userId=${user.id}&includeHistory=true`),
      getJson(`/api/connections?userId=${user.id}`),
      getJson(`/activeRides/${user.id}`).catch(() => ({ rides: [], completedRides: [] }))
    ]);

    const conversationById = new Map();
    const groupRequestIds = new Set();

    (connectionResult.connections || [])
      .filter((connection) => connection.status === 'accepted')
      .forEach((connection) => {
        const requestId = Number(connection.ride_request_id);
        const rideStatus = connection.rideRequest?.status;
        if (!requestId || ['cancelled', 'withdrawn'].includes(rideStatus)) return;
        groupRequestIds.add(requestId);

        const existing = conversationById.get(`request:${requestId}`);
        const otherPerson = Number(connection.requester_id) === Number(user.id)
          ? connection.recipient?.name
          : connection.requester?.name;
        const memberNames = [...new Set([...(existing?.memberNames || []), otherPerson].filter(Boolean))];

        conversationById.set(`request:${requestId}`, {
          id: requestId,
          roomId: `request:${requestId}`,
          rideRequestId: requestId,
          matchId: connection.match_id || connection.rideRequest?.matchId || existing?.matchId,
          title: connection.rideRequest?.destination || existing?.title || 'Shared ride',
          subtitle: memberNames.length ? `Group chat · ${memberNames.join(', ')}` : 'Group ride chat',
          memberNames,
          isGroup: true,
          request: connection.rideRequest || existing?.request
        });
      });

    [...(activeRidesResult.rides || []), ...(activeRidesResult.completedRides || [])].forEach((ride) => {
      if (!ride?.id) return;
      if (ride.match_type === 'group' && ride.group_request_id) {
        groupRequestIds.add(Number(ride.group_request_id));
        if (!conversationById.has(`request:${ride.group_request_id}`)) {
          conversationById.set(`request:${ride.group_request_id}`, {
            id: ride.group_request_id,
            roomId: `request:${ride.group_request_id}`,
            rideRequestId: ride.group_request_id,
            matchId: ride.id,
            title: ride.dropoff_location || 'Shared ride',
            subtitle: 'Group ride chat',
            isGroup: true,
            request: ride
          });
        }
        return;
      }

      const partnerName = Number(ride.user1_id) === Number(user.id)
        ? (ride.user2_name || 'Matched rider')
        : (ride.user1_name || 'Matched rider');

      conversationById.set(`match:${ride.id}`, {
        id: ride.id,
        roomId: `match:${ride.id}`,
        matchId: ride.id,
        title: ride.dropoff_location || 'Ride match',
        subtitle: `Direct chat · ${partnerName}`,
        counterParty: partnerName,
        isGroup: false,
        request: ride
      });
    });

    (requestResult.requests || []).forEach((request) => {
      const requestId = Number(request.id || request._id);
      if (!requestId || !request.matchId) return;
      if (!['grouped', 'matched', 'completed'].includes(request.status)) return;
      if (groupRequestIds.has(requestId) || conversationById.has(`match:${request.matchId}`)) return;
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
      onSocket('groupMatchFound', () => refresh(false)),
      onSocket('requestUpdated', () => refresh(false)),
      onSocket('rideConfirmed', () => refresh(false))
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
              request: thread.request,
              counterParty: thread.counterParty
            })}
          >
            <Avatar
              name={thread.counterParty || thread.title}
              size={44}
              color={thread.isGroup ? '#172542' : '#23192D'}
              borderColor={thread.isGroup ? '#00E5FF' : '#FF5E36'}
              borderWidth={1.5}
            />
            <View className="flex-1 min-w-0">
              <Text className="text-white font-extrabold text-sm" numberOfLines={1}>{thread.title}</Text>
              <View className="flex-row items-center gap-2 mt-1">
                <View className={`px-2 py-0.5 rounded-md max-w-full ${thread.isGroup ? 'bg-[#00E5FF]/12' : 'bg-[#FF5E36]/12'}`}>
                  <Text className={`text-[10px] font-bold ${thread.isGroup ? 'text-[#00E5FF]' : 'text-[#FF9B83]'}`} numberOfLines={1}>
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
