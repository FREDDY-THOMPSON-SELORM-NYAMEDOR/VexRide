import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import MapboxGL from '@rnmapbox/maps';
import { CrosshairIcon } from './Icons';
import {
  DEFAULT_MAP_CENTER,
  initializeMapbox,
  MAPBOX_ACCESS_TOKEN,
  MAPBOX_NIGHT_STYLE,
  MAPBOX_STREET_STYLE
} from '../services/mapbox';

export default function MapboxSurface({
  height = 340,
  centerCoordinate = DEFAULT_MAP_CENTER,
  cameraCoordinates = [],
  cameraKey,
  initialZoom = 12,
  onPress,
  onLocate,
  showLocate = false,
  overlay,
  children
}) {
  const camera = useRef(null);
  const [ready, setReady] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const coordinatesKey = useMemo(
    () => `${cameraKey || ''}:${cameraCoordinates.map((point) => point.join(',')).join('|')}`,
    [cameraCoordinates, cameraKey]
  );

  useEffect(() => {
    let active = true;
    initializeMapbox().then((initialized) => {
      if (active) setReady(initialized);
    }).catch((error) => {
      console.error('Mapbox initialization failed:', error);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!mapLoaded || !camera.current || !cameraCoordinates.length) return;
    const points = cameraCoordinates.filter((point) =>
      Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)
    );
    if (!points.length) return;
    if (points.length === 1) {
      camera.current.flyTo(points[0], 1000);
      return;
    }
    const longitudes = points.map(([longitude]) => longitude);
    const latitudes = points.map(([, latitude]) => latitude);
    const maxLon = Math.max(...longitudes);
    const minLon = Math.min(...longitudes);
    const maxLat = Math.max(...latitudes);
    const minLat = Math.min(...latitudes);
    if (maxLon === minLon && maxLat === minLat) {
      camera.current.flyTo([minLon, minLat], 1000);
      return;
    }
    camera.current.fitBounds(
      [maxLon, maxLat],
      [minLon, minLat],
      [64, 48, 180, 48],
      1100
    );
  }, [coordinatesKey, mapLoaded]);

  if (!MAPBOX_ACCESS_TOKEN) {
    return (
      <View style={{ height }} className="items-center justify-center bg-[#0C1424] px-6">
        <Text className="text-white text-base font-extrabold text-center">Mapbox is almost ready</Text>
        <Text className="text-slate-400 text-xs leading-5 text-center mt-2">
          Add EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN to the frontend build environment to load the 3D map.
        </Text>
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={{ height }} className="items-center justify-center bg-[#0C1424]">
        <Text className="text-slate-400 text-xs font-bold">Loading 3D map…</Text>
      </View>
    );
  }

  return (
    <View style={{ height }} className="relative overflow-hidden bg-[#101c2c]">
      <MapboxGL.MapView
        style={{ flex: 1 }}
        styleURL={nightMode ? MAPBOX_NIGHT_STYLE : MAPBOX_STREET_STYLE}
        pitchEnabled
        rotateEnabled
        scrollEnabled
        zoomEnabled
        compassEnabled
        scaleBarEnabled={false}
        onPress={onPress}
        onDidFinishLoadingMap={() => setMapLoaded(true)}
        onDidFinishLoadingStyle={() => {
          setMapLoaded(true);
          setStyleLoaded(true);
        }}
      >
        <MapboxGL.Camera
          ref={camera}
          centerCoordinate={centerCoordinate}
          zoomLevel={initialZoom}
          pitch={48}
          heading={0}
          animationMode="flyTo"
          animationDuration={900}
        />
        {styleLoaded ? (
          <MapboxGL.FillExtrusionLayer
            id="vex-3d-buildings"
            sourceID="composite"
            sourceLayerID="building"
            minZoomLevel={14}
            filter={['==', ['get', 'extrude'], 'true']}
            style={{
              fillExtrusionColor: nightMode ? '#41536c' : '#b6c4d5',
              fillExtrusionHeight: ['coalesce', ['get', 'height'], 0],
              fillExtrusionBase: ['coalesce', ['get', 'min_height'], 0],
              fillExtrusionOpacity: 0.72
            }}
          />
        ) : null}
        {children}
      </MapboxGL.MapView>

      <View className="absolute top-3 right-3 gap-2">
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={nightMode ? 'Switch to day map' : 'Switch to night map'}
          className="rounded-full bg-[#071426]/90 border border-white/20 px-3 py-2"
          onPress={() => {
            setStyleLoaded(false);
            setNightMode((current) => !current);
          }}
        >
          <Text className="text-white text-[10px] font-black">{nightMode ? 'DAY' : 'NIGHT'}</Text>
        </TouchableOpacity>
        {showLocate && onLocate ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Center map on current location"
            className="h-10 w-10 items-center justify-center rounded-full bg-[#071426]/90 border border-white/20"
            onPress={onLocate}
          >
            <CrosshairIcon size={18} color="#00E5FF" />
          </TouchableOpacity>
        ) : null}
      </View>
      {overlay}
    </View>
  );
}
