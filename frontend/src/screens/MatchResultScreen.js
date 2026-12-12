import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { getJson, postJson } from '../services/api';
import { onSocket } from '../services/socket';
import ScreenLayout from '../components/ScreenLayout';
import LiveLocationMap from '../components/LiveLocationMap';
import { ZapIcon, PinIcon, FlagIcon, ClockIcon, ChatIcon, CheckIcon } from '../components/Icons';
import { getStoredUser } from '../services/user';
import { clearSearchSession } from '../services/searchSession';
import ChatUnreadBadge from '../components/ChatUnreadBadge';
import { getChatRoomId } from '../services/chatBadge';
import { friendlyError, logError } from '../services/errorHandling';
import { showAlert } from '../services/alert';
import { startLiveLocationTracking } from '../services/liveLocation';
import { formatDateTimeDisplay } from '../utils/dateTime';

const heroImage = require('../../assets/images/vex_map_bg_1784946439656.jpg');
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
      try { const result = await getJson(`/match/${currentMatch.id}/live`); if (result.liveLocationState) setCurrentMatch(prev => ({ ...prev, liveLocationState: result.liveLocationState })); }
      catch (e) { logError('Load match location', e); }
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
        setConfirmationNote('Both riders confirmed. You can keep chatting and coordinate externally.');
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

  return (
    <ScreenLayout navigation={navigation} route={route} bgImage={heroImage}>
      <View className="w-full max-w-md self-center py-2">

        {/* Screen Title */}
        <View className="flex-row items-center justify-between mb-4">
          <View className="flex-row items-center gap-2.5">
            <View className="w-9 h-9 rounded-2xl bg-[#00f2fe]/20 border border-[#00f2fe]/40 items-center justify-center">
              <ZapIcon size={18} color="#00f2fe" />
            </View>
            <Text className="text-xl font-black text-white">{isGroupMatch ? 'Group Ride' : 'Ride Details'}</Text>
          </View>
            <View className="bg-[#00f2fe]/10 border border-[#00f2fe]/30 px-3 py-1 rounded-full">
            <Text className="text-[#00f2fe] font-bold text-[10px] uppercase">
              {isGroupMatch ? `Group #${groupRequestId}` : currentMatch ? `Match #${currentMatch.id}` : 'No match selected'}
            </Text>
          </View>
        </View>

        {(!isGroupMatch || activeRequest?.status === 'matched') ? (
          <View className="mb-4 rounded-3xl overflow-hidden border border-[#00f2fe]/30 shadow-2xl bg-[#0b172a]">
            <LiveLocationMap liveLocationState={liveLocationState} title={isGroupMatch ? 'Confirmed group locations' : 'Your live match map'} height={220} />
          </View>
        ) : (
          <View className="mb-4 rounded-3xl border border-[#00f2fe]/30 bg-[#0b172a]/95 p-5">
            <Text className="text-[#00f2fe] text-xs font-black uppercase tracking-widest">Group confirmation</Text>
            <Text className="text-white text-base font-black mt-2">Waiting for every accepted rider</Text>
            <Text className="text-[#8eb4c6] text-xs leading-5 mt-2">The group becomes a confirmed match only after the originator and all accepted riders confirm.</Text>
          </View>
        )}

        {/* Route Summary Cards */}
        <View className="bg-[#0b172a]/95 rounded-3xl p-5 border border-[#00f2fe]/20 shadow-xl mb-4">
          <View className="bg-white/[0.04] rounded-2xl p-3.5 mb-2.5 border border-white/[0.08] flex-row items-center gap-3">
            <PinIcon size={18} color="#00f2fe" />
            <View className="flex-1 min-w-0">
              <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Pick-up Origin</Text>
              <Text className="text-white text-sm font-extrabold">{locationLabel(origin || activeRequest?.origin || request?.origin) || 'Downtown'}</Text>
            </View>
          </View>

          <View className="bg-white/[0.04] rounded-2xl p-3.5 mb-2.5 border border-white/[0.08] flex-row items-center gap-3">
            <FlagIcon size={18} color="#ff5e36" />
            <View className="flex-1 min-w-0">
              <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Drop-off Destination</Text>
              <Text className="text-white text-sm font-extrabold">{destination || activeRequest?.destination || request?.destination || 'Airport'}</Text>
            </View>
          </View>

          <View className="bg-white/[0.04] rounded-2xl p-3.5 border border-white/[0.08] flex-row items-center gap-3">
            <ClockIcon size={18} color="#8eb4c6" />
            <View className="flex-1 min-w-0">
              <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Departure Time</Text>
              <Text className="text-white text-sm font-extrabold">{formatDateTimeDisplay(time || activeRequest?.time || request?.time || '7:30 PM')}</Text>
            </View>
          </View>
        </View>

        {/* Live Status Info Banner */}
        <View className="bg-[#00f2fe]/10 border border-[#00f2fe]/30 rounded-2xl p-3.5 mb-5 items-center">
          <Text className="text-[#00f2fe] text-xs font-black tracking-wide text-center">{status}</Text>
          <Text className="text-[#ccebf5] text-xs text-center mt-1 leading-4">
            {isGroupMatch
              ? (activeRequest?.status === 'matched' ? 'All riders confirmed. Ride locations and pickup order update as riders share GPS.' : 'The ride owner has closed the search. Every rider must confirm before tracking starts.')
              : 'Ride requests stay open for discovery. Riders connect by sending and accepting requests.'}
          </Text>
          {liveLocationState?.pickupSummary ? (
            <Text className="text-[#ccebf5] text-xs text-center mt-1 leading-4">{liveLocationState.pickupSummary}</Text>
          ) : null}
          {counterParty ? (
            <Text className="text-[#ccebf5] text-xs text-center mt-1 leading-4">
              Matched with {counterParty.name || counterParty.user_name || 'another rider'} 
            </Text>
          ) : null}
        </View>

        {isGroupMatch ? (
          <TouchableOpacity
            className={`py-4 rounded-2xl items-center shadow-xl mb-3 flex-row justify-center gap-2 ${groupConfirmed || groupConfirming ? 'bg-[#7ee787]/40 border border-[#7ee787]/40' : 'bg-[#00f2fe] border border-[#00f2fe]/60'}`}
            onPress={handleConfirmGroup}
            disabled={groupConfirmed || groupConfirming || activeRequest?.status === 'matched'}
          >
            <CheckIcon size={18} color="#050c1a" />
            <Text className="text-[#050c1a] font-black text-base tracking-wide">
              {groupConfirmed || activeRequest?.status === 'matched' ? 'Group Confirmed' : groupConfirming ? 'Confirming...' : 'Confirm Group'}
            </Text>
          </TouchableOpacity>
        ) : <TouchableOpacity
          className={`py-4 rounded-2xl items-center shadow-xl mb-3 flex-row justify-center gap-2 ${
            !currentMatch?.id || confirming ? 'bg-[#00f2fe]/40 border border-[#00f2fe]/30' : 'bg-[#00f2fe] border border-[#00f2fe]/60 active:scale-98'
          }`}
          onPress={handleConfirmRide}
          disabled={!currentMatch?.id || confirming}
        >
          <CheckIcon size={18} color="#050c1a" />
          <Text className="text-[#050c1a] font-black text-base tracking-wide">
            {confirming ? 'Confirming...' : currentMatch?.id ? 'Confirm Ride' : 'Waiting for Match...'}
          </Text>
        </TouchableOpacity>}

        <TouchableOpacity
          className={`border border-[#00f2fe]/50 bg-[#00f2fe]/10 py-3.5 rounded-2xl items-center flex-row justify-center gap-2 shadow-md ${(isGroupMatch ? groupRequestId : currentMatch?.id) ? 'active:bg-[#00f2fe]/20' : 'opacity-50'}`}
          onPress={() => navigation.navigate('Chat', isGroupMatch
            ? { rideRequestId: groupRequestId, matchId: currentMatch?.id, request: activeRequest }
            : { matchId: currentMatch?.id, request: activeRequest, counterParty })}
          disabled={isGroupMatch ? !groupRequestId : !currentMatch?.id}
        >
          <ChatIcon size={16} color="#00f2fe" />
          <Text className="text-[#00f2fe] font-extrabold text-sm">{isGroupMatch ? 'Open Group Chat' : 'Open Chat'}</Text>
          <ChatUnreadBadge roomId={chatRoomId} />
        </TouchableOpacity>

        {confirmationNote ? (
          <View className="mt-3 bg-[#050e1d] border border-white/[0.08] rounded-2xl px-4 py-3">
            <Text className="text-[#8eb4c6] text-xs leading-4">{confirmationNote}</Text>
          </View>
        ) : null}

      </View>
    </ScreenLayout>
  );
}