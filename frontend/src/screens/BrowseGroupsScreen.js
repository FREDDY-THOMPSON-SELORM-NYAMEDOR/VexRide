import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity } from 'react-native';
import { getJson, postJson } from '../services/api';
import { onSocket } from '../services/socket';
import ScreenLayout from '../components/ScreenLayout';
import Avatar from '../components/Avatar';
import { getStoredUser } from '../services/user';
import { GroupsIcon, UsersIcon, CardIcon, CarIcon, ZapIcon, CheckIcon, LockIcon, PlusIcon, SearchIcon, CalendarIcon, ClockIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';
import { formatDateTimeDisplay, formatDisplayDate } from '../utils/dateTime';

export default function BrowseGroupsScreen({ navigation, route }) {
  const [groups, setGroups] = useState([]);
  const [activity, setActivity] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const loadGroups = useCallback(async (userId = currentUser?.id) => {
    if (!userId) return;
    try {
      const result = await getJson(`/browseGroups?userId=${userId}`);
      const availableGroups = result.groups || [];
      const selectedGroupId = route?.params?.groupId;
      setGroups(selectedGroupId
        ? availableGroups.slice().sort((first, second) =>
          Number(second.id === Number(selectedGroupId)) - Number(first.id === Number(selectedGroupId))
        )
        : availableGroups);
    } catch (error) {
      logError('Load groups', error);
      setActivity((prev) => ['Could not load groups. Please try again.', ...prev].slice(0, 4));
    }
  }, [currentUser?.id, route?.params?.groupId]);

  useEffect(() => {
    let active = true;
    getStoredUser().then((user) => {
      if (active) setCurrentUser(user);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return undefined;
    loadGroups(currentUser.id);
    const unsubscribeFocus = navigation.addListener('focus', () => loadGroups(currentUser.id));
    const c1 = onSocket('groupCreated', ({ group }) => {
      if (!group) return;
      setGroups((prev) => [group, ...prev.filter((entry) => Number(entry.id) !== Number(group.id))]);
      setActivity((prev) => [`New crew: ${group.origin} → ${group.location}`, ...prev].slice(0, 4));
    });
    const c2 = onSocket('groupJoined', ({ groupId, group }) => {
      if (group) setGroups((prev) => prev.map((e) => (Number(e.id) === Number(groupId) ? group : e)));
      setActivity((prev) => [`A rider joined crew #${groupId}`, ...prev].slice(0, 4));
    });
    const c4 = onSocket('groupMemberVerified', ({ groupId }) => {
      setActivity((prev) => [`Member verified in crew #${groupId}`, ...prev].slice(0, 4));
      loadGroups(currentUser.id);
    });
    const c3 = onSocket('groupRideBooked', ({ ride }) => {
      setActivity((prev) => [`Crew ride booked: ${ride.car} in ${ride.eta}`, ...prev].slice(0, 4));
    });
    return () => {
      unsubscribeFocus();
      c1();
      c2();
      c3();
      c4();
    };
  }, [currentUser?.id, loadGroups, navigation]);

  async function handleJoin(groupId) {
    try {
      const result = await postJson('/joinGroup', { groupId, userId: currentUser?.id });
      setGroups((prev) => prev.map((g) => (g.id === groupId ? result.group : g)));
      setActivity((prev) => [`Joined crew #${groupId}. Pay GHS ${result.paymentAmount} to verify your seat.`, ...prev].slice(0, 4));
    } catch (error) {
      logError('Join group', error);
      setActivity((prev) => [friendlyError(error, 'Could not join the group. Please try again.'), ...prev].slice(0, 4));
    }
  }

  async function handlePay(group) {
    const member = group.members?.find((e) => e.userId === currentUser?.id);
    if (!member) {
      setActivity((prev) => [`No probation member record found for crew #${group.id}`, ...prev].slice(0, 4));
      return;
    }
    navigation.navigate('Payment', {
      paymentType: 'group',
      groupId: group.id,
      groupMemberId: member.membershipId,
      amount: group.paymentAmount || 0,
      groupTitle: `${group.origin} → ${group.location}`
    });
  }

  async function handleBook(groupId) {
    try {
      const result = await postJson('/bookGroupRide', { groupId, userId: currentUser?.id });
      setActivity((prev) => [`Ride booked for crew #${groupId}: ${result.ride.car}`, ...prev].slice(0, 4));
    } catch (error) {
      logError('Book group ride', error);
      setActivity((prev) => [friendlyError(error, 'Could not book the group ride. Please try again.'), ...prev].slice(0, 4));
    }
  }

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((group) =>
      `${group.origin || ''} ${group.location || ''}`.toLowerCase().includes(q)
    );
  }, [groups, searchQuery]);

  const headerAction = (
    <TouchableOpacity
      className="bg-[#FF5E36] px-3.5 py-2 rounded-full flex-row items-center gap-1.5"
      onPress={() => navigation.navigate('CreateGroup')}
      accessibilityRole="button"
      accessibilityLabel="Create group ride"
    >
      <PlusIcon size={14} color="#ffffff" />
      <Text className="text-white font-extrabold text-xs">New crew</Text>
    </TouchableOpacity>
  );

  return (
    <ScreenLayout navigation={navigation} route={route} headerRight={headerAction}>
      <View className="flex-1">

        {/* Page Header */}
        <View className="mb-4 px-0.5">
          <Text className="text-2xl font-extrabold text-white tracking-tight">Community Crews</Text>
          <Text className="text-slate-400 text-xs mt-1 leading-5">
            Join scheduled group trips to split costs and coordinate together.
          </Text>
        </View>

        {/* Search Filter */}
        <View className="bg-[#0C1424] border border-white/[0.10] rounded-2xl px-3.5 py-3 flex-row items-center gap-2.5 mb-5">
          <SearchIcon size={16} color="#94A3B8" />
          <TextInput
            className="flex-1 text-white text-sm font-semibold p-0"
            placeholder="Filter crews by pickup or destination..."
            placeholderTextColor="#64748B"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} className="px-1">
              <Text className="text-slate-400 text-xs font-bold">Clear</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Groups List */}
        <View className="flex-row items-center justify-between mb-3 px-0.5">
          <Text className="text-white text-sm font-extrabold">Available Crews</Text>
          <Text className="text-slate-400 text-xs font-semibold">{filteredGroups.length} open</Text>
        </View>

        <View className="mb-6">
          {filteredGroups.length === 0 ? (
            <View className="bg-[#0C1424] rounded-3xl p-8 border border-white/[0.08] items-center">
              <View className="w-12 h-12 rounded-2xl bg-[#121D33] border border-white/[0.08] items-center justify-center mb-3">
                <GroupsIcon size={22} color="#64748B" />
              </View>
              <Text className="text-white text-sm font-extrabold">
                {searchQuery ? 'No matching crews found' : 'No live crews yet'}
              </Text>
              <Text className="text-slate-400 text-xs text-center mt-1 leading-5 mb-4">
                {searchQuery
                  ? 'Try searching another route or clear your filter.'
                  : 'Be the first to schedule a shared group trip.'}
              </Text>
              {!searchQuery ? (
                <TouchableOpacity
                  className="bg-[#00E5FF] px-5 py-2.5 rounded-xl"
                  onPress={() => navigation.navigate('CreateGroup')}
                >
                  <Text className="text-[#060B14] font-extrabold text-xs">Plan a crew</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            filteredGroups.map((group) => {
              const myMemberRecord = group.members?.find((m) => m.userId === currentUser?.id);
              const isProbation = myMemberRecord?.status === 'probation';
              const isVerified = myMemberRecord?.status === 'verified';
              const maxSeats = Math.max(1, Number(group.max_members || 4));
              const filledSeats = Math.min(maxSeats, Number(group.memberCount || 0));
              const fillPercent = Math.round((filledSeats / maxSeats) * 100);
              const isHighlighted = String(group.id) === String(route?.params?.groupId);

              return (
                <View
                  key={group.id}
                  className={`bg-[#0C1424] rounded-3xl p-5 mb-4 border shadow-xl ${
                    isHighlighted ? 'border-[#FF5E36]' : 'border-white/[0.09]'
                  }`}
                >
                  {/* Route Header */}
                  <View className="flex-row justify-between items-start gap-3 mb-3">
                    <View className="flex-1 min-w-0">
                      <Text className="text-white text-base font-extrabold leading-5">
                        {group.origin} → {group.location}
                      </Text>
                      <View className="flex-row flex-wrap items-center gap-3 mt-2">
                        <View className="flex-row items-center gap-1">
                          <CalendarIcon size={12} color="#00E5FF" />
                          <Text className="text-slate-300 text-xs font-semibold">
                            {formatDisplayDate(group.schedule_date)}
                          </Text>
                        </View>
                        <View className="flex-row items-center gap-1">
                          <ClockIcon size={12} color="#94A3B8" />
                          <Text className="text-slate-400 text-xs font-semibold">{group.time}</Text>
                        </View>
                      </View>
                    </View>
                    <View className="bg-[#00E5FF]/12 border border-[#00E5FF]/25 px-2.5 py-1.5 rounded-xl items-center">
                      <Text className="text-[#00E5FF] font-black text-xs">GHS {group.paymentAmount || 0}</Text>
                      <Text className="text-slate-400 text-[9px] font-bold uppercase">per rider</Text>
                    </View>
                  </View>

                  {/* Seat Progress Bar */}
                  <View className="mb-3.5">
                    <View className="flex-row items-center justify-between mb-1.5">
                      <View className="flex-row items-center gap-1.5">
                        <UsersIcon size={13} color="#94A3B8" />
                        <Text className="text-slate-300 text-[11px] font-bold">
                          {filledSeats} of {maxSeats} seats filled
                        </Text>
                      </View>
                      <Text className="text-slate-400 text-[11px] font-semibold">
                        Total GHS {group.budget}
                      </Text>
                    </View>
                    <View className="h-1.5 w-full bg-[#121D33] rounded-full overflow-hidden">
                      <View
                        style={{ width: `${fillPercent}%` }}
                        className={`h-full rounded-full ${fillPercent >= 100 ? 'bg-emerald-400' : 'bg-[#00E5FF]'}`}
                      />
                    </View>
                  </View>

                  <Text className="text-slate-400 text-[11px] font-medium mb-3.5">
                    Cutoff: {group.join_deadline ? formatDateTimeDisplay(group.join_deadline) : 'No cutoff set'}
                  </Text>

                  {/* Members Section */}
                  {group.isMember ? (
                    <View className="bg-[#121D33] rounded-2xl p-3.5 mb-4 border border-white/[0.07]">
                      <Text className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider mb-2">
                        Crew Members
                      </Text>
                      {group.members.length === 0 ? (
                        <Text className="text-slate-400 text-xs">You’re the first rider in this crew.</Text>
                      ) : (
                        group.members.map((m, idx) => (
                          <View
                            key={m.membershipId || m.id}
                            className={`flex-row items-center justify-between py-1.5 ${idx > 0 ? 'border-t border-white/[0.05]' : ''}`}
                          >
                            <View className="flex-row items-center gap-2">
                              <Avatar name={m.name} size={24} color="#1E293B" borderColor="#00E5FF" borderWidth={1} />
                              <Text className="text-slate-100 text-xs font-bold">{m.name}</Text>
                            </View>
                            {m.status ? (
                              <View className={`px-2 py-0.5 rounded-full ${m.status === 'verified' ? 'bg-emerald-400/15' : 'bg-amber-400/15'}`}>
                                <Text className={`text-[9px] font-extrabold uppercase ${m.status === 'verified' ? 'text-emerald-300' : 'text-amber-300'}`}>
                                  {m.status}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        ))
                      )}
                    </View>
                  ) : (
                    <View className="bg-[#121D33]/70 p-3 rounded-2xl border border-white/[0.06] mb-4 flex-row items-center gap-2.5">
                      <LockIcon size={14} color="#64748B" />
                      <Text className="text-slate-400 text-xs flex-1 leading-4">
                        Join this crew to unlock rider names and book together.
                      </Text>
                    </View>
                  )}

                  {/* Action Buttons */}
                  <View className="flex-row gap-2.5">
                    <TouchableOpacity
                      className={`flex-1 py-3 rounded-2xl items-center flex-row justify-center gap-1.5 ${
                        (!group.canJoin || group.isMember)
                          ? 'bg-[#121D33] border border-white/[0.08]'
                          : 'bg-[#00E5FF]'
                      }`}
                      onPress={() => handleJoin(group.id)}
                      disabled={!group.canJoin || group.isMember}
                    >
                      {group.isMember ? <CheckIcon size={14} color="#34D399" /> : null}
                      <Text className={`font-extrabold text-xs ${
                        group.isMember
                          ? 'text-emerald-300'
                          : !group.canJoin
                            ? 'text-slate-500'
                            : 'text-[#060B14]'
                      }`}>
                        {group.isMember ? 'Joined' : group.canJoin ? 'Join Crew' : 'Closed'}
                      </Text>
                    </TouchableOpacity>

                    {group.isMember && isProbation ? (
                      <TouchableOpacity
                        className="flex-1 bg-[#FF5E36] py-3 rounded-2xl items-center flex-row justify-center gap-1.5"
                        onPress={() => handlePay(group)}
                      >
                        <CardIcon size={14} color="#ffffff" />
                        <Text className="text-white font-extrabold text-xs">Pay GHS {group.paymentAmount || 0}</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        className={`flex-1 py-3 rounded-2xl items-center flex-row justify-center gap-1.5 ${
                          !group.isMember ? 'bg-[#121D33] border border-white/[0.08]' : 'bg-[#FF5E36]'
                        }`}
                        onPress={() => handleBook(group.id)}
                        disabled={!group.isMember}
                      >
                        <CarIcon size={14} color={!group.isMember ? '#64748B' : '#ffffff'} />
                        <Text className={`font-extrabold text-xs ${!group.isMember ? 'text-slate-500' : 'text-white'}`}>
                          {group.isMember ? 'Book Ride' : 'Members Only'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {isVerified ? (
                    <View className="flex-row items-center justify-center gap-1.5 mt-2.5">
                      <CheckIcon size={13} color="#6EE7B7" />
                      <Text className="text-emerald-300 font-bold text-[11px]">
                        Seat verified for this crew
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>

        {/* Activity Feed */}
        <Text className="text-white text-sm font-extrabold mb-3 px-0.5">Crew Activity</Text>
        <View className="bg-[#0C1424] rounded-3xl p-4 mb-4 border border-white/[0.08]">
          {activity.length === 0 ? (
            <Text className="text-slate-400 text-xs font-medium text-center py-3">
              Live crew updates will appear here.
            </Text>
          ) : (
            activity.map((item, i) => (
              <View key={i} className={`flex-row items-center gap-2.5 py-2 ${i > 0 ? 'border-t border-white/[0.06]' : ''}`}>
                <ZapIcon size={12} color="#00E5FF" />
                <Text className="text-slate-200 text-xs font-semibold flex-1 leading-4">{item}</Text>
              </View>
            ))
          )}
        </View>

      </View>
    </ScreenLayout>
  );
}
