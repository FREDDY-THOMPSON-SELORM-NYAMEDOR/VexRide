import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, Modal } from 'react-native';
import { postJson } from '../services/api';
import ScreenLayout from '../components/ScreenLayout';
import { getStoredUser } from '../services/user';
import { clearSearchSession, getSearchSession, saveSearchSession } from '../services/searchSession';
import { SearchIcon, PinIcon, CalendarIcon, ClockIcon, SwapIcon, CrosshairIcon, ChevronRightIcon } from '../components/Icons';
import LocationPickerMap from '../components/LocationPickerMap';
import DateTimePickerModal from '../components/DateTimePickerModal';
import { friendlyError, logError } from '../services/errorHandling';
import { getCurrentLocation, getSilentCurrentProximity } from '../services/currentLocation';
import {
  createSearchSessionToken,
  resolvePlaceBestEffort,
  retrieveSpecificPlace,
  reverseSpecificPlace,
  searchSpecificPlaces
} from '../services/places';
import {
  addDays,
  combineDateAndTime,
  formatDateKey,
  formatDisplayDate,
  getDefaultDepartureDateTime
} from '../utils/dateTime';

function resolveRestoredDepartureDate(savedDate, savedTime, now = new Date()) {
  if (savedDate) return savedDate;
  const todayKey = formatDateKey(now);
  if (!savedTime) return getDefaultDepartureDateTime(now).date;
  const candidate = combineDateAndTime(todayKey, savedTime);
  if (candidate && candidate <= now) {
    return formatDateKey(addDays(now, 1));
  }
  return todayKey;
}

function toDepartureTimestamp(dateKey, timeValue, now = new Date()) {
  const departure = combineDateAndTime(dateKey, timeValue);
  if (!departure || Number.isNaN(departure.getTime())) {
    throw new Error('Choose a valid departure date and time.');
  }
  if (departure.getTime() <= now.getTime()) {
    throw new Error('Choose a departure date and time in the future.');
  }
  return departure.toISOString();
}

