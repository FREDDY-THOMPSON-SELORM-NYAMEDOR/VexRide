import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Modal, ActivityIndicator } from 'react-native';
import { postJson } from '../services/api';
import ScreenLayout from '../components/ScreenLayout';
import { getStoredUser } from '../services/user';
import { GroupsIcon, PinIcon, FlagIcon, CalendarIcon, ClockIcon, WalletIcon, UsersIcon, ZapIcon, InfoIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';
import LocationPickerMap from '../components/LocationPickerMap';
import DateTimePickerModal from '../components/DateTimePickerModal';
import {
  createSearchSessionToken,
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

const heroImage = require('../../assets/images/vex_groups_bg_1784946398517.jpg');

export default function CreateGroupScreen({ navigation, route }) {
  const [location, setLocation] = useState('Aqua Safari');
  const [origin, setOrigin] = useState('Madina');
  const [schedule, setSchedule] = useState(() => getDefaultGroupSchedule());
  const { scheduleDate, time, joinDeadline } = schedule;
  const [budget, setBudget] = useState('30');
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
  const placeSessionTokenRef = useRef(createSearchSessionToken());

  const todayKey = formatDateKey(new Date());
  const deadlineParts = splitLocalDateTime(joinDeadline, scheduleDate, '6:00 PM');

  useEffect(() => { (async () => setCurrentUser(await getStoredUser()))() }, []);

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
        const proximity = locationValues.origin || locationValues.destination;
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
  }, [activeLocationField, activeLocationValue, locationValues.origin, locationValues.destination]);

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
      setMessage('Add both your destination and pickup location to continue.');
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
      setMessage('Creating group...');
      await postJson('/createGroup', {
        location: location.trim(), origin: origin.trim(), scheduleDate: scheduleDate.trim(),
        budget: parsedBudget, maxMembers: parsedMaxMembers, time: time.trim(),
        joinDeadline: joinDeadline.trim(), split_rules: 'Even split', userId: currentUser.id,
        originLatitude: locationValues.origin?.latitude,
        originLongitude: locationValues.origin?.longitude,
        destinationLatitude: locationValues.destination?.latitude,
        destinationLongitude: locationValues.destination?.longitude
      });
      setMessage('');
      navigation.navigate('BrowseGroups');
    } catch (error) {
      logError('Create group', error);
      setMessage(friendlyError(error, 'Could not create the group. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const numericFields = [
    ['Total Group Budget (GHS)', budget, setBudget, 'Total budget', WalletIcon],
    ['Maximum Members', maxMembers, setMaxMembers, 'Max riders allowed', UsersIcon],
  ];

  const activePickerConfig = pickerState ? {
    scheduleDate: {
      title: 'Schedule date',
      subtitle: 'Pick the day your group will travel',
      dateValue: scheduleDate,
      timeValue: time,
      minDate: todayKey,
      maxDate: undefined
    },
    time: {
      title: 'Departure time',
      subtitle: 'When will your group leave?',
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

  return (
    <ScreenLayout navigation={navigation} route={route} bgImage={heroImage}>
      <View className="w-full max-w-lg self-center bg-[#0b172a]/95 rounded-3xl p-5 md:p-6 border border-[#00f2fe]/30 shadow-2xl backdrop-blur-xl py-2">

        {/* Form Title */}
        <View className="flex-row items-center gap-3 mb-4">
          <View className="w-10 h-10 rounded-2xl bg-[#ff5e36]/20 border border-[#ff5e36]/40 items-center justify-center flex-shrink-0">
            <GroupsIcon size={20} color="#ff5e36" />
          </View>
          <View className="flex-1 min-w-0">
            <Text className="text-xl font-black text-white">Plan a group ride</Text>
            <Text className="text-[#8eb4c6] text-xs">Add your route and invite other riders.</Text>
          </View>
        </View>

        {/* Route selectors */}
        {[
          ['Where are you going?', location, 'destination', PinIcon],
          ['Where will you start?', origin, 'origin', FlagIcon],
        ].map(([label, value, field, FieldIcon]) => (
          <View key={label} className="mb-4">
            <Text className="text-[#c9e5f4] text-xs font-extrabold mb-1.5">{label}</Text>
            <View className="bg-white/[0.06] rounded-2xl px-4 py-3.5 border border-white/[0.12] flex-row items-start gap-2.5">
              <FieldIcon size={16} color="#8eb4c6" />
              <View className="flex-1 min-w-0">
                <TextInput
                  className="text-white font-bold text-sm p-0"
                  placeholder="Search for a place"
                  placeholderTextColor="#688ca0"
                  value={value}
                  onChangeText={(text) => updateLocationText(field, text)}
                  onFocus={() => setActiveLocationField(field)}
                />
                {activeLocationField === field && (locationSearchLoading || locationSuggestions.length > 0) ? (
                  <View className="mt-2 border-t border-white/[0.1] pt-1">
                    {locationSearchLoading && locationSuggestions.length === 0 ? (
                      <Text className="text-[#8eb4c6] text-[11px] py-2">Finding specific places...</Text>
                    ) : null}
                    {locationSuggestions.map((place, index) => (
                      <TouchableOpacity
                        key={place.id}
                        className={`py-2.5 flex-row items-start gap-2 ${index > 0 ? 'border-t border-white/[0.06]' : ''}`}
                        onPress={() => selectLocation(place)}
                      >
                        <View className="flex-1 min-w-0">
                          <View className="flex-row items-center gap-1.5">
                            <Text className="text-white text-xs font-extrabold flex-1" numberOfLines={1}>
                              {place.title || place.label}
                            </Text>
                            {place.category ? (
                              <View className="bg-[#00f2fe]/15 px-1.5 py-0.5 rounded-md">
                                <Text className="text-[#00f2fe] text-[9px] font-black">{place.category}</Text>
                              </View>
                            ) : null}
                          </View>
                          {place.subtitle ? (
                            <Text className="text-[#8eb4c6] text-[10px] mt-0.5 leading-4" numberOfLines={2}>
                              {place.subtitle}
                            </Text>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
                <TouchableOpacity className="mt-1 self-start" onPress={() => setLocationPickerField(field)}>
                  <Text className="text-[#00f2fe] text-[10px] font-black">Pick on map</Text>
                </TouchableOpacity>
              </View>
              <Text className="text-[#00f2fe] text-lg font-black">›</Text>
            </View>
          </View>
        ))}

        {/* Date and time selectors */}
        <View className="mb-4">
          <Text className="text-[#c9e5f4] text-xs font-extrabold mb-1.5">Trip Schedule</Text>
          <View className="flex-row gap-2.5">
            <TouchableOpacity
              className="flex-[1.3] bg-white/[0.06] rounded-2xl px-3.5 py-3 border border-white/[0.12] flex-row items-center gap-2.5 active:border-[#00f2fe]"
              onPress={() => openPicker('scheduleDate', 'date', 'date')}
              accessibilityRole="button"
              accessibilityLabel="Choose schedule date"
            >
              <CalendarIcon size={16} color="#00f2fe" />
              <View className="flex-1 min-w-0">
                <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Date</Text>
                <Text className="text-white font-bold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {formatDisplayDate(scheduleDate)}
                </Text>
              </View>
              <Text className="text-[#00f2fe] text-base font-black">›</Text>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-1 bg-white/[0.06] rounded-2xl px-3.5 py-3 border border-white/[0.12] flex-row items-center gap-2.5 active:border-[#00f2fe]"
              onPress={() => openPicker('time', 'time', 'time')}
              accessibilityRole="button"
              accessibilityLabel="Choose departure time"
            >
              <ClockIcon size={16} color="#00f2fe" />
              <View className="flex-1 min-w-0">
                <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Time</Text>
                <Text className="text-white font-bold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {time}
                </Text>
              </View>
              <Text className="text-[#00f2fe] text-base font-black">›</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View className="mb-4">
          <Text className="text-[#c9e5f4] text-xs font-extrabold mb-1.5">Join Deadline</Text>
          <View className="flex-row gap-2.5">
            <TouchableOpacity
              className="flex-[1.3] bg-white/[0.06] rounded-2xl px-3.5 py-3 border border-white/[0.12] flex-row items-center gap-2.5 active:border-[#00f2fe]"
              onPress={() => openPicker('joinDeadline', 'datetime', 'date')}
              accessibilityRole="button"
              accessibilityLabel="Choose join deadline date"
            >
              <CalendarIcon size={16} color="#ff5e36" />
              <View className="flex-1 min-w-0">
                <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Cutoff Date</Text>
                <Text className="text-white font-bold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {formatDisplayDate(deadlineParts.date)}
                </Text>
              </View>
              <Text className="text-[#00f2fe] text-base font-black">›</Text>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-1 bg-white/[0.06] rounded-2xl px-3.5 py-3 border border-white/[0.12] flex-row items-center gap-2.5 active:border-[#00f2fe]"
              onPress={() => openPicker('joinDeadline', 'datetime', 'time')}
              accessibilityRole="button"
              accessibilityLabel="Choose join deadline time"
            >
              <ClockIcon size={16} color="#ff5e36" />
              <View className="flex-1 min-w-0">
                <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Cutoff Time</Text>
                <Text className="text-white font-bold text-xs md:text-sm mt-0.5" numberOfLines={1}>
                  {deadlineParts.time}
                </Text>
              </View>
              <Text className="text-[#00f2fe] text-base font-black">›</Text>
            </TouchableOpacity>
          </View>
        </View>

        {numericFields.map(([label, val, setter, ph, FieldIcon]) => (
          <View key={label} className="mb-4">
            <Text className="text-[#c9e5f4] text-xs font-extrabold mb-1.5">{label}</Text>
            <View className="bg-white/[0.06] rounded-2xl px-4 py-3 border border-white/[0.12] flex-row items-center gap-2.5">
              <FieldIcon size={16} color="#8eb4c6" />
              <TextInput className="flex-1 text-white font-bold text-sm p-0" placeholder={ph} placeholderTextColor="#688ca0" value={val} onChangeText={setter} keyboardType="numeric" />
            </View>
          </View>
        ))}

        <Modal visible={Boolean(locationPickerField)} transparent animationType="fade" onRequestClose={() => setLocationPickerField(null)}>
          <View className="flex-1 bg-[#050c1a]/85 items-center justify-center px-5">
            <View className="w-full max-w-lg bg-[#0b172a] border border-[#00f2fe]/35 rounded-3xl p-5">
              <Text className="text-white text-lg font-black mb-1">Choose {locationPickerField === 'origin' ? 'pickup' : 'destination'} on map</Text>
              <Text className="text-[#8eb4c6] text-xs mb-4">Tap the map to set the exact meeting point.</Text>
              <LocationPickerMap
                value={locationValues[locationPickerField]}
                proximity={locationValues.origin || locationValues.destination}
                onSelect={handleMapLocationSelect}
                onSelectPlace={handleMapPlaceSelect}
              />
              {locationLookupLoading ? <Text className="text-[#00f2fe] text-xs font-bold text-center mt-3">Finding the area...</Text> : null}
              <View className="flex-row gap-3 mt-4">
                <TouchableOpacity className="flex-1 py-3.5 rounded-2xl bg-white/[0.06] border border-white/[0.12] items-center" onPress={() => setLocationPickerField(null)}><Text className="text-[#c9e5f4] font-extrabold text-sm">Cancel</Text></TouchableOpacity>
                <TouchableOpacity className="flex-1 py-3.5 rounded-2xl bg-[#ff5e36] items-center" onPress={() => setLocationPickerField(null)} disabled={locationLookupLoading}><Text className="text-white font-black text-sm">Use location</Text></TouchableOpacity>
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

        {/* Split Info Badge */}
        <View className="bg-[#00f2fe]/10 border border-[#00f2fe]/30 p-3 rounded-2xl mb-4 flex-row items-center gap-2">
          <InfoIcon size={16} color="#00f2fe" />
          <Text className="text-[#00f2fe] text-xs font-bold flex-1">
            Even Split Rule: Each rider pays GHS {Math.max(1, Math.round(Number(budget || 0) / Math.max(1, Number(maxMembers || 1))))}
          </Text>
        </View>

        {message ? (
          <View className="bg-[#00f2fe]/10 border border-[#00f2fe]/30 p-3 rounded-2xl mb-4">
            <Text className="text-[#00f2fe] text-xs font-bold text-center">{message}</Text>
          </View>
        ) : null}

        {/* Create Button */}
        <TouchableOpacity
          className={`p-4 rounded-2xl mt-2 items-center shadow-xl flex-row justify-center gap-2 ${
            submitting
              ? 'bg-[#ff5e36]/50 border border-[#ff5e36]/40'
              : 'bg-[#ff5e36] border border-[#ff5e36]/60 active:scale-98'
          }`}
          onPress={handleCreate}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <>
              <ZapIcon size={18} color="#ffffff" />
              <Text className="text-white font-black text-base tracking-wide">Create Group Crew</Text>
            </>
          )}
        </TouchableOpacity>

      </View>
    </ScreenLayout>
  );
}