import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { getJson } from '../services/api';
import ScreenLayout from '../components/ScreenLayout';
import LiveLocationMap from '../components/LiveLocationMap';
import { CheckIcon, PinIcon, FlagIcon, ClockIcon, HomeIcon, UsersIcon, ChatIcon } from '../components/Icons';
import { logError } from '../services/errorHandling';
import { getStoredUser } from '../services/user';
import { formatDateTimeDisplay } from '../utils/dateTime';

export default function RideDetailsScreen({ navigation, route }) {
  const ride = route.params?.ride || {};
  const matchId = route.params?.matchId || ride.matchId || ride.id;
  const rideRequestId = route.params?.rideRequestId || ride.group_request_id || null;
  const [liveLocationState, setLiveLocationState] = useState(route.params?.liveLocationState || ride.liveLocationState || null);
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    getStoredUser().then(setCurrentUser);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadLiveState() {
      if (!matchId || liveLocationState) return;
      try {
        const result = await getJson(`/match/${matchId}/live`);
        if (!active) return;
        if (result.liveLocationState) {
          setLiveLocationState(result.liveLocationState);
        }
      } catch (error) {
        logError('Load ride location', error);
      }
    }

    loadLiveState();
    return () => {
      active = false;
    };
  }, [matchId, liveLocationState]);

  const rideStatus = String(ride.status || '').toLowerCase();
  const rideStatusLabel = rideStatus === 'completed'
    ? 'completed'
    : rideStatus === 'confirmed'
      ? 'confirmed'
      : rideStatus === 'cancelled'
        ? 'cancelled'
        : 'pending';

  const participantNames = Array.isArray(liveLocationState?.participants) && liveLocationState.participants.length
    ? liveLocationState.participants.map((entry) => entry.name).filter(Boolean).join(', ')
    : null;
  const ridersDisplay = participantNames
    || (ride.user1_name && ride.user2_name
      ? `${ride.user1_name} & ${ride.user2_name}`
      : ride.user1_name || ride.user2_name || 'Matched riders');
  const chatPartnerName = Number(ride.user1_id) === Number(currentUser?.id)
    ? (ride.user2_name || ride.user1_name)
    : (ride.user1_name || ride.user2_name);

  const departureTime = ride.ride_time ? formatDateTimeDisplay(ride.ride_time) : 'TBD';

  const statusPill = (
    <View className={`px-3 py-1 rounded-full ${
      rideStatusLabel === 'completed'
        ? 'bg-emerald-400/15 border border-emerald-400/30'
        : rideStatusLabel === 'confirmed'
          ? 'bg-[#00E5FF]/15 border border-[#00E5FF]/30'
          : rideStatusLabel === 'cancelled'
            ? 'bg-[#FF5E36]/15 border border-[#FF5E36]/30'
            : 'bg-amber-400/15 border border-amber-400/30'
    }`}>
      <Text className={`font-extrabold text-[10px] uppercase ${
        rideStatusLabel === 'completed'
          ? 'text-emerald-300'
          : rideStatusLabel === 'confirmed'
            ? 'text-[#00E5FF]'
            : rideStatusLabel === 'cancelled'
              ? 'text-[#FF9B83]'
              : 'text-amber-300'
      }`}>
        {rideStatusLabel}
      </Text>
    </View>
  );

  return (
    <ScreenLayout navigation={navigation} route={route} headerTitle="Trip Summary" headerRight={statusPill}>
      <View className="w-full max-w-lg self-center py-1">

        <View className="mb-4">
          <LiveLocationMap liveLocationState={liveLocationState} title="Ride map" height={230} />
        </View>

        {/* Trip Receipt Card */}
        <View className="bg-[#0C1424] rounded-3xl p-5 border border-white/[0.09] shadow-xl mb-5 gap-3">
          <View className="bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] flex-row items-center gap-3">
            <PinIcon size={16} color="#00E5FF" />
            <View className="flex-1 min-w-0">
              <Text className="text-slate-400 text-[10px] uppercase font-bold">Pick-up</Text>
              <Text className="text-white text-sm font-extrabold mt-0.5">{ride.pickup_location || 'TBD'}</Text>
            </View>
          </View>

          <View className="bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] flex-row items-center gap-3">
            <FlagIcon size={16} color="#FF5E36" />
            <View className="flex-1 min-w-0">
              <Text className="text-slate-400 text-[10px] uppercase font-bold">Drop-off</Text>
              <Text className="text-white text-sm font-extrabold mt-0.5">{ride.dropoff_location || 'TBD'}</Text>
            </View>
          </View>

          <View className="flex-row gap-3">
            <View className="flex-1 bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] flex-row items-center gap-2.5">
              <UsersIcon size={15} color="#00E5FF" />
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Riders</Text>
                <Text className="text-white text-xs font-extrabold mt-0.5" numberOfLines={2}>
                  {ridersDisplay}
                </Text>
              </View>
            </View>

            <View className="flex-1 bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] flex-row items-center gap-2.5">
              <ClockIcon size={15} color="#94A3B8" />
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Departure</Text>
                <Text className="text-white text-xs font-extrabold mt-0.5" numberOfLines={2}>{departureTime}</Text>
              </View>
            </View>
          </View>
        </View>

        <TouchableOpacity
          className={`bg-[#00E5FF] py-4 rounded-2xl items-center flex-row justify-center gap-2 mb-3 ${
            (!matchId && !rideRequestId) ? 'opacity-45' : 'active:opacity-90'
          }`}
          onPress={() => navigation.navigate('Chat', {
            matchId,
            rideRequestId,
            request: ride,
            counterParty: chatPartnerName
          })}
          disabled={!matchId && !rideRequestId}
        >
          <ChatIcon size={17} color="#060B14" />
          <Text className="text-[#060B14] font-extrabold text-sm tracking-wide">Open Ride Chat</Text>
        </TouchableOpacity>

        <TouchableOpacity
          className="bg-[#121D33] border border-white/[0.10] py-3.5 rounded-2xl items-center flex-row justify-center gap-2"
          onPress={() => navigation.navigate('Home')}
        >
          <HomeIcon size={16} color="#94A3B8" />
          <Text className="text-slate-200 font-bold text-sm">Back to Home</Text>
        </TouchableOpacity>
      </View>
    </ScreenLayout>
  );
}
