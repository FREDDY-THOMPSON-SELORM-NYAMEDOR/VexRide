import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ActivityIndicator } from 'react-native';
import { postJson } from '../services/api';
import ScreenLayout from '../components/ScreenLayout';
import { getStoredUser } from '../services/user';
import { PinIcon, CalendarIcon, ClockIcon, WalletIcon, UsersIcon, ZapIcon, InfoIcon, ChevronRightIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';
import { getSilentCurrentProximity } from '../services/currentLocation';
import LocationPickerMap from '../components/LocationPickerMap';
import DateTimePickerModal from '../components/DateTimePickerModal';
import {
  createSearchSessionToken,
  resolvePlaceBestEffort,
  retrieveSpecificPlace,
  reverseSpecificPlace,
  searchSpecificPlaces
} from '../services/places';
import {
  compareDateKeys,
  formatDateKey,
  formatDisplayDate,
  getDefaultGroupSchedule,
  joinLocalDateTime,
  splitLocalDateTime
} from '../utils/dateTime';

export default function CreateGroupScreen({ navigation, route }) {
  const [location, setLocation] = useState('');
  const [origin, setOrigin] = useState('');
  const [schedule, setSchedule] = useState(() => getDefaultGroupSchedule());
  const { scheduleDate, time, joinDeadline } = schedule;
  const [budget, setBudget] = useState('40');
  const [maxMembers, setMaxMembers] = useState('4');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [locationPickerField, setLocationPickerField] = useState(null);
  const [locationLookupLoading, setLocationLookupLoading] = useState(false);
  const [locationValues, setLocationValues] = useState({ destination: null, origin: null });
  const [activeLocationField, setActiveLocationField] = useState(null);
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [locationSearchLoading, setLocationSearchLoading] = useState(false);
  const [pickerState, setPickerState] = useState(null);
  const [userProximity, setUserProximity] = useState(null);
  const placeSessionTokenRef = useRef(createSearchSessionToken());

  const todayKey = formatDateKey(new Date());
  const deadlineParts = splitLocalDateTime(joinDeadline, scheduleDate, '6:00 PM');

  useEffect(() => {
    let active = true;
    getStoredUser().then((user) => {
      if (active) setCurrentUser(user);
    });
    getSilentCurrentProximity().then((coords) => {
      if (active && coords) setUserProximity(coords);
    });
    return () => { active = false; };
  }, []);

  function openPicker(field, mode, initialTab = 'date') {
    setPickerState({ field, mode, initialTab });
  }

  function closePicker() {
    setPickerState(null);
  }

  function handlePickerConfirm({ date, time: pickedTime }) {
    if (!pickerState) return;
    const { field } = pickerState;

    setSchedule((previous) => {
      if (field === 'scheduleDate') {
        const prevDeadline = splitLocalDateTime(previous.joinDeadline, date, '6:00 PM');
        const nextDeadlineDate = compareDateKeys(prevDeadline.date, date) > 0 ? date : prevDeadline.date;
        return {
          ...previous,
          scheduleDate: date,
          joinDeadline: joinLocalDateTime(nextDeadlineDate, prevDeadline.time)
        };
      }
      if (field === 'time') {
        return { ...previous, time: pickedTime };
      }
      if (field === 'joinDeadline') {
        return { ...previous, joinDeadline: joinLocalDateTime(date, pickedTime) };
      }
      return previous;
    });

    setMessage('');
    setPickerState(null);
  }

  const activeLocationValue = activeLocationField === 'destination' ? location : origin;

  useEffect(() => {
    if (!activeLocationField || activeLocationValue.trim().length < 2) {
      setLocationSuggestions([]);
      setLocationSearchLoading(false);
      return undefined;
    }

    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    setLocationSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const proximity = locationValues.origin || locationValues.destination || userProximity;
        const suggestions = await searchSpecificPlaces(activeLocationValue.trim(), {
          proximity,
          sessionToken: placeSessionTokenRef.current,
          signal: controller?.signal
        });
        if (active) setLocationSuggestions(suggestions);
      } catch (error) {
        if (error?.name === 'AbortError') return;
        if (active) setLocationSuggestions([]);
        logError('Search group locations', error);
      } finally {
        if (active) setLocationSearchLoading(false);
      }
    }, 260);

    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [activeLocationField, activeLocationValue, locationValues.origin, locationValues.destination, userProximity]);

  function updateLocationText(field, value) {
    setLocationValues((previous) => ({ ...previous, [field]: null }));
    if (field === 'destination') setLocation(value);
    if (field === 'origin') setOrigin(value);
    setActiveLocationField(field);
  }

  async function selectLocation(place) {
    const field = activeLocationField;
    setActiveLocationField(null);
    setLocationSuggestions([]);
    setLocationSearchLoading(false);

    try {
      const resolved = await retrieveSpecificPlace(place, {
        sessionToken: placeSessionTokenRef.current
      });
      placeSessionTokenRef.current = createSearchSessionToken();
      const finalPlace = resolved || place;
      const finalLabel = finalPlace.label || finalPlace.title;

      if (Number.isFinite(Number(finalPlace.latitude)) && Number.isFinite(Number(finalPlace.longitude))) {
        setLocationValues((previous) => ({
          ...previous,
          [field]: {
            label: finalLabel,
            subtitle: finalPlace.subtitle,
            latitude: Number(finalPlace.latitude),
            longitude: Number(finalPlace.longitude)
          }
        }));
      }
      if (field === 'destination') setLocation(finalLabel);
      if (field === 'origin') setOrigin(finalLabel);
    } catch (error) {
      logError('Resolve group location', error);
      if (field === 'destination') setLocation(place.label || place.title);
      if (field === 'origin') setOrigin(place.label || place.title);
    }
  }

  function handleMapPlaceSelect(place) {
    const field = locationPickerField;
    const label = place.label || place.title;
    setLocationValues((previous) => ({
      ...previous,
      [field]: {
        latitude: place.latitude,
        longitude: place.longitude,
        label,
        subtitle: place.subtitle
      }
    }));
    if (field === 'destination') setLocation(label);
    if (field === 'origin') setOrigin(label);
  }

  async function handleMapLocationSelect(coordinate) {
    const field = locationPickerField;
    const fallbackLabel = `Pinned location (${coordinate.latitude.toFixed(5)}, ${coordinate.longitude.toFixed(5)})`;
    setLocationLookupLoading(true);
    try {
      const resolved = await reverseSpecificPlace(coordinate.latitude, coordinate.longitude);
      const label = resolved?.label || fallbackLabel;
      setLocationValues((previous) => ({ ...previous, [field]: { ...coordinate, ...resolved, label } }));
      if (field === 'destination') setLocation(label);
      if (field === 'origin') setOrigin(label);
    } catch (error) {
      logError('Identify group map location', error);
      setLocationValues((previous) => ({ ...previous, [field]: { ...coordinate, label: fallbackLabel } }));
      if (field === 'destination') setLocation(fallbackLabel);
      if (field === 'origin') setOrigin(fallbackLabel);
    } finally {
      setLocationLookupLoading(false);
    }
  }

  async function handleCreate() {
    if (submitting) return;
    if (!currentUser?.id) {
      setMessage('Please sign in before creating a group ride.');
      return;
    }
    if (!location.trim() || !origin.trim()) {
      setMessage('Add both your pickup and destination to continue.');
      return;
    }
    const parsedBudget = Number(budget);
    const parsedMaxMembers = Number(maxMembers);
    if (!Number.isFinite(parsedBudget) || parsedBudget <= 0) {
      setMessage('Enter a valid total group budget greater than 0.');
      return;
    }
    if (!Number.isInteger(parsedMaxMembers) || parsedMaxMembers < 2) {
      setMessage('Maximum members must be a whole number of at least 2.');
      return;
    }
    const parsedDeadline = new Date(joinDeadline);
    const scheduleEnd = new Date(`${scheduleDate}T23:59:59`);
    if (Number.isNaN(parsedDeadline.getTime()) || parsedDeadline.getTime() > scheduleEnd.getTime()) {
      setMessage('Join deadline must be on or before the schedule date.');
      return;
    }
    if (parsedDeadline.getTime() <= Date.now()) {
      setMessage('Join deadline must be in the future so riders can join.');
      return;
    }

    try {
      setSubmitting(true);
      setMessage('');
      const resolvedOrigin = await resolvePlaceBestEffort(origin.trim(), locationValues.origin, {
        proximity: userProximity,
        sessionToken: placeSessionTokenRef.current
      });
      const resolvedDestination = await resolvePlaceBestEffort(location.trim(), locationValues.destination, {
        proximity: resolvedOrigin || userProximity,
        sessionToken: placeSessionTokenRef.current
      });
      placeSessionTokenRef.current = createSearchSessionToken();
      await postJson('/createGroup', {
        location: location.trim(), origin: origin.trim(), scheduleDate: scheduleDate.trim(),
        budget: parsedBudget, maxMembers: parsedMaxMembers, time: time.trim(),
        joinDeadline: joinDeadline.trim(), split_rules: 'Even split', userId: currentUser.id,
        originLatitude: resolvedOrigin?.latitude,
        originLongitude: resolvedOrigin?.longitude,
        destinationLatitude: resolvedDestination?.latitude,
        destinationLongitude: resolvedDestination?.longitude
      });
      navigation.navigate('BrowseGroups');
    } catch (error) {
      logError('Create group', error);
      setMessage(friendlyError(error, 'Could not create the group. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const perRiderShare = Math.max(1, Math.round(Number(budget || 0) / Math.max(1, Number(maxMembers || 1))));

  const activePickerConfig = pickerState ? {
    scheduleDate: {
      title: 'Schedule date',
      subtitle: 'Pick the day your crew will travel',
      dateValue: scheduleDate,
      timeValue: time,
      minDate: todayKey,
      maxDate: undefined
    },
    time: {
      title: 'Departure time',
      subtitle: 'When will your crew leave?',
      dateValue: scheduleDate,
      timeValue: time,
      minDate: todayKey,
      maxDate: undefined
    },
    joinDeadline: {
      title: 'Join deadline',
      subtitle: `Last chance to join (on or before ${formatDisplayDate(scheduleDate)})`,
      dateValue: deadlineParts.date,
      timeValue: deadlineParts.time,
      minDate: todayKey,
      maxDate: scheduleDate
    }
  }[pickerState.field] : null;

  function renderSuggestions(field) {
    if (activeLocationField !== field || (!locationSearchLoading && locationSuggestions.length === 0)) {
      return null;
    }
    return (
      <View className="mt-2.5 border-t border-white/[0.08] pt-1">
        {locationSearchLoading && locationSuggestions.length === 0 ? (
          <View className="flex-row items-center gap-2 py-2.5">
            <ActivityIndicator size="small" color="#00E5FF" />
            <Text className="text-slate-400 text-xs font-medium">Finding specific landmarks & streets...</Text>
          </View>
        ) : null}
        {locationSuggestions.map((place, index) => (
          <TouchableOpacity
            key={place.id}
            className={`py-2.5 flex-row items-start gap-2.5 active:bg-white/[0.04] rounded-xl px-1 ${
              index > 0 ? 'border-t border-white/[0.06]' : ''
            }`}
            onPress={() => selectLocation(place)}
          >
            <View className="mt-0.5">
              <PinIcon size={13} color={field === 'origin' ? '#00E5FF' : '#FF5E36'} />
            </View>
            <View className="flex-1 min-w-0">
              <View className="flex-row items-center gap-1.5">
                <Text className="text-white text-xs font-bold flex-1" numberOfLines={1}>
                  {place.title || place.label}
                </Text>
                {place.category ? (
                  <View className="bg-[#00E5FF]/15 px-1.5 py-0.5 rounded-md">
                    <Text className="text-[#00E5FF] text-[9px] font-extrabold">{place.category}</Text>
                  </View>
                ) : null}
              </View>
              {place.subtitle ? (
                <Text className="text-slate-400 text-[10px] mt-0.5 leading-4" numberOfLines={2}>
                  {place.subtitle}
                </Text>
              ) : null}
            </View>
          </TouchableOpacity>
        ))}
      </View>
    );
  }

  return (
    <ScreenLayout navigation={navigation} route={route}>
      <View className="w-full max-w-lg self-center py-1">

        {/* Page Title */}
        <View className="mb-5 px-0.5">
          <Text className="text-2xl font-extrabold text-white tracking-tight">Plan a group ride</Text>
          <Text className="text-slate-400 text-xs mt-1 leading-5">
            Set the route, schedule, and fare split for riders joining your crew.
          </Text>
        </View>

        {/* Route Section */}
        <View className="bg-[#0C1424] rounded-3xl p-4 md:p-5 border border-white/[0.09] shadow-xl mb-4">
          <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-3">Route</Text>

          {/* Starting Point */}
          <View className="flex-row items-stretch gap-3">
            <View className="items-center pt-4">
              <View className="w-3.5 h-3.5 rounded-full bg-[#00E5FF]/20 border-2 border-[#00E5FF] items-center justify-center">
                <View className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]" />
              </View>
              <View className="w-0.5 flex-1 bg-white/[0.14] my-1.5" />
            </View>
            <View className="flex-1 min-w-0 bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10] mb-3">
              <Text className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Starting Point</Text>
              <TextInput
                className="text-white font-bold text-sm p-0 pt-1"
                placeholder="e.g. Madina Zongo Junction, Legon Gate..."
                placeholderTextColor="#64748B"
                value={origin}
                onChangeText={(text) => updateLocationText('origin', text)}
                onFocus={() => setActiveLocationField('origin')}
              />
              {renderSuggestions('origin')}
              <TouchableOpacity
                className="mt-2 self-start px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08]"
                onPress={() => setLocationPickerField('origin')}
              >
                <Text className="text-slate-300 text-[10px] font-bold">Pin on map</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Destination */}
          <View className="flex-row items-stretch gap-3">
            <View className="items-center pt-4">
              <View className="w-3.5 h-3.5 rounded-full bg-[#FF5E36]/20 border-2 border-[#FF5E36] items-center justify-center">
                <View className="w-1.5 h-1.5 rounded-full bg-[#FF5E36]" />
              </View>
            </View>
            <View className="flex-1 min-w-0 bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10]">
              <Text className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Destination</Text>
              <TextInput
                className="text-white font-bold text-sm p-0 pt-1"
                placeholder="e.g. Aqua Safari Resort, Accra Mall..."
                placeholderTextColor="#64748B"
                value={location}
                onChangeText={(text) => updateLocationText('destination', text)}
                onFocus={() => setActiveLocationField('destination')}
              />
              {renderSuggestions('destination')}
              <TouchableOpacity
                className="mt-2 self-start px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08]"
                onPress={() => setLocationPickerField('destination')}
              >
                <Text className="text-slate-300 text-[10px] font-bold">Pin on map</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Schedule & Cutoff Section */}
        <View className="bg-[#0C1424] rounded-3xl p-4 md:p-5 border border-white/[0.09] shadow-xl mb-4">
          <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-3">Trip Schedule</Text>
          <View className="flex-row gap-2.5 mb-4">
            <TouchableOpacity
              className="flex-[1.3] bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10] flex-row items-center gap-2.5 active:border-[#00E5FF]"
              onPress={() => openPicker('scheduleDate', 'date', 'date')}
              accessibilityRole="button"
              accessibilityLabel="Choose schedule date"
            >
              <View className="w-8 h-8 rounded-xl bg-[#00E5FF]/10 items-center justify-center">
                <CalendarIcon size={15} color="#00E5FF" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Date</Text>
                <Text className="text-white font-extrabold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {formatDisplayDate(scheduleDate)}
                </Text>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-1 bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10] flex-row items-center gap-2.5 active:border-[#00E5FF]"
              onPress={() => openPicker('time', 'time', 'time')}
              accessibilityRole="button"
              accessibilityLabel="Choose departure time"
            >
              <View className="w-8 h-8 rounded-xl bg-[#00E5FF]/10 items-center justify-center">
                <ClockIcon size={15} color="#00E5FF" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Time</Text>
                <Text className="text-white font-extrabold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {time}
                </Text>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>

          <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-3">Join Cutoff</Text>
          <View className="flex-row gap-2.5">
            <TouchableOpacity
              className="flex-[1.3] bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10] flex-row items-center gap-2.5 active:border-[#FF5E36]"
              onPress={() => openPicker('joinDeadline', 'datetime', 'date')}
              accessibilityRole="button"
              accessibilityLabel="Choose join deadline date"
            >
              <View className="w-8 h-8 rounded-xl bg-[#FF5E36]/12 items-center justify-center">
                <CalendarIcon size={15} color="#FF5E36" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Cutoff Date</Text>
                <Text className="text-white font-extrabold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {formatDisplayDate(deadlineParts.date)}
                </Text>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-1 bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10] flex-row items-center gap-2.5 active:border-[#FF5E36]"
              onPress={() => openPicker('joinDeadline', 'datetime', 'time')}
              accessibilityRole="button"
              accessibilityLabel="Choose join deadline time"
            >
              <View className="w-8 h-8 rounded-xl bg-[#FF5E36]/12 items-center justify-center">
                <ClockIcon size={15} color="#FF5E36" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Cutoff Time</Text>
                <Text className="text-white font-extrabold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {deadlineParts.time}
                </Text>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Budget & Crew Size Section */}
        <View className="bg-[#0C1424] rounded-3xl p-4 md:p-5 border border-white/[0.09] shadow-xl mb-5">
          <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-3">Fare & Seats</Text>
          <View className="flex-row gap-3 mb-4">
            <View className="flex-1">
              <Text className="text-slate-300 text-xs font-bold mb-1.5">Total Fare (GHS)</Text>
              <View className="bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10] flex-row items-center gap-2">
                <WalletIcon size={15} color="#00E5FF" />
                <TextInput
                  className="flex-1 text-white font-extrabold text-sm p-0"
                  placeholder="40"
                  placeholderTextColor="#64748B"
                  value={budget}
                  onChangeText={setBudget}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View className="flex-1">
              <Text className="text-slate-300 text-xs font-bold mb-1.5">Max Riders</Text>
              <View className="bg-[#121D33] rounded-2xl px-3.5 py-3 border border-white/[0.10] flex-row items-center gap-2">
                <UsersIcon size={15} color="#00E5FF" />
                <TextInput
                  className="flex-1 text-white font-extrabold text-sm p-0"
                  placeholder="4"
                  placeholderTextColor="#64748B"
                  value={maxMembers}
                  onChangeText={setMaxMembers}
                  keyboardType="numeric"
                />
              </View>
            </View>
          </View>

          {/* Live Split Summary */}
          <View className="bg-[#00E5FF]/[0.09] border border-[#00E5FF]/25 px-4 py-3 rounded-2xl flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-2 flex-1">
              <InfoIcon size={15} color="#00E5FF" />
              <Text className="text-slate-300 text-xs font-semibold">Even split per rider</Text>
            </View>
            <Text className="text-[#00E5FF] text-base font-black">GHS {perRiderShare}</Text>
          </View>
        </View>

        <Modal visible={Boolean(locationPickerField)} transparent animationType="fade" onRequestClose={() => setLocationPickerField(null)}>
          <View className="flex-1 bg-black/80 items-center justify-center px-4">
            <View className="w-full max-w-lg bg-[#0C1424] border border-white/[0.12] rounded-3xl p-5 shadow-2xl">
              <Text className="text-white text-lg font-extrabold mb-0.5">
                Set {locationPickerField === 'origin' ? 'starting point' : 'destination'}
              </Text>
              <Text className="text-slate-400 text-xs mb-3.5">
                Search a landmark or tap anywhere on the map to pin the exact meeting point.
              </Text>
              <LocationPickerMap
                value={locationValues[locationPickerField]}
                proximity={locationValues.origin || locationValues.destination || userProximity}
                onSelect={handleMapLocationSelect}
                onSelectPlace={handleMapPlaceSelect}
              />
              {locationLookupLoading ? (
                <Text className="text-[#00E5FF] text-xs font-bold text-center mt-3">Identifying exact street...</Text>
              ) : null}
              <View className="flex-row gap-3 mt-4">
                <TouchableOpacity
                  className="flex-1 py-3.5 rounded-2xl bg-[#121D33] border border-white/[0.10] items-center"
                  onPress={() => setLocationPickerField(null)}
                >
                  <Text className="text-slate-200 font-bold text-sm">Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  className="flex-1 py-3.5 rounded-2xl bg-[#FF5E36] items-center"
                  onPress={() => setLocationPickerField(null)}
                  disabled={locationLookupLoading}
                >
                  <Text className="text-white font-extrabold text-sm">Confirm location</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        <DateTimePickerModal
          visible={Boolean(pickerState)}
          mode={pickerState?.mode || 'date'}
          initialTab={pickerState?.initialTab || 'date'}
          title={activePickerConfig?.title}
          subtitle={activePickerConfig?.subtitle}
          dateValue={activePickerConfig?.dateValue}
          timeValue={activePickerConfig?.timeValue}
          minDate={activePickerConfig?.minDate}
          maxDate={activePickerConfig?.maxDate}
          onCancel={closePicker}
          onConfirm={handlePickerConfirm}
        />

        {message ? (
          <View className="bg-[#FF5E36]/15 border border-[#FF5E36]/35 p-3.5 rounded-2xl mb-4">
            <Text className="text-[#FF9B83] text-xs font-semibold text-center">{message}</Text>
          </View>
        ) : null}

        {/* Create Button */}
        <TouchableOpacity
          className={`py-4 rounded-2xl items-center shadow-xl flex-row justify-center gap-2 ${
            submitting ? 'bg-[#FF5E36]/50' : 'bg-[#FF5E36] active:opacity-90'
          }`}
          onPress={handleCreate}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <>
              <ZapIcon size={17} color="#ffffff" />
              <Text className="text-white font-extrabold text-base tracking-wide">Publish Group Crew</Text>
            </>
          )}
        </TouchableOpacity>

      </View>
    </ScreenLayout>
  );
}
