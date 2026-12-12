import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import MapboxGL from '@rnmapbox/maps';
import MapboxSurface from './MapboxSurface';
import { PinIcon, SearchIcon } from './Icons';
import { DEFAULT_MAP_CENTER, getMapPressLocation, toMapCoordinate } from '../services/mapbox';
import {
  createSearchSessionToken,
  retrieveSpecificPlace,
  searchSpecificPlaces
} from '../services/places';

export default function LocationPickerMap({ value, onSelect, onSelectPlace, proximity, height = 340 }) {
  const coordinate = toMapCoordinate(value) || DEFAULT_MAP_CENTER;
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const sessionTokenRef = useRef(createSearchSessionToken());

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return undefined;
    }

    let active = true;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    setSearching(true);

    const timer = setTimeout(async () => {
      try {
        const results = await searchSpecificPlaces(trimmed, {
          proximity: proximity || value,
          sessionToken: sessionTokenRef.current,
          signal: controller?.signal
        });
        if (active) setSuggestions(results);
      } catch (error) {
        if (error?.name !== 'AbortError' && active) {
          setSuggestions([]);
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 260);

    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [query, proximity, value]);

  async function handlePickSuggestion(suggestion) {
    setResolving(true);
    setSuggestions([]);
    try {
      const resolved = await retrieveSpecificPlace(suggestion, {
        sessionToken: sessionTokenRef.current
      });
      sessionTokenRef.current = createSearchSessionToken();
      if (resolved && Number.isFinite(resolved.latitude) && Number.isFinite(resolved.longitude)) {
        setQuery(resolved.label || resolved.title || '');
        if (typeof onSelectPlace === 'function') {
          onSelectPlace(resolved);
        } else {
          onSelect?.({ latitude: resolved.latitude, longitude: resolved.longitude });
        }
      }
    } finally {
      setResolving(false);
    }
  }

  return (
    <View className="gap-2.5">
      {/* In-map specific search box */}
      <View className="relative z-20">
        <View className="flex-row items-center gap-2 bg-[#061426] rounded-2xl px-3.5 py-2.5 border border-[#00f2fe]/30">
          <SearchIcon size={15} color="#00f2fe" />
          <TextInput
            className="flex-1 text-white text-xs font-bold p-0"
            placeholder="Search landmark, street, hall, or junction..."
            placeholderTextColor="#688ca0"
            value={query}
            onChangeText={setQuery}
          />
          {searching || resolving ? (
            <ActivityIndicator size="small" color="#00f2fe" />
          ) : query ? (
            <TouchableOpacity
              onPress={() => {
                setQuery('');
                setSuggestions([]);
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear map search"
              className="px-1.5 py-0.5"
            >
              <Text className="text-[#8eb4c6] text-xs font-black">✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {suggestions.length > 0 ? (
          <View className="mt-1.5 bg-[#071426] rounded-2xl border border-[#00f2fe]/30 overflow-hidden shadow-2xl">
            {suggestions.slice(0, 5).map((place, index) => (
              <TouchableOpacity
                key={place.id}
                className={`px-3.5 py-2.5 flex-row items-start gap-2.5 active:bg-white/[0.06] ${
                  index > 0 ? 'border-t border-white/[0.07]' : ''
                }`}
                onPress={() => handlePickSuggestion(place)}
              >
                <View className="mt-0.5">
                  <PinIcon size={14} color="#00f2fe" />
                </View>
                <View className="flex-1 min-w-0">
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-white text-xs font-extrabold flex-1" numberOfLines={1}>
                      {place.title}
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
      </View>

      {/* Interactive Map */}
      <View className="overflow-hidden rounded-2xl border border-[#00f2fe]/30">
        <MapboxSurface
          height={height}
          centerCoordinate={coordinate}
          cameraCoordinates={value ? [coordinate] : []}
          cameraKey={value ? `${coordinate[0]},${coordinate[1]}` : 'default'}
          initialZoom={value ? 15.5 : 12}
          onPress={(event) => {
            const location = getMapPressLocation(event);
            if (location) {
              setSuggestions([]);
              onSelect?.(location);
            }
          }}
        >
          {value ? (
            <MapboxGL.MarkerView coordinate={coordinate} allowOverlap>
              <View className="items-center">
                <View className="h-8 w-8 rounded-full bg-[#ff5e36] border-[3px] border-white shadow-lg items-center justify-center">
                  <View className="h-2.5 w-2.5 rounded-full bg-white" />
                </View>
              </View>
            </MapboxGL.MarkerView>
          ) : null}
        </MapboxSurface>

        <View
          pointerEvents="none"
          className="absolute bottom-3 left-3 right-3 bg-[#071426]/95 rounded-xl px-3 py-2 border border-white/[0.15]"
        >
          <Text className="text-white text-xs font-extrabold" numberOfLines={1}>
            {value?.label || 'Tap anywhere on the map to drop an exact pin'}
          </Text>
          {value?.subtitle && value.subtitle !== value.label ? (
            <Text className="text-[#8eb4c6] text-[10px] mt-0.5" numberOfLines={1}>
              {value.subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}