export default function FindRideScreen({ navigation, route }) {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [departure, setDeparture] = useState(() => getDefaultDepartureDateTime());
  const { date: departureDate, time } = departure;
  const [pickerTab, setPickerTab] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeSearch, setActiveSearch] = useState(false);
  const [error, setError] = useState('');
  const [APP_USER, setAPP_USER] = useState({});
  const [activeLocationField, setActiveLocationField] = useState(null);
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [locationSearchLoading, setLocationSearchLoading] = useState(false);
  const [originLocation, setOriginLocation] = useState(null);
  const [destinationLocation, setDestinationLocation] = useState(null);
  const [locationPickerField, setLocationPickerField] = useState(null);
  const [locationLookupLoading, setLocationLookupLoading] = useState(false);
  const [currentLocationLoading, setCurrentLocationLoading] = useState(false);
  const [usingCurrentLocation, setUsingCurrentLocation] = useState(false);
  const [locationSource, setLocationSource] = useState(null);
  const [userProximity, setUserProximity] = useState(null);
  const placeSessionTokenRef = useRef(createSearchSessionToken());

  useEffect(() => {
    let active = true;
    getSilentCurrentProximity().then((coords) => {
      if (active && coords) setUserProximity(coords);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;

    async function restoreSearchSession() {
      const savedSearch = await getSearchSession();
      if (!active) return;
      if (!savedSearch) {
        setActiveSearch(false);
        return;
      }
      setOrigin(savedSearch.origin || '');
      setDestination(savedSearch.destination || '');
      setOriginLocation(savedSearch.originLocation || null);
      setDestinationLocation(savedSearch.destinationLocation || null);
      const fallbackDeparture = getDefaultDepartureDateTime();
      const restoredTime = savedSearch.time || fallbackDeparture.time;
      setDeparture({
        date: resolveRestoredDepartureDate(savedSearch.date, restoredTime),
        time: restoredTime
      });
      setActiveSearch(savedSearch.active === true);
    }

    async function loadUser() {
      const user = await getStoredUser();
      if (active) setAPP_USER(user || {});
    }

    restoreSearchSession();
    loadUser();
    const unsubscribe = navigation.addListener('focus', restoreSearchSession);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [navigation]);

  const activeLocationValue = activeLocationField === 'origin' ? origin : destination;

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
        const proximity = originLocation || destinationLocation || userProximity;
        const suggestions = await searchSpecificPlaces(activeLocationValue.trim(), {
          proximity,
          sessionToken: placeSessionTokenRef.current,
          signal: controller?.signal
        });
        if (active) setLocationSuggestions(suggestions);
      } catch (searchError) {
        if (searchError?.name === 'AbortError') return;
        if (active) setLocationSuggestions([]);
        logError('Search locations', searchError);
      } finally {
        if (active) setLocationSearchLoading(false);
      }
    }, 260);

    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [activeLocationField, activeLocationValue, originLocation, destinationLocation, userProximity]);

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
      const coords = Number.isFinite(Number(finalPlace.latitude)) && Number.isFinite(Number(finalPlace.longitude))
        ? {
            latitude: Number(finalPlace.latitude),
            longitude: Number(finalPlace.longitude),
            lat: Number(finalPlace.latitude),
            lon: Number(finalPlace.longitude),
            label: finalPlace.label || finalPlace.title,
            subtitle: finalPlace.subtitle,
            city: finalPlace.city || null,
            region: finalPlace.region || null,
            country: finalPlace.country || null
          }
        : null;

      if (field === 'origin') {
        setOrigin(finalPlace.label || finalPlace.title);
        setOriginLocation(coords);
        setUsingCurrentLocation(false);
        setLocationSource(null);
      }
      if (field === 'destination') {
        setDestination(finalPlace.label || finalPlace.title);
        setDestinationLocation(coords);
      }
    } catch (resolveError) {
      logError('Resolve selected location', resolveError);
      if (field === 'origin') setOrigin(place.label || place.title);
      if (field === 'destination') setDestination(place.label || place.title);
    }
  }

  function updateLocationText(field, value) {
    if (field === 'origin') {
      setOrigin(value);
      setOriginLocation(null);
      setUsingCurrentLocation(false);
      setLocationSource(null);
    } else {
      setDestination(value);
      setDestinationLocation(null);
    }
    setActiveLocationField(field);
  }

  function swapLocations() {
    setOrigin(destination);
    setDestination(origin);
    setOriginLocation(destinationLocation);
    setDestinationLocation(originLocation);
    setUsingCurrentLocation(false);
    setLocationSource(null);
    setActiveLocationField(null);
    setLocationSuggestions([]);
  }

  async function handleUseCurrentLocation() {
    try {
      setCurrentLocationLoading(true);
      setError('');
      const location = await getCurrentLocation();
      setOrigin(location.label);
      setOriginLocation(location);
      setUsingCurrentLocation(true);
      setLocationSource(location.isApproximate ? 'ip' : 'gps');
      if (Number.isFinite(Number(location.latitude)) && Number.isFinite(Number(location.longitude))) {
        setUserProximity({ latitude: Number(location.latitude), longitude: Number(location.longitude) });
      }
      setActiveLocationField(null);
    } catch (locationError) {
      setError(friendlyError(locationError, 'Could not access your current location. You can choose your pickup on the map.'));
      logError('Use current location', locationError);
    } finally {
      setCurrentLocationLoading(false);
    }
  }

  function handleMapPlaceSelect(place) {
    const selectedField = locationPickerField;
    const selectedLocation = {
      latitude: place.latitude,
      longitude: place.longitude,
      lat: place.latitude,
      lon: place.longitude,
      label: place.label || place.title,
      subtitle: place.subtitle,
      city: place.city || null,
      region: place.region || null,
      country: place.country || null
    };
    if (selectedField === 'origin') {
      setOrigin(selectedLocation.label);
      setOriginLocation(selectedLocation);
      setUsingCurrentLocation(false);
      setLocationSource(null);
    } else if (selectedField === 'destination') {
      setDestination(selectedLocation.label);
      setDestinationLocation(selectedLocation);
    }
  }

  async function handleMapLocationSelect(coordinate) {
    const selectedField = locationPickerField;
    const fallbackLabel = `Pinned location (${coordinate.latitude.toFixed(5)}, ${coordinate.longitude.toFixed(5)})`;
    setLocationLookupLoading(true);
    try {
      const resolved = await reverseSpecificPlace(coordinate.latitude, coordinate.longitude);
      const label = resolved?.label || fallbackLabel;
      const selectedLocation = { ...coordinate, ...resolved, label };
      if (selectedField === 'origin') {
        setOrigin(label);
        setOriginLocation(selectedLocation);
        setUsingCurrentLocation(false);
        setLocationSource(null);
      } else {
        setDestination(label);
        setDestinationLocation(selectedLocation);
      }
    } catch (lookupError) {
      logError('Identify map location', lookupError);
      if (selectedField === 'origin') {
        setOrigin(fallbackLabel);
        setOriginLocation({ ...coordinate, label: fallbackLabel });
      } else {
        setDestination(fallbackLabel);
        setDestinationLocation({ ...coordinate, label: fallbackLabel });
      }
    } finally {
      setLocationLookupLoading(false);
    }
  }

  async function handleFindRide() {
    if (!APP_USER?.email) {
      setError('Please sign in before searching for a ride.');
      return;
    }
    const pickup = origin.trim();
    const dropoff = destination.trim();
    if (!pickup || !dropoff) {
      setError('Add both your pickup and destination to continue.');
      return;
    }
    if (pickup.toLowerCase() === dropoff.toLowerCase()) {
      setError('Pickup and destination need to be different places.');
      return;
    }
    if (!departureDate || !time.trim()) {
      setError('Choose when you would like to leave.');
      return;
    }

    let departureTimestamp;
    try {
      departureTimestamp = toDepartureTimestamp(departureDate, time.trim());
    } catch (validationError) {
      setError(validationError.message);
      return;
    }

    try {
      setLoading(true);
      setError('');
      const resolvedOrigin = await resolvePlaceBestEffort(pickup, originLocation, {
        proximity: userProximity,
        sessionToken: placeSessionTokenRef.current
      });
      const resolvedDestination = await resolvePlaceBestEffort(dropoff, destinationLocation, {
        proximity: resolvedOrigin || userProximity,
        sessionToken: placeSessionTokenRef.current
      });
      placeSessionTokenRef.current = createSearchSessionToken();
      if (resolvedOrigin && !originLocation) setOriginLocation(resolvedOrigin);
      if (resolvedDestination && !destinationLocation) setDestinationLocation(resolvedDestination);

      const data = await postJson('/findRide', {
        origin: pickup,
        destination: dropoff,
        time: departureTimestamp,
        originLatitude: resolvedOrigin?.latitude,
        originLongitude: resolvedOrigin?.longitude,
        destinationLatitude: resolvedDestination?.latitude,
        destinationLongitude: resolvedDestination?.longitude,
        originData: resolvedOrigin ? {
          lat: resolvedOrigin.lat ?? resolvedOrigin.latitude,
          lon: resolvedOrigin.lon ?? resolvedOrigin.longitude,
          city: resolvedOrigin.city,
          region: resolvedOrigin.region,
          country: resolvedOrigin.country
        } : null,
        userName: APP_USER.name,
        userEmail: APP_USER.email
      });
      const search = {
        origin: pickup,
        destination: dropoff,
        originLocation: resolvedOrigin,
        destinationLocation: resolvedDestination,
        date: departureDate,
        time: time.trim(),
        active: true,
        startedAt: Date.now(),
        requestId: data.request?.id
      };
      await saveSearchSession(search);
      setActiveSearch(true);
      navigation.navigate('DiscoverRiders', { request: data.request });
    } catch (err) {
      logError('Find ride', err);
      setError(friendlyError(err, 'Could not find a ride. Please try again.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelSearch() {
    let savedSearch = null;
    try {
      savedSearch = await getSearchSession();
    } catch (readError) {
      logError('Read search session', readError);
    }
    setActiveSearch(false);
    setError('');
    await clearSearchSession();

    try {
      if (savedSearch?.requestId && APP_USER?.id) {
        await postJson('/cancelRide', { requestId: savedSearch.requestId, userId: APP_USER.id });
      }
    } catch (err) {
      logError('Cancel search', err);
    }
  }

  const todayKey = formatDateKey(new Date());

  function openSchedulePicker(tab) {
    setPickerTab(tab);
  }

  function handleScheduleConfirm({ date, time: nextTime }) {
    setDeparture({ date, time: nextTime });
    setError('');
    setPickerTab(null);
  }

  function renderSuggestions(field) {
    if (activeLocationField !== field || (!locationSearchLoading && locationSuggestions.length === 0)) {
      return null;
    }
    const accentBadge = field === 'origin'
      ? { bg: 'bg-[#00E5FF]/15', text: 'text-[#00E5FF]' }
      : { bg: 'bg-[#FF5E36]/15', text: 'text-[#FF9B83]' };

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
                  <View className={`${accentBadge.bg} px-1.5 py-0.5 rounded-md`}>
                    <Text className={`${accentBadge.text} text-[9px] font-extrabold`}>{place.category}</Text>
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
          <Text className="text-2xl font-extrabold text-white tracking-tight">Find a shared ride</Text>
          <Text className="text-slate-400 text-xs mt-1 leading-5">
            Enter your exact pickup, destination, and departure window.
          </Text>
        </View>

        {/* Connected Route Builder Card */}
        <View className="bg-[#0C1424] rounded-3xl p-4 md:p-5 border border-white/[0.09] shadow-2xl mb-4">
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider">Route</Text>
            <TouchableOpacity
              className="px-3 py-1.5 rounded-full bg-[#121D33] border border-white/[0.10] active:bg-white/[0.08] flex-row items-center gap-1.5"
              onPress={swapLocations}
              accessibilityRole="button"
              accessibilityLabel="Swap pickup and destination"
            >
              <SwapIcon size={13} color="#00E5FF" />
              <Text className="text-slate-200 text-[11px] font-bold">Swap</Text>
            </TouchableOpacity>
          </View>

          {/* Pickup Field with Visual Rail */}
          <View className="flex-row items-stretch gap-3">
            <View className="items-center pt-4">
              <View className="w-3.5 h-3.5 rounded-full bg-[#00E5FF]/20 border-2 border-[#00E5FF] items-center justify-center">
                <View className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]" />
              </View>
              <View className="w-0.5 flex-1 bg-white/[0.14] my-1.5" />
            </View>

            <View className="flex-1 min-w-0 bg-[#121D33] rounded-2xl border border-white/[0.10] px-3.5 py-3 mb-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Pickup</Text>
                {origin ? (
                  <TouchableOpacity onPress={() => updateLocationText('origin', '')} className="px-1">
                    <Text className="text-slate-400 text-[10px] font-bold">Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <TextInput
                className="text-white font-bold text-sm p-0 pt-1"
                placeholder="Landmark, street, hall, or junction..."
                placeholderTextColor="#64748B"
                value={origin}
                onChangeText={(value) => updateLocationText('origin', value)}
                onFocus={() => setActiveLocationField('origin')}
              />
              {usingCurrentLocation ? (
                <View className="flex-row items-center gap-1.5 mt-1.5">
                  <View className={`w-1.5 h-1.5 rounded-full ${locationSource === 'ip' ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                  <Text className={`text-[10px] font-bold ${locationSource === 'ip' ? 'text-amber-300' : 'text-emerald-400'}`}>
                    {locationSource === 'ip'
                      ? 'Approximate area — search or pin your exact spot'
                      : 'GPS pickup locked'}
                  </Text>
                </View>
              ) : null}
              {renderSuggestions('origin')}
              <View className="flex-row flex-wrap gap-2 mt-2.5">
                <TouchableOpacity
                  className={`px-2.5 py-1 rounded-lg bg-[#00E5FF]/10 border border-[#00E5FF]/20 flex-row items-center gap-1.5 ${currentLocationLoading ? 'opacity-60' : ''}`}
                  onPress={handleUseCurrentLocation}
                  disabled={currentLocationLoading}
                >
                  <CrosshairIcon size={12} color="#00E5FF" />
                  <Text className="text-[#00E5FF] text-[10px] font-bold">
                    {currentLocationLoading ? 'Locating...' : 'Current GPS'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  className="px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08]"
                  onPress={() => setLocationPickerField('origin')}
                >
                  <Text className="text-slate-300 text-[10px] font-bold">Pin on map</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Drop-off Field */}
          <View className="flex-row items-stretch gap-3">
            <View className="items-center pt-4">
              <View className="w-3.5 h-3.5 rounded-full bg-[#FF5E36]/20 border-2 border-[#FF5E36] items-center justify-center">
                <View className="w-1.5 h-1.5 rounded-full bg-[#FF5E36]" />
              </View>
            </View>

            <View className="flex-1 min-w-0 bg-[#121D33] rounded-2xl border border-white/[0.10] px-3.5 py-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">Drop-off</Text>
                {destination ? (
                  <TouchableOpacity onPress={() => updateLocationText('destination', '')} className="px-1">
                    <Text className="text-slate-400 text-[10px] font-bold">Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <TextInput
                className="text-white font-bold text-sm p-0 pt-1"
                placeholder="Where are you heading?"
                placeholderTextColor="#64748B"
                value={destination}
                onChangeText={(value) => updateLocationText('destination', value)}
                onFocus={() => setActiveLocationField('destination')}
              />
              {renderSuggestions('destination')}
              <View className="flex-row flex-wrap gap-2 mt-2.5">
                <TouchableOpacity
                  className="px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/[0.08]"
                  onPress={() => setLocationPickerField('destination')}
                >
                  <Text className="text-slate-300 text-[10px] font-bold">Pin on map</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>

        {/* Departure Schedule Card */}
        <View className="bg-[#0C1424] rounded-3xl p-4 md:p-5 border border-white/[0.09] shadow-xl mb-5">
          <Text className="text-slate-400 text-[11px] font-bold uppercase tracking-wider mb-3">Departure</Text>
          <View className="flex-row gap-2.5">
            <TouchableOpacity
              className="flex-[1.35] bg-[#121D33] rounded-2xl px-3.5 py-3.5 border border-white/[0.10] flex-row items-center gap-2.5 active:border-[#00E5FF]"
              onPress={() => openSchedulePicker('date')}
              accessibilityRole="button"
              accessibilityLabel="Choose departure date"
            >
              <View className="w-8 h-8 rounded-xl bg-[#00E5FF]/10 items-center justify-center">
                <CalendarIcon size={15} color="#00E5FF" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Date</Text>
                <Text className="text-white font-extrabold text-xs md:text-sm pt-0.5" numberOfLines={1}>
                  {formatDisplayDate(departureDate)}
                </Text>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-1 bg-[#121D33] rounded-2xl px-3.5 py-3.5 border border-white/[0.10] flex-row items-center gap-2.5 active:border-[#00E5FF]"
              onPress={() => openSchedulePicker('time')}
              accessibilityRole="button"
              accessibilityLabel="Choose departure time"
            >
              <View className="w-8 h-8 rounded-xl bg-[#00E5FF]/10 items-center justify-center">
                <ClockIcon size={15} color="#00E5FF" />
              </View>
              <View className="flex-1 min-w-0">
                <Text className="text-slate-400 text-[10px] uppercase font-bold">Time</Text>
                <Text className="text-white font-extrabold text-xs md:text-sm pt-0.5" numberOfLines={1}>
                  {time || 'Choose'}
                </Text>
              </View>
              <ChevronRightIcon size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Map Location Picker Modal */}
        <Modal
          visible={Boolean(locationPickerField)}
          transparent
          animationType="fade"
          onRequestClose={() => setLocationPickerField(null)}
        >
          <View className="flex-1 bg-black/80 items-center justify-center px-4">
            <View className="w-full max-w-lg bg-[#0C1424] border border-white/[0.12] rounded-3xl p-5 shadow-2xl">
              <Text className="text-white text-lg font-extrabold mb-0.5">
                Set {locationPickerField === 'origin' ? 'pickup' : 'destination'}
              </Text>
              <Text className="text-slate-400 text-xs mb-3.5">
                Search a landmark or tap anywhere on the map to place an exact pin.
              </Text>
              <LocationPickerMap
                value={locationPickerField === 'origin' ? originLocation : destinationLocation}
                proximity={originLocation || destinationLocation || userProximity}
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
          visible={Boolean(pickerTab)}
          mode="datetime"
          initialTab={pickerTab || 'date'}
          title="Departure schedule"
          subtitle="Pick the date and time you plan to leave"
          dateValue={departureDate}
          timeValue={time}
          minDate={todayKey}
          onCancel={() => setPickerTab(null)}
          onConfirm={handleScheduleConfirm}
        />

        {/* Error Message */}
        {error ? (
          <View className="bg-[#FF5E36]/15 border border-[#FF5E36]/35 p-3.5 rounded-2xl mb-4">
            <Text className="text-[#FF9B83] font-semibold text-xs text-center">{error}</Text>
          </View>
        ) : null}

        {activeSearch ? (
          <View className="bg-[#00E5FF]/10 border border-[#00E5FF]/25 p-3.5 rounded-2xl mb-4 flex-row items-center gap-3">
            <ActivityIndicator size="small" color="#00E5FF" />
            <Text className="flex-1 text-slate-200 font-semibold text-xs leading-4">
              Your search is live. You can explore matches or cancel anytime.
            </Text>
          </View>
        ) : null}

        {/* Submit Action */}
        <TouchableOpacity
          className={`py-4 rounded-2xl items-center shadow-xl flex-row justify-center gap-2 ${
            loading
              ? 'bg-[#FF5E36]/50'
              : activeSearch
                ? 'bg-[#121D33] border border-[#FF5E36]/50'
                : 'bg-[#FF5E36] active:opacity-90'
          }`}
          onPress={activeSearch ? handleCancelSearch : handleFindRide}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <>
              {!activeSearch ? <SearchIcon size={17} color="#ffffff" /> : null}
              <Text className={`font-extrabold text-sm md:text-base tracking-wide ${activeSearch ? 'text-[#FF9B83]' : 'text-white'}`}>
                {activeSearch ? 'Cancel active search' : 'Find riders going my way'}
              </Text>
            </>
          )}
        </TouchableOpacity>

      </View>
    </ScreenLayout>
  );
}
