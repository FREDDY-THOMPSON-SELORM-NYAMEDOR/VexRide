import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import ScreenLayout from '../components/ScreenLayout';
import Avatar from '../components/Avatar';
import { getJson, patchJson } from '../services/api';
import { getStoredUser } from '../services/user';
import { onSocket } from '../services/socket';
import { friendlyError, logError } from '../services/errorHandling';
import { showAlert } from '../services/alert';
import { PinIcon, FlagIcon, ClockIcon, UsersIcon, StarIcon } from '../components/Icons';

function formatTime(value) {
  if (!value) return 'Time not set';
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function originLabel(request) {
  return request?.originLabel || request?.origin?.city || request?.origin?.region || 'Current area';
}

function addOrReplaceRequest(current, incoming) {
  return [incoming, ...current.filter((entry) => Number(entry.id) !== Number(incoming.id))];
}

export default function ConnectionRequestsScreen({ navigation, route }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState('');

  const loadRequests = useCallback(async () => {
    const user = await getStoredUser();
    if (!user?.id) return;
    const result = await getJson(`/api/connections?userId=${user.id}`);
    setRequests((result.connections || []).filter((entry) => Number(entry.recipient_id) === Number(user.id) && entry.status === 'sent'));
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      loadRequests()
        .then(() => {
          if (active) setError('');
        })
        .catch((loadError) => {
          if (active) setError(friendlyError(loadError, 'Could not load ride requests.'));
          logError('Load ride requests', loadError);
        })
        .finally(() => active && setLoading(false));
    };

    refresh(true);
    const unsubscribeFocus = navigation.addListener('focus', () => refresh(false));
    return () => {
      active = false;
      unsubscribeFocus();
    };
  }, [loadRequests, navigation]);

  useEffect(() => {
    const cleanRequest = onSocket('connectionRequested', (incoming) => {
      setRequests((current) => addOrReplaceRequest(current, {
        id: incoming.connectionId,
        ride_request_id: incoming.requestId,
        requester_id: incoming.requesterId,
        recipient_id: incoming.rideRequest?.userId,
        status: 'sent',
        message: incoming.message,
        requester: incoming.requester,
        rideRequest: incoming.rideRequest
      }));
    });
    const removeHandledRequest = (connection) => {
      setRequests((current) => current.filter((entry) => Number(entry.id) !== Number(connection.id)));
    };
    const cleanAccepted = onSocket('connectionAccepted', removeHandledRequest);
    const cleanDeclined = onSocket('connectionDeclined', removeHandledRequest);
    return () => { cleanRequest(); cleanAccepted(); cleanDeclined(); };
  }, []);

  async function respondToRequest(connection, status) {
    try {
      setUpdatingId(connection.id);
      const user = await getStoredUser();
      await patchJson(`/api/connections/${connection.id}`, { userId: user.id, status });
      setRequests((current) => current.filter((entry) => Number(entry.id) !== Number(connection.id)));
    } catch (requestError) {
      showAlert('Ride request', friendlyError(requestError, 'Could not update this request.'));
      logError('Update rider request', requestError);
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <ScreenLayout navigation={navigation} route={route}>
      <View className="w-full py-1">
        <View className="mb-5 px-0.5">
          <Text className="text-2xl font-extrabold text-white tracking-tight">Rider requests</Text>
          <Text className="text-slate-400 text-xs mt-1">Review riders asking to share your upcoming trip.</Text>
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

        {!loading && requests.length === 0 ? (
          <View className="bg-[#0C1424] border border-white/[0.08] rounded-3xl p-8 items-center">
            <View className="w-12 h-12 rounded-2xl bg-[#121D33] border border-white/[0.08] items-center justify-center mb-3">
              <UsersIcon size={20} color="#64748B" />
            </View>
            <Text className="text-white font-extrabold text-sm">No incoming requests</Text>
            <Text className="text-slate-400 text-xs text-center mt-1 leading-5">
              When riders ask to join your route, their profiles will appear here.
            </Text>
          </View>
        ) : null}

        {requests.map((connection) => {
          const requester = connection.requester || {};
          const rideRequest = connection.rideRequest || {};
          const updating = updatingId === connection.id;
          return (
            <View key={connection.id} className="bg-[#0C1424] border border-white/[0.09] rounded-3xl p-5 mb-3.5">
              <View className="flex-row items-center gap-3 mb-4">
                <Avatar name={requester.name || 'Rider'} size={46} color="#172542" borderColor="#00E5FF" borderWidth={1.5} />
                <View className="flex-1 min-w-0">
                  <Text className="text-white text-base font-extrabold" numberOfLines={1}>{requester.name || 'VEX rider'}</Text>
                  <View className="flex-row items-center gap-1.5 mt-0.5">
                    <Text className="text-slate-400 text-xs">
                      {requester.verified ? 'Verified rider' : 'Rider'}
                    </Text>
                    {requester.rating ? (
                      <View className="flex-row items-center gap-1">
                        <Text className="text-slate-500 text-xs">•</Text>
                        <StarIcon size={11} color="#FBBF24" />
                        <Text className="text-slate-300 text-xs font-semibold">{requester.rating}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>

              <View className="bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] gap-2">
                <View className="flex-row items-center gap-2.5">
                  <PinIcon size={14} color="#00E5FF" />
                  <Text className="text-slate-200 text-xs font-semibold flex-1">{originLabel(rideRequest)}</Text>
                </View>
                <View className="flex-row items-center gap-2.5">
                  <FlagIcon size={14} color="#FF5E36" />
                  <Text className="text-slate-200 text-xs font-semibold flex-1">{rideRequest.destination || 'Destination not set'}</Text>
                </View>
                <View className="flex-row items-center gap-2.5">
                  <ClockIcon size={14} color="#94A3B8" />
                  <Text className="text-slate-400 text-xs font-medium flex-1">{formatTime(rideRequest.time)}</Text>
                </View>
              </View>

              {connection.message ? (
                <View className="bg-white/[0.03] border border-white/[0.06] rounded-2xl px-3.5 py-2.5 mt-3">
                  <Text className="text-slate-300 text-xs italic">“{connection.message}”</Text>
                </View>
              ) : null}

              <View className="flex-row gap-3 mt-4">
                <TouchableOpacity
                  className="flex-1 bg-[#121D33] border border-white/[0.10] rounded-2xl py-3.5 items-center"
                  onPress={() => respondToRequest(connection, 'declined')}
                  disabled={updating}
                >
                  <Text className="text-[#FF9B83] font-extrabold text-xs">{updating ? 'Saving...' : 'Decline'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  className="flex-1 bg-[#00E5FF] rounded-2xl py-3.5 items-center"
                  onPress={() => respondToRequest(connection, 'accepted')}
                  disabled={updating}
                >
                  <Text className="text-[#060B14] font-extrabold text-xs">Accept Rider</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
      </View>
    </ScreenLayout>
  );
}
