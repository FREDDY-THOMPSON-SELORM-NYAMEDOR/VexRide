import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { CommonActions, useFocusEffect } from '@react-navigation/native';
import LogoutConfirm from '../components/LogoutConfirm';
import Avatar from '../components/Avatar';
import { onSocket } from '../services/socket';
import { getStoredUser, logoutUser } from '../services/user';
import ScreenLayout from '../components/ScreenLayout';
import { SearchIcon, PlusIcon, GroupsIcon, LogoutIcon, ZapIcon, CarIcon, UsersIcon, ArrowRightIcon, ChevronRightIcon } from '../components/Icons';
import { logError } from '../services/errorHandling';

export default function HomeScreen({ navigation, route }) {
  const [alerts, setAlerts] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoadingProfile(true);
    getStoredUser()
      .then((user) => {
        if (active) setCurrentUser(user);
      })
      .catch((error) => {
        if (active) setCurrentUser(null);
        logError('Load home profile', error);
      })
      .finally(() => {
        if (active) setLoadingProfile(false);
      });

    return () => { active = false; };
  }, []));

  useEffect(() => {
    const cleanups = [
      onSocket('rideMatched', ({ origin, destination }) => setAlerts((prev) => [`Live match: ${origin} → ${destination}`, ...prev].slice(0, 5))),
      onSocket('connectionRequested', ({ requester }) => setAlerts((prev) => [`${requester?.name || 'A rider'} wants to join your ride`, ...prev].slice(0, 5))),
      onSocket('connectionAccepted', ({ recipient }) => setAlerts((prev) => [`${recipient?.name || 'The ride owner'} accepted a join request`, ...prev].slice(0, 5))),
      onSocket('connectionDeclined', ({ recipient }) => setAlerts((prev) => [`${recipient?.name || 'The ride owner'} declined a join request`, ...prev].slice(0, 5))),
      onSocket('groupCreated', ({ group }) => setAlerts((prev) => [`New crew: ${group.origin} → ${group.location}`, ...prev].slice(0, 5))),
      onSocket('groupRideBooked', ({ ride }) => setAlerts((prev) => [`Ride booked: ${ride.provider} arrives in ${ride.eta}`, ...prev].slice(0, 5)))
    ];
    return () => cleanups.forEach((fn) => fn());
  }, []);

  async function handleLogout() {
    try {
      setLoggingOut(true);
      await logoutUser();
      navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Auth' }] }));
    } finally {
      setLoggingOut(false);
    }
  }

  const firstName = currentUser?.name ? currentUser.name.trim().split(/\s+/)[0] : '';

  const headerAction = currentUser ? (
    <LogoutConfirm
      onLogout={handleLogout}
      loading={loggingOut}
      renderTrigger={({ open, disabled }) => (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Log out"
          className="bg-[#0E1729] px-3 py-2 rounded-full border border-white/[0.10] flex-row items-center gap-1.5"
          onPress={open}
          disabled={disabled}
        >
          {disabled ? (
            <ActivityIndicator color="#FF5E36" size="small" />
          ) : (
            <>
              <LogoutIcon size={13} color="#FF5E36" />
              <Text className="text-slate-300 font-bold text-xs">Sign out</Text>
            </>
          )}
        </TouchableOpacity>
      )}
    />
  ) : !loadingProfile ? (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Sign in"
      className="bg-[#00E5FF] px-4 py-2 rounded-full"
      onPress={() => navigation.navigate('Auth')}
    >
      <Text className="text-[#060B14] font-extrabold text-xs">Sign in</Text>
    </TouchableOpacity>
  ) : null;

  return (
    <ScreenLayout navigation={navigation} route={route} headerRight={headerAction}>
      <View className="flex-1 w-full">

        {/* Greeting Strip */}
        <View className="flex-row items-center gap-3 mb-5 px-0.5">
          {currentUser ? (
            <>
              <Avatar name={currentUser.name} size={44} color="#0F2942" borderColor="#00E5FF" borderWidth={2} />
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-xs font-semibold">Welcome back</Text>
                <Text className="text-white text-xl font-extrabold tracking-tight" numberOfLines={1}>
                  {firstName || currentUser.name}
                </Text>
              </View>
            </>
          ) : (
            <View className="flex-1">
              <Text className="text-slate-400 text-xs font-semibold">
                {loadingProfile ? 'Checking session...' : 'Guest preview'}
              </Text>
              <Text className="text-white text-xl font-extrabold tracking-tight">
                Ready to ride smarter?
              </Text>
            </View>
          )}
        </View>

        {/* Hero "Where To?" Launch Card */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => navigation.navigate('FindRide')}
          accessibilityRole="button"
          accessibilityLabel="Where are you heading? Tap to find riders"
          className="w-full rounded-3xl overflow-hidden mb-5 bg-[#0C1424] border border-white/[0.10] shadow-2xl"
        >
          <View className="h-1 w-full bg-[#00E5FF]" />
          <View className="p-5">
            <View className="flex-row items-center justify-between mb-3">
              <View className="bg-[#00E5FF]/[0.12] px-2.5 py-1 rounded-full border border-[#00E5FF]/25 flex-row items-center gap-1.5">
                <View className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]" />
                <Text className="text-[#00E5FF] font-extrabold text-[10px] uppercase tracking-widest">Ride Together</Text>
              </View>
              <Text className="text-slate-400 text-[11px] font-semibold">Split fares • Live GPS</Text>
            </View>

            <Text className="text-2xl font-extrabold text-white tracking-tight">
              Where are you heading?
            </Text>
            <Text className="text-slate-400 text-xs leading-5 mt-1 mb-4">
              Match with verified riders traveling the same corridor and cut your trip cost.
            </Text>

            {/* Tactile Search Bar Launch Trigger */}
            <View className="bg-[#121D33] border border-white/[0.12] rounded-2xl px-4 py-3.5 flex-row items-center gap-3">
              <View className="w-2.5 h-2.5 rounded-full bg-[#00E5FF]" />
              <Text className="flex-1 text-slate-300 font-semibold text-sm">
                Enter pickup & destination...
              </Text>
              <View className="w-8 h-8 rounded-xl bg-[#FF5E36] items-center justify-center">
                <ArrowRightIcon size={15} color="#ffffff" />
              </View>
            </View>
          </View>
        </TouchableOpacity>

        {/* 2x2 Bento Quick Actions */}
        <View className="flex-row items-center justify-between mb-3 px-0.5">
          <Text className="text-white text-sm font-extrabold tracking-wide">Quick Actions</Text>
          <TouchableOpacity className="flex-row items-center gap-0.5" onPress={() => navigation.navigate('TrackingHub')}>
            <Text className="text-[#00E5FF] text-xs font-bold">My rides</Text>
            <ChevronRightIcon size={13} color="#00E5FF" />
          </TouchableOpacity>
        </View>

        <View className="flex-row gap-3 mb-3">
          <TouchableOpacity
            className="flex-1 bg-[#0C1424] border border-white/[0.09] rounded-3xl p-4 active:bg-[#121D33]"
            onPress={() => navigation.navigate('FindRide')}
            activeOpacity={0.85}
          >
            <View className="w-10 h-10 rounded-2xl bg-[#00E5FF]/[0.14] border border-[#00E5FF]/25 items-center justify-center mb-3">
              <SearchIcon size={18} color="#00E5FF" />
            </View>
            <Text className="text-white font-extrabold text-sm">Find Riders</Text>
            <Text className="text-slate-400 text-[11px] leading-4 mt-1">
              Share your route and match nearby
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            className="flex-1 bg-[#0C1424] border border-white/[0.09] rounded-3xl p-4 active:bg-[#121D33]"
            onPress={() => navigation.navigate('CreateGroup')}
            activeOpacity={0.85}
          >
            <View className="w-10 h-10 rounded-2xl bg-[#FF5E36]/[0.15] border border-[#FF5E36]/30 items-center justify-center mb-3">
              <PlusIcon size={18} color="#FF5E36" />
            </View>
            <Text className="text-white font-extrabold text-sm">Plan a Crew</Text>
            <Text className="text-slate-400 text-[11px] leading-4 mt-1">
              Schedule a group ride and split fare
            </Text>
          </TouchableOpacity>
        </View>

        <View className="flex-row gap-3 mb-6">
          <TouchableOpacity
            className="flex-1 bg-[#0C1424] border border-white/[0.09] rounded-3xl p-4 active:bg-[#121D33]"
            onPress={() => navigation.navigate('BrowseGroups')}
            activeOpacity={0.85}
          >
            <View className="w-10 h-10 rounded-2xl bg-emerald-400/[0.12] border border-emerald-400/25 items-center justify-center mb-3">
              <GroupsIcon size={18} color="#34D399" />
            </View>
            <Text className="text-white font-extrabold text-sm">Live Crews</Text>
            <Text className="text-slate-400 text-[11px] leading-4 mt-1">
              Browse open group trips
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            className="flex-1 bg-[#0C1424] border border-white/[0.09] rounded-3xl p-4 active:bg-[#121D33]"
            onPress={() => navigation.navigate('ConnectionRequests')}
            activeOpacity={0.85}
          >
            <View className="w-10 h-10 rounded-2xl bg-amber-400/[0.12] border border-amber-400/25 items-center justify-center mb-3">
              <UsersIcon size={18} color="#FBBF24" />
            </View>
            <Text className="text-white font-extrabold text-sm">Requests</Text>
            <Text className="text-slate-400 text-[11px] leading-4 mt-1">
              Review riders asking to join
            </Text>
          </TouchableOpacity>
        </View>

        {/* Live Activity Feed */}
        <View className="flex-row items-center justify-between mb-3 px-0.5">
          <Text className="text-white text-sm font-extrabold tracking-wide">Live Pulse</Text>
          <View className="flex-row items-center gap-1.5 bg-emerald-400/10 px-2.5 py-1 rounded-full border border-emerald-400/20">
            <View className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <Text className="text-emerald-300 font-bold text-[10px] uppercase tracking-wider">Realtime</Text>
          </View>
        </View>

        <View className="bg-[#0C1424] rounded-3xl p-5 border border-white/[0.08] min-h-[140px]">
          {alerts.length === 0 ? (
            <View className="items-center justify-center py-6">
              <View className="w-11 h-11 rounded-2xl bg-[#121D33] border border-white/[0.08] items-center justify-center mb-2.5">
                <CarIcon size={20} color="#64748B" />
              </View>
              <Text className="text-slate-300 text-xs font-bold">All quiet on your corridor</Text>
              <Text className="text-slate-500 text-[11px] text-center mt-1 leading-4">
                Live matches, join requests, and crew updates will stream here.
              </Text>
            </View>
          ) : (
            alerts.map((alert, index) => (
              <View
                key={`${alert}-${index}`}
                className={`flex-row items-center gap-3 py-3 ${index > 0 ? 'border-t border-white/[0.06]' : ''}`}
              >
                <View className="w-7 h-7 rounded-xl bg-[#00E5FF]/[0.12] items-center justify-center">
                  <ZapIcon size={13} color="#00E5FF" />
                </View>
                <Text className="text-slate-200 text-xs font-semibold flex-1 leading-4">{alert}</Text>
              </View>
            ))
          )}
        </View>

      </View>
    </ScreenLayout>
  );
}
