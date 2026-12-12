import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { getJson, postJson } from '../services/api';
import { onSocket } from '../services/socket';
import ScreenLayout from '../components/ScreenLayout';
import LiveLocationMap from '../components/LiveLocationMap';
import { PinIcon, FlagIcon, ClockIcon, ChatIcon, CheckIcon } from '../components/Icons';
import { getStoredUser } from '../services/user';
import { clearSearchSession } from '../services/searchSession';
import ChatUnreadBadge from '../components/ChatUnreadBadge';
import { getChatRoomId } from '../services/chatBadge';
import { friendlyError, logError } from '../services/errorHandling';
import { showAlert } from '../services/alert';
import { startLiveLocationTracking } from '../services/liveLocation';
import { formatDateTimeDisplay } from '../utils/dateTime';

function locationLabel(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value.label) return value.label;
  return [value.city, value.region, value.country].filter(Boolean).join(', ') || 'Current area';
}

export default function MatchResultScreen({ navigation, route }) {
  const { origin, destination, time, match, matchId, request, groupRequestId } = route.params || {};
  const isGroupMatch = Boolean(groupRequestId);
  const initialMatch = match
    || (matchId ? { id: matchId, ...(isGroupMatch ? { groupRequestId } : {}) } : null)
    || (isGroupMatch ? { groupRequestId } : null);
  const [currentMatch, setCurrentMatch] = useState(initialMatch);
  const [status, setStatus] = useState(isGroupMatch
    ? (request?.status === 'matched' ? 'Group confirmed' : 'Awaiting rider confirmations')
    : initialMatch ? 'Ride match' : 'No match selected');
  const [activeRequest, setActiveRequest] = useState(request);
  const counterParty = match?.counterParty || null;
  const [currentUser, setCurrentUser] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [groupConfirming, setGroupConfirming] = useState(false);
  const [groupConfirmed, setGroupConfirmed] = useState(request?.status === 'matched');
  const [confirmationNote, setConfirmationNote] = useState('');
  const chatRoomId = getChatRoomId(currentMatch?.id, groupRequestId);

  useEffect(() => {
    let active = true;
    getStoredUser().then((user) => {
      if (active) setCurrentUser(user);
    });

    const cleanRequestUpdated = onSocket('requestUpdated', (updatedRequest) => {
      if (!isGroupMatch || String(updatedRequest?._id || updatedRequest?.id) !== String(groupRequestId)) return;
      setActiveRequest((previous) => ({ ...previous, ...updatedRequest }));
      if (updatedRequest.status === 'matched') {
        setGroupConfirmed(true);
        setStatus('Group confirmed');
      }
    });
    if (isGroupMatch) {
      setStatus(request?.status === 'matched' ? 'Group confirmed' : 'Group match found');
      clearSearchSession();
    }
    return () => {
      active = false;
      cleanRequestUpdated();
    };
  }, [isGroupMatch, groupRequestId, request?.status]);

  useEffect(() => {
    if (!isGroupMatch || !currentUser?.id || activeRequest?.status !== 'matched') return undefined;
    let active = true;
    let stopTracking;
    const cleanLocation = onSocket('groupLocationUpdate', ({ rideRequestId: incomingRequestId, liveLocationState }) => {
      if (String(incomingRequestId) !== String(groupRequestId)) return;
      setCurrentMatch((previous) => ({ ...previous, liveLocationState }));
    });
    getJson(`/api/requests/${groupRequestId}/live?userId=${currentUser.id}`)
      .then((result) => {
        if (active && result.liveLocationState) {
          setCurrentMatch((previous) => ({ ...previous, liveLocationState: result.liveLocationState }));
        }
      })
      .catch((error) => logError('Load group locations', error));
    startLiveLocationTracking(currentUser.id).then((stop) => {
      if (active) stopTracking = stop;
      else stop?.();
    }).catch((error) => logError('Start group location tracking', error));
    return () => {
      active = false;
      cleanLocation();
      stopTracking?.();
    };
  }, [isGroupMatch, groupRequestId, currentUser?.id, activeRequest?.status]);

  useEffect(() => {
    async function loadLiveState() {
      if (isGroupMatch || !currentMatch?.id || currentMatch?.liveLocationState) return;
      try {
        const result = await getJson(`/match/${currentMatch.id}/live`);
        if (result.liveLocationState) setCurrentMatch((prev) => ({ ...prev, liveLocationState: result.liveLocationState }));
      } catch (e) {
        logError('Load match location', e);
      }
    }
    loadLiveState();
  }, [currentMatch?.id, isGroupMatch]);

  const liveLocationState = currentMatch?.liveLocationState;

  async function handleConfirmRide() {
    if (!currentMatch?.id) return;
    if (!currentUser?.id) {
      showAlert('Sign in required', 'Please sign in before confirming this match.');
      return;
    }

    try {
      setConfirming(true);
      const result = await postJson('/confirmMatch', { matchId: currentMatch.id, userId: currentUser.id });
      setCurrentMatch(result.match || currentMatch);
      if (result.match?.status === 'confirmed') {
        setStatus('Ride confirmed by both riders');
        setConfirmationNote('Both riders confirmed. You can keep chatting and coordinate pickup.');
      } else {
        setStatus('Waiting for the other rider to confirm');
        setConfirmationNote('Your confirmation is recorded. Waiting for the other rider.');
      }
    } catch (error) {
      logError('Confirm match', error);
      showAlert('Unable to confirm', friendlyError(error, 'This match could not be confirmed. Please try again.'));
    } finally {
      setConfirming(false);
    }
  }

  async function handleConfirmGroup() {
    if (!groupRequestId || !currentUser?.id || groupConfirmed) return;
    try {
      setGroupConfirming(true);
      const result = await postJson(`/api/requests/${groupRequestId}/confirm`, { userId: currentUser.id });
      setActiveRequest(result.request || activeRequest);
      if (result.confirmed) {
        setGroupConfirmed(true);
        setStatus('Group confirmed');
        setConfirmationNote('All riders confirmed this group. Live tracking is now available.');
      } else {
        setStatus('Waiting for the other riders to confirm');
        setConfirmationNote('Your confirmation is recorded. Waiting for every rider to confirm.');
      }
    } catch (error) {
      logError('Confirm group match', error);
      showAlert('Unable to confirm group', friendlyError(error, 'This group could not be confirmed. Please try again.'));
    } finally {
      setGroupConfirming(false);
    }
  }

  const headerPill = (
    <View className="bg-[#00E5FF]/12 border border-[#00E5FF]/25 px-3 py-1 rounded-full">
      <Text className="text-[#00E5FF] font-extrabold text-[10px] uppercase">
        {isGroupMatch ? `Group #${groupRequestId}` : currentMatch ? `Match #${currentMatch.id}` : 'Pending'}
      </Text>
    </View>
  );

  return (
    <ScreenLayout
      navigation={navigation}
      route={route}
      headerTitle={isGroupMatch ? 'Group Coordination' : 'Match Details'}
      headerRight={headerPill}
    >
      <View className="w-full max-w-lg self-center py-1">

        {(!isGroupMatch || activeRequest?.status === 'matched') ? (
          <View className="mb-4">
            <LiveLocationMap liveLocationState={liveLocationState} title={isGroupMatch ? 'Confirmed group locations' : 'Live match map'} height={225} />
          </View>
        ) : (
          <View className="mb-4 rounded-3xl border border-white/[0.10] bg-[#0C1424] p-5">
            <Text className="text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-widest">Group confirmation</Text>
            <Text className="text-white text-base font-extrabold mt-1.5">Waiting for every accepted rider</Text>
            <Text className="text-slate-400 text-xs leading-5 mt-1.5">
              Live tracking starts automatically once the ride owner and every accepted rider confirm.
            </Text>
          </View>
        )}

        {/* Route Summary Card */}
        <View className="bg-[#0C1424] rounded-3xl p-4 border border-white/[0.09] shadow-xl mb-4 gap-2.5">
          <View className="bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] flex-row items-center gap-3">
            <PinIcon size={16} color="#00E5FF" />
            <View className="flex-1 min-w-0">
              <Text className="text-slate-400 text-[10px] uppercase font-bold">Pickup</Text>
              <Text className="text-white text-sm font-extrabold mt-0.5">
                {locationLabel(origin || activeRequest?.origin || request?.origin) || 'Pickup'}
              </Text>
            </View>
          </View>

          <View className="bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] flex-row items-center gap-3">
            <FlagIcon size={16} color="#FF5E36" />
            <View className="flex-1 min-w-0">
              <Text className="text-slate-400 text-[10px] uppercase font-bold">Destination</Text>
              <Text className="text-white text-sm font-extrabold mt-0.5">
                {destination || activeRequest?.destination || request?.destination || 'Destination'}
              </Text>
            </View>
          </View>

          <View className="bg-[#121D33] rounded-2xl p-3.5 border border-white/[0.07] flex-row items-center gap-3">
            <ClockIcon size={16} color="#94A3B8" />
            <View className="flex-1 min-w-0">
              <Text className="text-slate-400 text-[10px] uppercase font-bold">Departure</Text>
              <Text className="text-white text-sm font-extrabold mt-0.5">
                {formatDateTimeDisplay(time || activeRequest?.time || request?.time || '7:30 PM')}
              </Text>
            </View>
          </View>
        </View>

        {/* Status Banner */}
        <View className="bg-[#00E5FF]/[0.08] border border-[#00E5FF]/25 rounded-2xl p-4 mb-5">
          <Text className="text-[#00E5FF] text-xs font-extrabold">{status}</Text>
          <Text className="text-slate-300 text-xs mt-1 leading-4">
            {isGroupMatch
              ? (activeRequest?.status === 'matched' ? 'All riders confirmed. Pickup order updates as riders share live GPS.' : 'Confirm your spot below to activate live GPS sharing.')
              : 'Confirm your ride and coordinate pickup timing in chat.'}
          </Text>
          {liveLocationState?.pickupSummary ? (
            <Text className="text-slate-200 text-xs mt-1.5 font-semibold">{liveLocationState.pickupSummary}</Text>
          ) : null}
          {counterParty ? (
            <Text className="text-slate-200 text-xs mt-1.5 font-semibold">
              Matched with {counterParty.name || counterParty.user_name || 'another rider'}
            </Text>
          ) : null}
        </View>

        {isGroupMatch ? (
          <TouchableOpacity
            className={`py-4 rounded-2xl items-center mb-3 flex-row justify-center gap-2 ${
              groupConfirmed || groupConfirming || activeRequest?.status === 'matched'
                ? 'bg-emerald-400/20 border border-emerald-400/35'
                : 'bg-[#00E5FF]'
            }`}
            onPress={handleConfirmGroup}
            disabled={groupConfirmed || groupConfirming || activeRequest?.status === 'matched'}
          >
            <CheckIcon size={17} color={groupConfirmed || activeRequest?.status === 'matched' ? '#34D399' : '#060B14'} />
            <Text className={`font-extrabold text-sm tracking-wide ${
              groupConfirmed || activeRequest?.status === 'matched' ? 'text-emerald-300' : 'text-[#060B14]'
            }`}>
              {groupConfirmed || activeRequest?.status === 'matched' ? 'Group Confirmed' : groupConfirming ? 'Confirming...' : 'Confirm Group'}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            className={`py-4 rounded-2xl items-center mb-3 flex-row justify-center gap-2 ${
              !currentMatch?.id || confirming ? 'bg-[#00E5FF]/35' : 'bg-[#00E5FF]'
            }`}
            onPress={handleConfirmRide}
            disabled={!currentMatch?.id || confirming}
          >
            <CheckIcon size={17} color="#060B14" />
            <Text className="text-[#060B14] font-extrabold text-sm tracking-wide">
              {confirming ? 'Confirming...' : currentMatch?.id ? 'Confirm Ride' : 'Waiting for Match...'}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          className={`border border-white/[0.12] bg-[#121D33] py-3.5 rounded-2xl items-center flex-row justify-center gap-2 ${(isGroupMatch ? groupRequestId : currentMatch?.id) ? 'active:bg-white/[0.08]' : 'opacity-45'}`}
          onPress={() => navigation.navigate('Chat', isGroupMatch
            ? { rideRequestId: groupRequestId, matchId: currentMatch?.id, request: activeRequest }
            : { matchId: currentMatch?.id, request: activeRequest, counterParty })}
          disabled={isGroupMatch ? !groupRequestId : !currentMatch?.id}
        >
          <ChatIcon size={16} color="#00E5FF" />
          <Text className="text-white font-extrabold text-sm">{isGroupMatch ? 'Open Group Chat' : 'Open Chat'}</Text>
          <ChatUnreadBadge roomId={chatRoomId} />
        </TouchableOpacity>

        {confirmationNote ? (
          <View className="mt-3 bg-[#0C1424] border border-white/[0.08] rounded-2xl px-4 py-3">
            <Text className="text-slate-300 text-xs leading-4">{confirmationNote}</Text>
          </View>
        ) : null}

      </View>
    </ScreenLayout>
  );
}
