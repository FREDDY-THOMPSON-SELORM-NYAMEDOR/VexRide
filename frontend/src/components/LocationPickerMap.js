import React from 'react';
import { View, Text } from 'react-native';
import MapboxGL from '@rnmapbox/maps';
import MapboxSurface from './MapboxSurface';
import { DEFAULT_MAP_CENTER, getMapPressLocation, toMapCoordinate } from '../services/mapbox';

export default function LocationPickerMap({ value, onSelect, height = 300 }) {
  const coordinate = toMapCoordinate(value) || DEFAULT_MAP_CENTER;

  return (
    <View className="overflow-hidden rounded-2xl border border-[#00f2fe]/30">
      <MapboxSurface
        height={height}
        centerCoordinate={coordinate}
        cameraCoordinates={value ? [coordinate] : []}
        cameraKey={value ? `${coordinate[0]},${coordinate[1]}` : 'default'}
        initialZoom={value ? 15 : 11}
        onPress={(event) => {
          const location = getMapPressLocation(event);
          if (location) onSelect(location);
        }}
      >
        {value ? (
          <MapboxGL.MarkerView coordinate={coordinate} allowOverlap>
            <View className="h-8 w-8 rounded-full bg-[#ff5e36] border-[3px] border-white shadow-lg" />
          </MapboxGL.MarkerView>
        ) : null}
      </MapboxSurface>
      <View pointerEvents="none" className="absolute top-3 left-3 right-16 bg-[#0b172a]/90 rounded-xl px-3 py-2 border border-white/[0.15]">
        <Text className="text-white text-xs font-bold text-center">Tap the map to place your pickup or destination</Text>
      </View>
    </View>
  );
}
