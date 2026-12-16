import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { getJson, patchJson } from '../services/api';
import { getStoredUser } from '../services/user';
import { onSocket } from '../services/socket';
import ScreenLayout from '../components/ScreenLayout';
import { ClockIcon, FlagIcon, PinIcon, SearchIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';
import { showAlert } from '../services/alert';
import ChatUnreadBadge from '../components/ChatUnreadBadge';
import { getChatRoomId } from '../services/chatBadge';

const activeStatuses = ['pending', 'connection_requested', 'partially_grouped', 'grouped'];
const previousStatuses = ['completed', 'cancelled', 'withdrawn'];

function statusColor(status) {
  if (['connection_requested', 'partially_grouped', 'grouped'].includes(status)) return '#00E5FF';
  if (status === 'completed') return '#34D399';
  if (status === 'cancelled' || status === 'withdrawn') return '#FF5E36';
  return '#FBBF24';
}

function statusLabel(status) {
  if (status === 'pending' || status === 'connection_requested') return 'Looking for riders';
  if (status === 'partially_grouped') return 'Riders joined';
  if (status === 'grouped' || status === 'matched') return 'Group ready';
  if (status === 'withdrawn' || status === 'cancelled') return 'Cancelled';
  if (status === 'completed') return 'Completed';
  return 'Open';
}

function formatTime(value) {
  if (!value) return 'Time not set';
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function originLabel(request) {
  if (request?.originLabel) return request.originLabel;
  if (typeof request?.origin === 'string') return request.origin;
  return [request?.origin?.city, request?.origin?.region, request?.origin?.country]
    .filter(Boolean)
    .join(', ') || 'Current area';
}

function getRequestId(request) {
  return request?._id ?? request?.id ?? null;
}

export default function MyRequestsScreen({ navigation, route }) {
  const [requests, setRequests] = useState([]);
  const [joinedRides, setJoinedRides] = useState([]);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [previousVisible, setPreviousVisible] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState('');
  const lastOpenedRequestId = useRef(null);

  const loadJoinedRides = useCallback(async (userId) => {
    if (!userId) return;
    const result = await getJson(`/api/connections?userId=${userId}`);
    setJoinedRides((result.connections || []).filter((connection) => Number(connection.requester_id) === Number(userId) && connection.status === 'accepted'));
  }, []);

  const loadRequests = useCallback(async () => {
    const user = await getStoredUser();
    if (!user?.id) return;
    setCurrentUser(user);
    const result = await getJson(`/api/requests?userId=${user.id}&includeHistory=true`);
    setRequests(result.requests || []);
    await loadJoinedRides(user.id);
  }, [loadJoinedRides]);

  useEffect(() => {
    let active = true;
    const refresh = (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      loadRequests()
        .then(() => {
          if (active) setError('');
        })
        .catch((requestError) => {
          if (active) setError(friendlyError(requestError, 'Could not load your requests.'));
          logError('Load requests', requestError);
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
    const requestId = route?.params?.requestId;
    if (!requestId || String(lastOpenedRequestId.current) === String(requestId)) return;
    const linkedRequest = requests.find((request) => String(getRequestId(request)) === String(requestId));
    if (linkedRequest) {
      lastOpenedRequestId.current = requestId;
      setSelectedRequest(linkedRequest);
    }
  }, [requests, route?.params?.requestId]);

  useEffect(() => {
    const cleanUpdated = onSocket('requestUpdated', (updated) => {
      const updatedId = getRequestId(updated);
      setRequests((current) => current.map((request) =>
        Number(getRequestId(request)) === Number(updatedId) ? { ...request, ...updated } : request
      ));
      setJoinedRides((current) => current.map((connection) => Number(connection.ride_request_id) === Number(updatedId)
        ? { ...connection, rideRequest: { ...connection.rideRequest, ...updated } }
        : connection));
    });
    const cleanCreated = onSocket('requestCreated', (created) => {
      const createdId = getRequestId(created);
      setRequests((current) => current.some((request) => Number(getRequestId(request)) === Number(createdId))
        ? current
        : [created, ...current]);
    });
    const cleanGroupMatched = onSocket('groupMatchFound', ({ rideRequestId, request }) => {
      if (!rideRequestId) return;
      setJoinedRides((current) => current.map((connection) => Number(connection.ride_request_id) === Number(rideRequestId)
        ? { ...connection, rideRequest: { ...connection.rideRequest, ...request } }
        : connection));
    });
    return () => { cleanUpdated(); cleanCreated(); cleanGroupMatched(); };
  }, []);

  const visibleRequests = requests.filter((request) => activeStatuses.includes(request.status));
  const previousRequests = requests.filter((request) => previousStatuses.includes(request.status));
  const visibleJoinedRides = joinedRides.filter((connection) => activeStatuses.includes(connection.rideRequest?.status));

  async function updateStatus(status) {
    const selectedId = getRequestId(selectedRequest);
    if (!selectedId || !currentUser?.id) return;
    try {
      setUpdatingId(selectedId);
      const result = await patchJson(`/api/requests/${selectedId}`, { status, userId: currentUser.id });
      setRequests((current) => current.map((request) => (
        Number(getRequestId(request)) === Number(selectedId) ? result.request : request
      )));
      setSelectedRequest(null);
    } catch (requestError) {
      showAlert('Request update failed', friendlyError(requestError, 'Please try again.'));
      logError('Update request status', requestError);
    } finally {
      setUpdatingId(null);
    }
  }

  async function leaveJoinedRide(connection) {
    if (!connection?.id || !currentUser?.id) return;
    try {
      setUpdatingId(connection.id);
      await patchJson(`/api/connections/${connection.id}`, { userId: currentUser.id, status: 'cancelled' });
      setJoinedRides((current) => current.filter((entry) => Number(entry.id) !== Number(connection.id)));
      showAlert('Ride group left', 'You have been removed from this ride group and can join another one.');
    } catch (requestError) {
      showAlert('Leave group failed', friendlyError(requestError, 'Could not leave this group right now.'));
      logError('Leave joined ride', requestError);
    } finally {
      setUpdatingId(null);
    }
  }

  const historyButton = (
    <TouchableOpacity
      className="bg-[#0E1729] border border-white/[0.10] rounded-full px-3.5 py-2"
      onPress={() => setPreviousVisible(true)}
    >
      <Text className="text-slate-300 font-bold text-xs">History ({previousRequests.length})</Text>
    </TouchableOpacity>
  );

  return (
    <ScreenLayout navigation={navigation} route={route} headerRight={historyButton}>
      <View className="w-full py-1">
        <View className="mb-5 px-0.5">
          <Text className="text-2xl font-extrabold text-white tracking-tight">My Requests</Text>
          <Text className="text-slate-400 text-xs mt-1">Active ride searches open for rider matching.</Text>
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

        {!loading && visibleRequests.length === 0 ? (
          <View className="bg-[#0C1424] border border-white/[0.08] rounded-3xl p-8 items-center">
            <View className="w-12 h-12 rounded-2xl bg-[#121D33] items-center justify-center mb-3">
              <SearchIcon size={20} color="#64748B" />
            </View>
            <Text className="text-white font-extrabold text-sm">No open requests</Text>
            <Text className="text-slate-400 text-xs text-center mt-1 mb-4">Post a route whenever you’re ready to travel.</Text>
            <TouchableOpacity
              className="bg-[#00E5FF] px-5 py-2.5 rounded-xl"
              onPress={() => navigation.navigate('FindRide')}
            >
              <Text className="text-[#060B14] font-extrabold text-xs">Create ride request</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {visibleRequests.map((request) => {
          const requestId = getRequestId(request);
          const color = statusColor(request.status);
          return (
            <TouchableOpacity
              key={String(requestId)}
              onPress={() => setSelectedRequest(request)}
              className="bg-[#0C1424] rounded-3xl p-4 mb-3 border border-white/[0.09] active:bg-[#121D33]"
            >
              <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1 min-w-0">
                  <Text className="text-white font-extrabold text-sm" numberOfLines={1}>
                    {originLabel(request)} → {request.destination}
                  </Text>
                  <Text className="text-slate-400 text-xs mt-1">{formatTime(request.time)}</Text>
                </View>
                <View style={{ backgroundColor: `${color}20`, borderColor: `${color}55` }} className="px-3 py-1 rounded-full border">
                  <Text style={{ color }} className="font-extrabold text-[10px]">{statusLabel(request.status)}</Text>
                </View>
                <ChatUnreadBadge roomId={getChatRoomId(request.matchId, requestId)} />
              </View>
            </TouchableOpacity>
          );
        })}

        {selectedRequest ? (
          <Modal visible transparent animationType="fade" onRequestClose={() => setSelectedRequest(null)}>
            <View className="flex-1 bg-black/75 items-center justify-center px-4">
              <View className="w-full max-w-md bg-[#0C1424] border border-white/[0.12] rounded-3xl p-5 shadow-2xl">
                <View className="flex-row items-center justify-between mb-4">
                  <Text className="text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-widest">Request details</Text>
                  <TouchableOpacity onPress={() => setSelectedRequest(null)} className="px-2 py-1">
                    <Text className="text-slate-400 font-bold text-xs">Close</Text>
                  </TouchableOpacity>
                </View>

                <View className="bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] gap-2.5">
                  <View className="flex-row items-center gap-2.5"><PinIcon size={15} color="#00E5FF" /><Text className="text-white font-bold text-sm flex-1">{originLabel(selectedRequest)}</Text></View>
                  <View className="flex-row items-center gap-2.5"><FlagIcon size={15} color="#FF5E36" /><Text className="text-white font-bold text-sm flex-1">{selectedRequest.destination}</Text></View>
                  <View className="flex-row items-center gap-2.5"><ClockIcon size={15} color="#94A3B8" /><Text className="text-slate-300 text-xs flex-1">{formatTime(selectedRequest.time)}</Text></View>
                </View>

                {['connection_requested', 'partially_grouped', 'grouped'].includes(selectedRequest.status) ? (
                  <View className="bg-[#00E5FF]/10 border border-[#00E5FF]/25 rounded-2xl p-3.5 mt-4">
                    <Text className="text-[#00E5FF] font-extrabold text-xs">{statusLabel(selectedRequest.status)}</Text>
                    <Text className="text-slate-200 text-xs mt-1 leading-4">
                      {selectedRequest.status === 'grouped' ? 'Search closed—your group is ready to coordinate.' : 'Your search is still open for additional riders.'}
                    </Text>
                  </View>
                ) : null}

                {['pending', 'connection_requested', 'partially_grouped'].includes(selectedRequest.status) ? (
                  <View className="flex-row gap-2.5 mt-4">
                    <TouchableOpacity
                      className="flex-1 bg-[#00E5FF] rounded-2xl py-3.5 items-center"
                      onPress={() => updateStatus('grouped')}
                      disabled={Boolean(updatingId)}
                    >
                      <Text className="text-[#060B14] font-extrabold text-xs">{updatingId ? 'Saving...' : 'Finish finding'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      className="flex-1 bg-[#FF5E36]/15 border border-[#FF5E36]/40 rounded-2xl py-3.5 items-center"
                      onPress={() => updateStatus('withdrawn')}
                      disabled={Boolean(updatingId)}
                    >
                      <Text className="text-[#FF9B83] font-extrabold text-xs">Cancel request</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {['partially_grouped', 'grouped'].includes(selectedRequest.status) ? (
                  <View className="mt-3 gap-2.5">
                    <TouchableOpacity
                      className="bg-[#00E5FF] rounded-2xl py-3.5 items-center"
                      onPress={() => {
                        const selectedId = getRequestId(selectedRequest);
                        setSelectedRequest(null);
                        navigation.navigate('Chat', { rideRequestId: selectedId, request: selectedRequest });
                      }}
                    >
                      <Text className="text-[#060B14] font-extrabold text-xs">Open group chat</Text>
                    </TouchableOpacity>
                    {selectedRequest.status === 'grouped' ? (
                      <TouchableOpacity
                        className="bg-[#121D33] border border-white/[0.10] rounded-2xl py-3.5 items-center"
                        onPress={() => {
                          const selectedId = getRequestId(selectedRequest);
                          setSelectedRequest(null);
                          navigation.navigate('MatchResult', { groupRequestId: selectedId, matchId: selectedRequest.matchId, request: selectedRequest });
                        }}
                      >
                        <Text className="text-white font-extrabold text-xs">Coordinate group</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                <TouchableOpacity
                  className="mt-4 bg-[#121D33] border border-white/[0.08] rounded-2xl py-3 items-center"
                  onPress={() => setSelectedRequest(null)}
                >
                  <Text className="text-slate-300 font-bold text-xs">Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        ) : null}

        <Modal visible={previousVisible} transparent animationType="fade" onRequestClose={() => setPreviousVisible(false)}>
          <View className="flex-1 bg-black/75 items-center justify-center px-4">
            <View className="w-full max-w-sm max-h-[80%] bg-[#0C1424] border border-white/[0.12] rounded-3xl p-5 shadow-2xl">
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-white font-extrabold text-base">Previous requests</Text>
                <TouchableOpacity onPress={() => setPreviousVisible(false)}>
                  <Text className="text-slate-400 font-bold text-xs">Close</Text>
                </TouchableOpacity>
              </View>
              <ScrollView showsVerticalScrollIndicator={false}>
                {previousRequests.length ? previousRequests.map((request) => (
                  <TouchableOpacity
                    key={String(getRequestId(request))}
                    className="border-t border-white/[0.08] py-3"
                    onPress={() => { setPreviousVisible(false); setSelectedRequest(request); }}
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <Text className="text-white font-bold text-xs flex-1" numberOfLines={1}>
                        {originLabel(request)} → {request.destination}
                      </Text>
                      <Text className="text-slate-400 text-[10px] font-semibold">{statusLabel(request.status)}</Text>
                    </View>
                    <Text className="text-slate-500 text-[10px] mt-1">{formatTime(request.time)}</Text>
                  </TouchableOpacity>
                )) : <Text className="text-slate-400 text-xs py-4 text-center">No previous requests yet.</Text>}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {visibleJoinedRides.length ? (
          <View className="mt-5">
            <Text className="text-white text-sm font-extrabold mb-3 px-0.5">Joined Rides</Text>
            {visibleJoinedRides.map((connection) => (
              <View key={connection.id} className="bg-[#0C1424] border border-white/[0.09] rounded-3xl p-4 mb-3">
                <Text className="text-white font-extrabold text-sm">{connection.rideRequest?.destination || 'Ride request'}</Text>
                <Text className="text-slate-400 text-xs mt-1">{formatTime(connection.rideRequest?.time)}</Text>
                <View className="flex-row gap-2.5 mt-3.5">
                  <TouchableOpacity
                    className="flex-1 bg-[#00E5FF] rounded-xl py-2.5 items-center"
                    onPress={() => navigation.navigate('Chat', { rideRequestId: connection.ride_request_id, matchId: connection.match_id, request: connection.rideRequest, counterParty: connection.recipient })}
                  >
                    <Text className="text-[#060B14] font-extrabold text-xs">Chat</Text>
                  </TouchableOpacity>
                  {['grouped', 'matched'].includes(connection.rideRequest?.status) ? (
                    <TouchableOpacity
                      className="flex-1 bg-[#121D33] border border-white/[0.10] rounded-xl py-2.5 items-center"
                      onPress={() => navigation.navigate('MatchResult', { groupRequestId: connection.ride_request_id, matchId: connection.match_id, request: connection.rideRequest })}
                    >
                      <Text className="text-white font-extrabold text-xs">Coordinate</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    className="flex-1 bg-[#FF5E36]/15 border border-[#FF5E36]/35 rounded-xl py-2.5 items-center"
                    onPress={() => leaveJoinedRide(connection)}
                    disabled={Boolean(updatingId)}
                  >
                    <Text className="text-[#FF9B83] font-extrabold text-xs">{updatingId === connection.id ? 'Leaving...' : 'Leave'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </ScreenLayout>
  );
}
