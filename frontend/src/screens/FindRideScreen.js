import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, Modal } from 'react-native';
import { postJson } from '../services/api';
import ScreenLayout from '../components/ScreenLayout';
import { getStoredUser } from '../services/user';
import { clearSearchSession, getSearchSession, saveSearchSession } from '../services/searchSession';
import { SearchIcon, PinIcon, FlagIcon, CalendarIcon, ClockIcon } from '../components/Icons';
import LocationPickerMap from '../components/LocationPickerMap';
import DateTimePickerModal from '../components/DateTimePickerModal';
import { friendlyError, logError } from '../services/errorHandling';
import { getCurrentLocation } from '../services/currentLocation';
import {
  createSearchSessionToken,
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

const heroImage = require('../../assets/images/vex_map_bg_1784946439656.jpg');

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
  const placeSessionTokenRef = useRef(createSearchSessionToken());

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
        const proximity = activeLocationField === 'destination'
          ? (originLocation || destinationLocation)
          : (originLocation || destinationLocation);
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
  }, [activeLocationField, activeLocationValue, originLocation, destinationLocation]);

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
      setLoading(true); setError('');
      const data = await postJson('/findRide', {
        origin: pickup,
        destination: dropoff,
        time: departureTimestamp,
        originLatitude: originLocation?.latitude,
        originLongitude: originLocation?.longitude,
        destinationLatitude: destinationLocation?.latitude,
        destinationLongitude: destinationLocation?.longitude,
        originData: originLocation ? {
          lat: originLocation.lat ?? originLocation.latitude,
          lon: originLocation.lon ?? originLocation.longitude,
          city: originLocation.city,
          region: originLocation.region,
          country: originLocation.country
        } : null,
        userName: APP_USER.name,
        userEmail: APP_USER.email
      });
      const search = {
        origin: pickup,
        destination: dropoff,
        originLocation,
        destinationLocation,
        date: departureDate,
        time: time.trim(),
        active: true,
        startedAt: Date.now(),
        requestId: data.request?.id
      };
      await saveSearchSession(search);
      setActiveSearch(true);
      navigation.navigate('DiscoverRiders', { request: data.request });
    } catch (err) { logError('Find ride', err); setError(friendlyError(err, 'Could not find a ride. Please try again.')); } finally { setLoading(false); }
  }

  async function handleCancelSearch() {
    let savedSearch = null;
    try {
      savedSearch = await getSearchSession();
    } catch (error) {
      logError('Read search session', error);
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

  return (
    <ScreenLayout navigation={navigation} route={route} bgImage={heroImage}>
      <View className="flex-1 justify-center py-2">
        <View className="w-full max-w-md self-center bg-[#0b172a]/95 rounded-3xl p-5 md:p-6 border border-[#00f2fe]/30 shadow-2xl backdrop-blur-xl">

          {/* Header */}
          <View className="flex-row items-center gap-3 mb-4">
            <View className="w-10 h-10 rounded-2xl bg-[#00f2fe]/20 border border-[#00f2fe]/40 items-center justify-center flex-shrink-0">
              <SearchIcon size={20} color="#00f2fe" />
            </View>
            <View className="flex-1 min-w-0">
              <Text className="text-xl font-black text-white">Where are we heading?</Text>
              <Text className="text-[#8eb4c6] text-xs">Add your route and we’ll look for people going your way.</Text>
            </View>
          </View>

          {/* Visual Connected Route Card */}
          <View className="bg-white/[0.04] p-4 rounded-2xl border border-white/[0.08] mb-4">
            <View className="flex-row items-center gap-3 mb-3">
              <PinIcon size={18} color="#00f2fe" />
              <View className="flex-1 min-w-0 bg-[#061426]/70 rounded-xl border border-white/[0.14] px-3 py-2">
                <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Pickup</Text>
                <TextInput
                  className="text-white font-extrabold text-sm md:text-base p-0 pt-1"
                  placeholder="Where should we pick you up?"
                  placeholderTextColor="#688ca0"
                  value={origin}
                  onChangeText={(value) => updateLocationText('origin', value)}
                  onFocus={() => setActiveLocationField('origin')}
                />
                <TouchableOpacity
                  className={`mt-2 self-start flex-row items-center gap-1.5 ${currentLocationLoading ? 'opacity-60' : ''}`}
                  onPress={handleUseCurrentLocation}
                  disabled={currentLocationLoading}
                >
                  <Text className="text-[#00f2fe] text-[10px] font-black">
                    {currentLocationLoading ? 'Getting your location...' : 'Use current location'}
                  </Text>
                </TouchableOpacity>
                {usingCurrentLocation ? <Text className="text-[#7ee787] text-[10px] font-bold mt-1">GPS origin selected</Text> : null}
                {activeLocationField === 'origin' && (locationSearchLoading || locationSuggestions.length > 0) ? (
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
                  <TouchableOpacity className="mt-1 self-start" onPress={() => setLocationPickerField('origin')}>
                    <Text className="text-[#00f2fe] text-[10px] font-black">Pick on map</Text>
                  </TouchableOpacity>
              </View>
            </View>

            <View className="flex-row items-center justify-between ml-2 my-1">
              <View className="h-4 w-0.5 bg-[#00f2fe]/40" />
              <TouchableOpacity
                className="min-h-10 px-3 rounded-xl bg-white/[0.05] border border-white/[0.12] items-center justify-center"
                onPress={swapLocations}
                accessibilityRole="button"
                accessibilityLabel="Swap pickup and destination"
              >
                <Text className="text-[#c9e5f4] text-xs font-bold">↕ Swap</Text>
              </TouchableOpacity>
            </View>

            <View className="flex-row items-center gap-3">
              <FlagIcon size={18} color="#ff5e36" />
              <View className="flex-1 min-w-0 bg-[#061426]/70 rounded-xl border border-white/[0.14] px-3 py-2">
                <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Drop-off</Text>
                <TextInput
                  className="text-white font-extrabold text-sm md:text-base p-0 pt-1"
                  placeholder="Where are you going?"
                  placeholderTextColor="#688ca0"
                  value={destination}
                  onChangeText={(value) => updateLocationText('destination', value)}
                  onFocus={() => setActiveLocationField('destination')}
                />
                {activeLocationField === 'destination' && (locationSearchLoading || locationSuggestions.length > 0) ? (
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
                              <View className="bg-[#ff5e36]/15 px-1.5 py-0.5 rounded-md">
                                <Text className="text-[#ff8c73] text-[9px] font-black">{place.category}</Text>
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
                  <TouchableOpacity className="mt-1 self-start" onPress={() => setLocationPickerField('destination')}>
                    <Text className="text-[#00f2fe] text-[10px] font-black">Pick on map</Text>
                  </TouchableOpacity>
              </View>
            </View>
          </View>

            <Modal
              visible={Boolean(locationPickerField)}
              transparent
              animationType="fade"
              onRequestClose={() => setLocationPickerField(null)}
            >
              <View className="flex-1 bg-[#050c1a]/85 items-center justify-center px-5">
                <View className="w-full max-w-lg bg-[#0b172a] border border-[#00f2fe]/35 rounded-3xl p-5 shadow-2xl">
                  <Text className="text-white text-lg font-black mb-1">Choose {locationPickerField === 'origin' ? 'pickup' : 'destination'} on map</Text>
                  <Text className="text-[#8eb4c6] text-xs mb-4">Tap the map to choose this place.</Text>
                  <LocationPickerMap
                    value={locationPickerField === 'origin' ? originLocation : destinationLocation}
                    proximity={originLocation || destinationLocation}
                    onSelect={handleMapLocationSelect}
                    onSelectPlace={handleMapPlaceSelect}
                  />
                  {locationLookupLoading ? <Text className="text-[#00f2fe] text-xs font-bold text-center mt-3">Finding the area and city...</Text> : null}
                  <View className="flex-row gap-3 mt-4">
                    <TouchableOpacity className="flex-1 py-3.5 rounded-2xl bg-white/[0.06] border border-white/[0.12] items-center" onPress={() => setLocationPickerField(null)}>
                      <Text className="text-[#c9e5f4] font-extrabold text-sm">Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity className="flex-1 py-3.5 rounded-2xl bg-[#ff5e36] border border-[#ff5e36]/60 items-center" onPress={() => setLocationPickerField(null)} disabled={locationLookupLoading}>
                      <Text className="text-white font-black text-sm">Use this location</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </Modal>

          {/* Departure Date & Time */}
          <View className="mb-5">
            <Text className="text-[#c9e5f4] text-xs font-extrabold mb-1.5">When would you like to go?</Text>
            <View className="flex-row gap-2.5">
              <TouchableOpacity
                className="flex-[1.35] bg-[#061426]/70 rounded-2xl px-3.5 py-3 border border-white/[0.16] flex-row items-center gap-2.5 active:border-[#00f2fe]"
                onPress={() => openSchedulePicker('date')}
                accessibilityRole="button"
                accessibilityLabel="Choose departure date"
              >
                <CalendarIcon size={17} color="#00f2fe" />
                <View className="flex-1 min-w-0">
                  <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Date</Text>
                  <Text className="text-white font-extrabold text-xs md:text-sm pt-0.5" numberOfLines={1}>
                    {formatDisplayDate(departureDate)}
                  </Text>
                </View>
                <Text className="text-[#00f2fe] text-base font-black">›</Text>
              </TouchableOpacity>

              <TouchableOpacity
                className="flex-1 bg-[#061426]/70 rounded-2xl px-3.5 py-3 border border-white/[0.16] flex-row items-center gap-2.5 active:border-[#00f2fe]"
                onPress={() => openSchedulePicker('time')}
                accessibilityRole="button"
                accessibilityLabel="Choose departure time"
              >
                <ClockIcon size={17} color="#00f2fe" />
                <View className="flex-1 min-w-0">
                  <Text className="text-[#8eb4c6] text-[10px] uppercase font-bold">Time</Text>
                  <Text className="text-white font-extrabold text-xs md:text-sm pt-0.5" numberOfLines={1}>
                    {time || 'Choose time'}
                  </Text>
                </View>
                <Text className="text-[#00f2fe] text-base font-black">›</Text>
              </TouchableOpacity>
            </View>
          </View>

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
            <View className="bg-[#ff5e36]/15 border border-[#ff5e36]/40 p-3 rounded-2xl mb-4">
              <Text className="text-[#ff7a5c] font-bold text-xs text-center">{error}</Text>
            </View>
          ) : null}

          {activeSearch ? (
            <View className="bg-[#00f2fe]/10 border border-[#00f2fe]/30 p-3 rounded-2xl mb-4 flex-row items-center gap-2">
              <ActivityIndicator size="small" color="#ff5e36" />
              <Text className="flex-1 text-[#c9e5f4] font-bold text-xs">
                Your search is still active. You can switch screens and return here anytime.
              </Text>
            </View>
          ) : null}

          {/* Submit Action */}
          <TouchableOpacity
            className={`py-3.5 rounded-2xl items-center shadow-xl flex-row justify-center gap-2 ${
              loading || activeSearch ? 'bg-[#ff5e36]/50' : 'bg-[#ff5e36] border border-[#ff5e36]/60 active:scale-98'
            }`}
            onPress={activeSearch ? handleCancelSearch : handleFindRide}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="white" />
            ) : (
              <>
                <Text className="text-white font-black text-sm md:text-base tracking-wide">
                  {activeSearch ? 'Cancel search' : 'Find riders going my way'}
                </Text>
              </>
            )}
          </TouchableOpacity>

        </View>
      </View>
    </ScreenLayout>
  );
}