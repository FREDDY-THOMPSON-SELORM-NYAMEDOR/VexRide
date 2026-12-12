import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, RefreshControl, ActivityIndicator } from 'react-native';
import { getJson, patchJson, postJson } from '../services/api';
import { getStoredUser } from '../services/user';
import { onSocket } from '../services/socket';
import ScreenLayout from '../components/ScreenLayout';
import LiveLocationMap from '../components/LiveLocationMap';
import { TrackingIcon, CheckIcon, CarIcon, ClockIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';
import { showAlert } from '../services/alert';
import ChatUnreadBadge from '../components/ChatUnreadBadge';
import { getChatRoomId } from '../services/chatBadge';
import { formatDateTimeDisplay } from '../utils/dateTime';

export default function RideTrackingScreen({ navigation, route }) {
  const [activeRides, setActiveRides] = useState([]);
  const [completedRides, setCompletedRides] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const targetMatchId = route?.params?.matchId;
  const targetRide = targetMatchId
    ? [...activeRides, ...completedRides].find((ride) => String(ride.id) === String(targetMatchId))
    : null;
  const mapRide = targetMatchId ? targetRide : activeRides[0];
  const visibleActiveRides = targetMatchId
    ? activeRides.filter((ride) => String(ride.id) === String(targetMatchId))
    : activeRides;
  const visibleCompletedRides = targetMatchId
    ? completedRides.filter((ride) => String(ride.id) === String(targetMatchId))
    : completedRides;

  const loadRides = useCallback(async (userId) => {
    if (!userId) {
      setActiveRides([]);
      setCompletedRides([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const data = await getJson(`/activeRides/${userId}`);
      setActiveRides(data.rides || []);
      setCompletedRides(data.completedRides || []);
    } catch (e) {
      logError('Load active rides', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getStoredUser()
      .then(async (user) => {
        if (!active) return;
        setCurrentUser(user);
        if (user?.id) {
          await loadRides(user.id);
        } else {
          setLoading(false);
        }
      })
      .catch((error) => {
        logError('Load tracking user', error);
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [loadRides]);

  useEffect(() => {
    if (!currentUser?.id) return undefined;
    const unsubscribeFocus = navigation.addListener('focus', () => loadRides(currentUser.id));
    const c1 = onSocket('rideConfirmed', () => loadRides(currentUser.id));
    const c4 = onSocket('rideCompletionUpdate', () => loadRides(currentUser.id));
    const c2 = onSocket('matchLocationUpdate', () => loadRides(currentUser.id));
    const c3 = onSocket('userLocationUpdated', () => loadRides(currentUser.id));
    return () => { unsubscribeFocus(); c1(); c2(); c3(); c4(); };
  }, [currentUser?.id, loadRides, navigation]);

  async function handleConfirmRide(ride) {
    if (!currentUser?.id) return showAlert('Error', 'User not found');
    const isUser1 = Number(ride.user1_id) === Number(currentUser.id);
    if ((isUser1 && ride.user1_confirmed) || (!isUser1 && ride.user2_confirmed)) {
      return showAlert('Already Confirmed', 'You have already confirmed this ride');
    }
    try {
      await postJson('/confirmMatch', { matchId: ride.id, userId: currentUser.id });
      showAlert('Success', 'Ride confirmation recorded!');
      await loadRides(currentUser.id);
    } catch (error) {
      logError('Confirm ride', error);
      showAlert('Unable to confirm', friendlyError(error, 'Ride confirmation failed. Please try again.'));
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await loadRides(currentUser?.id);
  }

  async function handleLeaveGroup(ride) {
    if (!ride.groupConnectionId || !currentUser?.id) return;
    try {
      await patchJson(`/api/connections/${ride.groupConnectionId}`, { userId: currentUser.id, status: 'cancelled' });
      await loadRides(currentUser.id);
      showAlert('Group left', 'You have left this ride group.');
    } catch (error) {
      logError('Leave ride group', error);
      showAlert('Unable to leave group', friendlyError(error, 'Could not leave this ride group.'));
    }
  }

  async function handleCompleteRide(ride) {
    if (!currentUser?.id) return;
    try {
      await postJson('/confirmRideCompleted', { matchId: ride.id, userId: currentUser.id });
      await loadRides(currentUser.id);
      showAlert('Completion recorded', 'The ride will move to completed rides after every rider confirms.');
    } catch (error) {
      logError('Complete ride', error);
      showAlert('Unable to complete ride', friendlyError(error, 'Could not record ride completion.'));
    }
  }

  function openRideDetails(ride) {
    navigation.navigate('RideDetails', {
      ride,
      matchId: ride.id,
      liveLocationState: ride.liveLocationState
    });
  }

  if (loading) {
    return (
      <ScreenLayout navigation={navigation} route={route}>
        <View className="flex-1 justify-center items-center py-20">
          <ActivityIndicator color="#00E5FF" size="large" />
          <Text className="text-slate-400 font-semibold text-xs mt-3">Loading your rides...</Text>
        </View>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout
      navigation={navigation}
      route={route}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#00E5FF" />}
    >
      <View className="w-full max-w-lg self-center py-1">

        {/* Header */}
        <View className="mb-4 px-0.5">
          <Text className="text-2xl font-extrabold text-white tracking-tight">Live Tracking</Text>
          <Text className="text-slate-400 text-xs mt-1">Monitor confirmed trips, pickup points, and GPS progress.</Text>
        </View>

        {/* Live Map Card */}
        {mapRide?.liveLocationState ? (
          <View className="mb-5">
            <LiveLocationMap liveLocationState={mapRide.liveLocationState} title="Live trip map" height={260} />
          </View>
        ) : (
          <View className="bg-[#0C1424] rounded-3xl p-4 border border-white/[0.08] mb-5 flex-row items-center gap-3">
            <View className="w-10 h-10 rounded-2xl bg-[#00E5FF]/10 items-center justify-center">
              <TrackingIcon size={18} color="#00E5FF" />
            </View>
            <View className="flex-1 min-w-0">
              <Text className="text-white font-bold text-sm">Live GPS stream</Text>
              <Text className="text-slate-400 text-xs mt-0.5">Coordinates appear once matched riders share location.</Text>
            </View>
          </View>
        )}

        {targetMatchId && !targetRide ? (
          <View className="bg-[#FF5E36]/15 border border-[#FF5E36]/35 rounded-2xl p-4 mb-4">
            <Text className="text-[#FF9B83] font-semibold text-xs">Ride #{targetMatchId} was not found in your rides.</Text>
          </View>
        ) : null}

        {/* Active Rides List */}
        {visibleActiveRides.length === 0 ? (
          targetMatchId && targetRide ? null : (
            <View className="bg-[#0C1424] rounded-3xl p-8 border border-white/[0.08] items-center my-2">
              <View className="w-12 h-12 rounded-2xl bg-[#121D33] items-center justify-center mb-3">
                <CarIcon size={22} color="#64748B" />
              </View>
              <Text className="text-white text-sm font-extrabold mb-1">No active rides yet</Text>
              <Text className="text-slate-400 text-xs text-center leading-5 mb-4">
                Confirmed matches will appear here for live tracking.
              </Text>
              <TouchableOpacity
                className="bg-[#00E5FF] px-5 py-2.5 rounded-xl"
                onPress={() => navigation.navigate('FindRide')}
              >
                <Text className="text-[#060B14] font-extrabold text-xs">Find a ride</Text>
              </TouchableOpacity>
            </View>
          )
        ) : (
          visibleActiveRides.map((ride) => {
            const isUser1 = Number(ride.user1_id) === Number(currentUser?.id);
            const userConfirmed = ride.status === 'confirmed' || (isUser1 ? ride.user1_confirmed : ride.user2_confirmed);
            const completedByUser = ride.match_type === 'group'
              ? (ride.completion_confirmations || []).map(Number).includes(Number(currentUser?.id))
              : (isUser1 ? ride.user1_completed_confirmed : ride.user2_completed_confirmed);
            const rideStatusLabel = ride.status === 'confirmed' ? 'confirmed' : ride.status === 'cancelled' ? 'cancelled' : 'pending';
            const routeTitle = `${ride.pickup_location || 'Pickup'} → ${ride.dropoff_location || 'Destination'}`;

            return (
              <View key={ride.id} className="bg-[#0C1424] rounded-3xl p-5 mb-4 border border-white/[0.09] shadow-xl">
                <View className="flex-row justify-between items-start gap-3 mb-3.5">
                  <View className="flex-1 min-w-0">
                    <Text className="text-white text-base font-extrabold leading-5" numberOfLines={2}>{routeTitle}</Text>
                    <View className="flex-row items-center gap-1.5 mt-1.5">
                      <ClockIcon size={12} color="#00E5FF" />
                      <Text className="text-[#00E5FF] font-bold text-xs">
                        {ride.ride_time ? formatDateTimeDisplay(ride.ride_time) : 'TBD'}
                      </Text>
                    </View>
                  </View>
                  <View className={`px-2.5 py-1 rounded-full ${
                    rideStatusLabel === 'confirmed'
                      ? 'bg-[#00E5FF]/15 border border-[#00E5FF]/30'
                      : rideStatusLabel === 'cancelled'
                        ? 'bg-[#FF5E36]/15 border border-[#FF5E36]/30'
                        : 'bg-amber-400/15 border border-amber-400/30'
                  }`}>
                    <Text className={`font-extrabold text-[10px] uppercase ${
                      rideStatusLabel === 'confirmed'
                        ? 'text-[#00E5FF]'
                        : rideStatusLabel === 'cancelled'
                          ? 'text-[#FF9B83]'
                          : 'text-amber-300'
                    }`}>
                      {rideStatusLabel}
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-center mb-3.5">
                  <View className={`px-2.5 py-1 rounded-full flex-row items-center gap-1.5 ${
                    userConfirmed ? 'bg-emerald-400/12 border border-emerald-400/25' : 'bg-amber-400/12 border border-amber-400/25'
                  }`}>
                    <CheckIcon size={11} color={userConfirmed ? '#34D399' : '#FBBF24'} />
                    <Text className={`text-[10px] font-bold ${userConfirmed ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {userConfirmed ? 'Confirmed by you' : 'Confirmation pending'}
                    </Text>
                  </View>
                </View>

                <View className="gap-2">
                  <TouchableOpacity
                    className="bg-[#121D33] border border-white/[0.10] py-3 rounded-2xl items-center justify-center flex-row gap-2"
                    onPress={() => openRideDetails(ride)}
                  >
                    <Text className="text-white font-extrabold text-xs">View Ride Details & Chat</Text>
                    <ChatUnreadBadge roomId={getChatRoomId(ride.id, ride.group_request_id)} />
                  </TouchableOpacity>

                  {!userConfirmed && ride.status !== 'confirmed' ? (
                    <TouchableOpacity
                      className="bg-[#00E5FF] py-3 rounded-2xl items-center flex-row justify-center gap-2"
                      onPress={() => handleConfirmRide(ride)}
                    >
                      <CheckIcon size={15} color="#060B14" />
                      <Text className="text-[#060B14] font-extrabold text-xs">Confirm Ride</Text>
                    </TouchableOpacity>
                  ) : null}

                  <View className="flex-row gap-2">
                    <TouchableOpacity
                      className={`flex-1 py-3 rounded-2xl items-center justify-center flex-row gap-1.5 border ${
                        completedByUser
                          ? 'border-emerald-400/25 bg-emerald-400/10'
                          : 'border-emerald-400/40 bg-emerald-400/15'
                      }`}
                      onPress={() => handleCompleteRide(ride)}
                      disabled={completedByUser}
                    >
                      {completedByUser ? <CheckIcon size={14} color="#6EE7B7" /> : null}
                      <Text className="text-emerald-300 font-extrabold text-xs">
                        {completedByUser ? 'Completed' : 'Mark Complete'}
                      </Text>
                    </TouchableOpacity>

                    {ride.groupConnectionId ? (
                      <TouchableOpacity
                        className="px-4 border border-[#FF5E36]/35 bg-[#FF5E36]/10 py-3 rounded-2xl items-center"
                        onPress={() => handleLeaveGroup(ride)}
                      >
                        <Text className="text-[#FF9B83] font-extrabold text-xs">Leave</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })
        )}

        {visibleCompletedRides.length ? (
          <View className="mt-5">
            <Text className="text-white text-sm font-extrabold mb-3 px-0.5">Completed Trips</Text>
            {visibleCompletedRides.map((ride) => (
              <TouchableOpacity
                key={ride.id}
                className="bg-[#0C1424] rounded-2xl p-4 mb-2.5 border border-white/[0.08] active:bg-[#121D33]"
                onPress={() => openRideDetails(ride)}
              >
                <View className="flex-row items-center justify-between gap-3">
                  <View className="flex-1 min-w-0">
                    <Text className="text-white font-bold text-sm" numberOfLines={1}>
                      {ride.pickup_location || 'Pickup'} → {ride.dropoff_location || 'Destination'}
                    </Text>
                    <Text className="text-slate-400 text-xs mt-0.5">
                      {ride.ride_time ? formatDateTimeDisplay(ride.ride_time) : 'Completed ride'}
                    </Text>
                  </View>
                  <View className="bg-emerald-400/12 px-2.5 py-1 rounded-full">
                    <Text className="text-emerald-300 font-extrabold text-[10px] uppercase">Done</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

      </View>
    </ScreenLayout>
  );
}
