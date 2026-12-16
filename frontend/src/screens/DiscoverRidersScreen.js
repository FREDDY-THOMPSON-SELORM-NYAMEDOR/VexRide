import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import ScreenLayout from '../components/ScreenLayout';
import Avatar from '../components/Avatar';
import { getJson, postJson } from '../services/api';
import { getStoredUser } from '../services/user';
import { onSocket } from '../services/socket';
import { clearSearchSession } from '../services/searchSession';
import { ClockIcon, FlagIcon, PinIcon, SearchIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';
import { showAlert } from '../services/alert';
import MarketplaceMap from '../components/MarketplaceMap';
import { getCurrentLocation } from '../services/currentLocation';

function formatTime(value) {
  if (!value) return 'Time not set';
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function originLabel(request) {
  return request?.originLabel || request?.origin?.city || request?.origin?.region || 'Current area';
}

export default function DiscoverRidersScreen({ navigation, route }) {
  const [request, setRequest] = useState(route?.params?.request || null);
  const requestRef = useRef(route?.params?.request || null);
  const [riders, setRiders] = useState([]);
  const [groups, setGroups] = useState([]);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectingId, setConnectingId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (route?.params?.request) {
      requestRef.current = route.params.request;
      setRequest(route.params.request);
    }
  }, [route?.params?.request]);

  const loadMarketplace = useCallback(async () => {
    const storedUser = await getStoredUser();
    if (!storedUser?.id) {
      setUser(null);
      setRiders([]);
      setGroups([]);
      return;
    }
    setUser(storedUser);
    let activeRequest = requestRef.current;
    if (!activeRequest?._id && !activeRequest?.id) {
      const requestResult = await getJson(`/api/requests?userId=${storedUser.id}`);
      activeRequest = (requestResult.requests || []).find((entry) =>
        ['pending', 'connection_requested', 'partially_grouped'].includes(entry.status)
      ) || null;
      requestRef.current = activeRequest;
      setRequest(activeRequest);
    }
    const groupsResult = await getJson(`/browseGroups?userId=${storedUser.id}`);
    setGroups(groupsResult.groups || []);
    const requestId = activeRequest?._id || activeRequest?.id;
    if (!requestId) {
      setRiders([]);
      return;
    }
    const result = await getJson(`/api/marketplace?userId=${storedUser.id}&requestId=${requestId}`);
    setRiders(result.requests || []);
  }, []);

  useEffect(() => {
    let active = true;
    getCurrentLocation().then((location) => {
      if (active) setCurrentLocation(location);
    }).catch((locationError) => logError('Get map location', locationError));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadMarketplace().catch((loadError) => {
      if (active) setError(friendlyError(loadError, 'Could not load nearby ride requests.'));
      logError('Load marketplace', loadError);
    }).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [loadMarketplace]);

  useEffect(() => {
    const refresh = () => {
      loadMarketplace().catch((loadError) => {
        setError(friendlyError(loadError, 'Could not refresh nearby ride requests.'));
        logError('Refresh marketplace', loadError);
      });
    };
    const cleanups = [
      onSocket('marketplaceUpdated', refresh),
      onSocket('groupCreated', refresh),
      onSocket('groupJoined', refresh)
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [loadMarketplace]);

  useEffect(() => {
    const applyResponse = (status) => (connection) => {
      if (Number(connection.requester_id) !== Number(user?.id)) return;
      setRiders((current) => current.map((rider) => Number(rider.id) === Number(connection.ride_request_id)
        ? { ...rider, connectionStatus: status }
        : rider));
    };
    const cleanAccepted = onSocket('connectionAccepted', async (connection) => {
      if (Number(connection.requester_id) !== Number(user?.id)) return;
      await clearSearchSession();
      applyResponse('accepted')(connection);
      navigation.navigate('MyRequests');
    });
    const cleanDeclined = onSocket('connectionDeclined', applyResponse('declined'));
    return () => { cleanAccepted(); cleanDeclined(); };
  }, [navigation, user?.id]);

  function refreshMarketplace() {
    loadMarketplace().catch((loadError) => {
      setError(friendlyError(loadError, 'Could not refresh nearby ride requests.'));
      logError('Refresh marketplace', loadError);
    });
  }

  function locateCurrentPosition() {
    getCurrentLocation().then(setCurrentLocation).catch((locationError) => {
      logError('Locate on marketplace map', locationError);
    });
  }

  async function submitConnectionRequest(targetRequestId, rider, joiningWith, visitedRequestIds) {
    const sourceRequestId = request?._id || request?.id;
    if (!user?.id || !targetRequestId || !rider?.id || !sourceRequestId) return;
    try {
      setConnectingId(rider.id);
      await postJson('/api/connections', {
        requestId: targetRequestId,
        sourceRequestId,
        userId: user.id,
        ...(joiningWith ? { message: `I would like to join this ride with ${joiningWith}.` } : {})
      });
      setRiders((current) => current.map((entry) => Number(entry.id) === Number(targetRequestId)
        ? { ...entry, connectionStatus: 'sent' }
        : entry));
      if (joiningWith) refreshMarketplace();
    } catch (connectError) {
      if (connectError.code === 'OWNER_HAS_ACTIVE_RIDE' && connectError.activeRide) {
        const activeRide = connectError.activeRide;
        const nextRequestId = Number(activeRide.requestId);
        const loopsToPreviousRide = visitedRequestIds.has(nextRequestId);
        const canJoin = activeRide.canJoin && !loopsToPreviousRide;
        const rideStatus = activeRide.connectionStatus === 'accepted'
          ? 'is riding with'
          : 'has requested to join';
        const message = loopsToPreviousRide
          ? 'These riders have overlapping requests that cannot be joined together right now. Choose another available request.'
          : canJoin
            ? `${activeRide.joiningUserName} ${rideStatus} ${activeRide.rideOwnerName} on a ride to ${activeRide.destination} at ${formatTime(activeRide.time)}. You can ask that ride owner to approve your request separately.`
            : `${activeRide.joiningUserName} is requesting to join another ride, but that ride is not available for your departure time. Choose another available request.`;
        const buttons = [{
          text: 'Choose another request',
          style: 'cancel',
          onPress: refreshMarketplace
        }];
        if (canJoin) {
          buttons.push({
            text: 'Request to join with them',
            onPress: () => {
              const nextVisitedRequestIds = new Set(visitedRequestIds);
              nextVisitedRequestIds.add(Number(targetRequestId));
              void submitConnectionRequest(nextRequestId, rider, activeRide.joiningUserName, nextVisitedRequestIds);
            }
          });
        }
        showAlert('This rider is joining another ride', message, buttons);
        return;
      }
      showAlert('Connection request', friendlyError(connectError, 'Could not send the invitation.'));
      logError('Send connection request', connectError);
    } finally {
      setConnectingId(null);
    }
  }

  async function connect(rider) {
    if (!user?.id || !rider?.id) return;
    await submitConnectionRequest(Number(rider.id), rider, null, new Set([Number(rider.id)]));
  }

  return (
    <ScreenLayout navigation={navigation} route={route}>
      <View className="w-full py-1">

        {/* Header */}
        <View className="flex-row items-end justify-between mb-4 px-0.5">
          <View className="flex-1 mr-3">
            <Text className="text-2xl font-extrabold text-white tracking-tight">Discover riders</Text>
            <Text className="text-slate-400 text-xs mt-0.5">People & crews traveling your corridor right now.</Text>
          </View>
          <View className="bg-[#00E5FF]/10 border border-[#00E5FF]/25 px-3 py-1 rounded-full">
            <Text className="text-[#00E5FF] text-[10px] font-extrabold">{riders.length} matches</Text>
          </View>
        </View>

        {/* Active Route Summary Strip */}
        {request ? (
          <View className="bg-[#0C1424] border border-white/[0.10] rounded-3xl p-4 mb-5">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-widest">Your Active Route</Text>
              <TouchableOpacity
                className="px-2.5 py-1 rounded-full bg-[#121D33] border border-white/[0.10]"
                onPress={() => navigation.navigate('FindRide')}
              >
                <Text className="text-slate-300 text-[10px] font-bold">Edit</Text>
              </TouchableOpacity>
            </View>
            <View className="flex-row items-center gap-2.5 mb-2">
              <PinIcon size={15} color="#00E5FF" />
              <Text className="text-white font-bold text-sm flex-1" numberOfLines={1}>{originLabel(request)}</Text>
            </View>
            <View className="flex-row items-center gap-2.5 mb-2.5">
              <FlagIcon size={15} color="#FF5E36" />
              <Text className="text-white font-bold text-sm flex-1" numberOfLines={1}>{request.destination || 'Destination not set'}</Text>
            </View>
            <View className="flex-row items-center gap-2 pt-2.5 border-t border-white/[0.06]">
              <ClockIcon size={13} color="#94A3B8" />
              <Text className="text-slate-400 text-xs font-semibold">{formatTime(request.time)}</Text>
            </View>
          </View>
        ) : !loading ? (
          <View className="bg-[#0C1424] border border-white/[0.10] rounded-3xl p-5 mb-5 flex-row items-center justify-between gap-3">
            <View className="flex-1">
              <Text className="text-white font-extrabold text-base">No active ride search</Text>
              <Text className="text-slate-400 text-xs mt-1 leading-4">Set your route to unlock compatible matches along your way.</Text>
            </View>
            <TouchableOpacity
              className="bg-[#00E5FF] px-4 py-2.5 rounded-xl"
              onPress={() => navigation.navigate('FindRide')}
            >
              <Text className="text-[#060B14] font-extrabold text-xs">Find ride</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Interactive 3D Map */}
        <View className="mb-6">
          <View className="flex-row items-center justify-between mb-2.5 px-0.5">
            <Text className="text-white text-sm font-extrabold">Live Corridor Map</Text>
            <Text className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Tap markers to inspect</Text>
          </View>
          <MarketplaceMap
            request={request}
            riders={riders}
            groups={groups}
            currentLocation={currentLocation}
            onLocate={locateCurrentPosition}
            onConnect={connect}
            connectingId={connectingId}
            onOpenGroup={(group) => navigation.navigate('BrowseGroups', { groupId: group.id })}
            height={390}
          />
        </View>

        {/* Nearby Ride Requests List */}
        <Text className="text-white text-sm font-extrabold mb-3 px-0.5">Compatible Riders</Text>
        {loading ? (
          <View className="py-10 items-center">
            <ActivityIndicator color="#00E5FF" size="large" />
          </View>
        ) : null}
        {error ? (
          <View className="bg-[#FF5E36]/15 border border-[#FF5E36]/35 rounded-2xl p-3.5 mb-3">
            <Text className="text-[#FF9B83] text-xs font-semibold">{error}</Text>
          </View>
        ) : null}
        {!loading && riders.length === 0 ? (
          <View className="bg-[#0C1424] border border-white/[0.08] rounded-3xl p-7 items-center">
            <View className="w-11 h-11 rounded-2xl bg-[#121D33] items-center justify-center mb-2.5">
              <SearchIcon size={18} color="#64748B" />
            </View>
            <Text className="text-slate-200 font-bold text-sm">No matching riders yet</Text>
            <Text className="text-slate-400 text-xs text-center mt-1 leading-4">
              Your route stays live—new matches appear automatically as riders search.
            </Text>
          </View>
        ) : null}

        {riders.map((rider) => (
          <View key={rider.id} className="bg-[#0C1424] border border-white/[0.09] rounded-3xl p-4 mb-3">
            <View className="flex-row items-start justify-between gap-3">
              <View className="flex-row items-center gap-3 flex-1 min-w-0">
                <Avatar name={rider.userName || 'VEX Rider'} size={42} color="#172542" borderColor="#00E5FF" borderWidth={1.5} />
                <View className="flex-1 min-w-0">
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-white text-sm font-extrabold" numberOfLines={1}>{rider.userName || 'VEX rider'}</Text>
                    {rider.verified ? (
                      <View className="bg-[#00E5FF]/15 px-1.5 py-0.5 rounded-md">
                        <Text className="text-[#00E5FF] text-[9px] font-extrabold">Verified</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text className="text-slate-400 text-xs mt-0.5" numberOfLines={1}>
                    {rider.groupSize || 1} rider{rider.groupSize === 1 ? '' : 's'} • {formatTime(rider.time)}
                  </Text>
                </View>
              </View>

              <View className="bg-emerald-400/12 border border-emerald-400/25 px-2.5 py-1.5 rounded-2xl items-center">
                <Text className="text-emerald-300 text-sm font-black leading-4">{rider.compatibility}%</Text>
                <Text className="text-emerald-400/80 text-[9px] uppercase font-bold">Fit</Text>
              </View>
            </View>

            <View className="bg-[#121D33] rounded-2xl px-3.5 py-2.5 mt-3.5 border border-white/[0.06]">
              <Text className="text-slate-200 text-xs font-semibold" numberOfLines={2}>
                {originLabel(rider)}  →  {rider.destination}
              </Text>
            </View>

            <View className="flex-row items-center justify-end mt-3.5">
              <TouchableOpacity
                className={`px-5 py-2.5 rounded-xl ${
                  rider.connectionStatus === 'accepted'
                    ? 'bg-emerald-400/20 border border-emerald-400/30'
                    : rider.connectionStatus === 'sent'
                      ? 'bg-[#121D33] border border-white/[0.10]'
                      : 'bg-[#FF5E36]'
                }`}
                onPress={() => connect(rider)}
                disabled={Boolean(connectingId) || ['sent', 'accepted'].includes(rider.connectionStatus)}
              >
                <Text className={`font-extrabold text-xs ${
                  rider.connectionStatus === 'accepted'
                    ? 'text-emerald-300'
                    : rider.connectionStatus === 'sent'
                      ? 'text-slate-400'
                      : 'text-white'
                }`}>
                  {connectingId === rider.id
                    ? 'Sending...'
                    : rider.connectionStatus === 'sent'
                      ? 'Request sent'
                      : rider.connectionStatus === 'accepted'
                        ? 'Accepted'
                        : rider.connectionStatus === 'declined'
                          ? 'Try again'
                          : 'Ask to join'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

      </View>
    </ScreenLayout>
  );
}
