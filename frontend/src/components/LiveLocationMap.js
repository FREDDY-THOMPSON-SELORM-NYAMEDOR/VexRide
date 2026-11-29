import React, { useEffect, useMemo, useState } from 'react';
import { Image, Text, View } from 'react-native';
import MapboxGL from '@rnmapbox/maps';
import MapboxSurface from './MapboxSurface';
import {
  DEFAULT_MAP_CENTER,
  getDrivingRoute,
  lineFeature,
  toMapCoordinate
} from '../services/mapbox';

function isValidLocation(location) {
  return Boolean(toMapCoordinate(location));
}

export default function LiveLocationMap({ liveLocationState, height = 240, title = 'Live locations' }) {
  const participants = liveLocationState?.participants?.length
    ? liveLocationState.participants
    : [liveLocationState?.user1Location, liveLocationState?.user2Location].filter(Boolean);
  const validParticipants = participants.filter(isValidLocation);
  const carLocation = liveLocationState?.carLocation;
  const validLocations = [...validParticipants, carLocation].filter(isValidLocation);
  const pickupSequence = liveLocationState?.pickupSequence?.length
    ? liveLocationState.pickupSequence.filter(isValidLocation)
    : validParticipants;
  const coordinates = validLocations.map(toMapCoordinate).filter(Boolean);
  const centerCoordinate = coordinates[0] || DEFAULT_MAP_CENTER;
  const hasLiveLocations = validParticipants.some((participant) => participant.locationType !== 'pickup');
  const [routeFeature, setRouteFeature] = useState(null);
  const locationKey = coordinates.map((coordinate) => coordinate.join(',')).join('|');
  const pickupKey = pickupSequence
    .map((participant) => `${participant.latitude},${participant.longitude}`)
    .join('|');
  const routeCameraCoordinates = useMemo(() => coordinates, [locationKey]);

  useEffect(() => {
    let active = true;
    if (pickupSequence.length < 2) {
      setRouteFeature(null);
      return () => { active = false; };
    }

    getDrivingRoute(pickupSequence[0], pickupSequence[pickupSequence.length - 1])
      .then((route) => {
        if (active) setRouteFeature(lineFeature(route, { kind: 'ride' }));
      })
      .catch((error) => {
        console.warn('Could not load live ride route from Mapbox Directions:', error.message);
        if (active) {
          setRouteFeature(lineFeature(
            pickupSequence.map(toMapCoordinate).filter(Boolean),
            { kind: 'ride', approximate: true }
          ));
        }
      });

    return () => { active = false; };
  }, [liveLocationState?.rideRequestId, liveLocationState?.matchId, pickupKey]);

  if (!validLocations.length) {
    return (
      <View style={{ minHeight: height }} className="bg-[#0b172a] rounded-3xl p-4 border border-[#00f2fe]/30 shadow-xl mb-4 justify-center items-center">
        <Text className="text-white font-extrabold text-sm mb-2">{title}</Text>
        <Text className="text-[#8eb4c6] text-xs font-semibold text-center leading-5 mb-2">
          Waiting for live GPS coordinates from matched riders...
        </Text>
        {liveLocationState?.pickupSummary ? (
          <Text className="text-[#00f2fe] text-xs font-bold text-center leading-4">{liveLocationState.pickupSummary}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View className="bg-[#0b172a] rounded-3xl p-4 border border-[#00f2fe]/30 shadow-xl mb-4 w-full">
      <View className="flex-row items-center justify-between mb-3">
        <Text className="text-white font-extrabold text-sm tracking-wide">{title}</Text>
        <View className="flex-row items-center gap-1 bg-[#00f2fe]/10 px-2.5 py-0.5 rounded-full border border-[#00f2fe]/30">
          <View className="w-1.5 h-1.5 rounded-full bg-[#00f2fe]" />
          <Text className="text-[#00f2fe] font-bold text-[10px] uppercase">{hasLiveLocations ? 'GPS Live' : 'Pickup points'}</Text>
        </View>
      </View>

      <MapboxSurface
        height={height}
        centerCoordinate={centerCoordinate}
        cameraCoordinates={routeCameraCoordinates}
        cameraKey={locationKey}
        initialZoom={14}
      >
        {routeFeature ? (
          <MapboxGL.ShapeSource id="live-ride-route" shape={routeFeature}>
            <MapboxGL.LineLayer
              id="live-ride-route-line"
              style={{ lineColor: '#00f2fe', lineWidth: 4, lineOpacity: 0.78 }}
            />
          </MapboxGL.ShapeSource>
        ) : null}
        {validParticipants.map((participant, index) => (
          <MapboxGL.MarkerView
            key={participant.userId || participant.id || index}
            coordinate={toMapCoordinate(participant)}
            allowOverlap
          >
            <View className="h-11 w-11 rounded-full bg-[#ff5e36] border-[3px] border-white overflow-hidden items-center justify-center shadow-lg">
              {participant.profileImage ? (
                <Image source={{ uri: participant.profileImage }} style={{ width: 42, height: 42 }} />
              ) : (
                <Text className="text-white text-xs font-black">{String(participant.name || 'R').slice(0, 1).toUpperCase()}</Text>
              )}
            </View>
          </MapboxGL.MarkerView>
        ))}
        {isValidLocation(carLocation) ? (
          <MapboxGL.MarkerView coordinate={toMapCoordinate(carLocation)} allowOverlap>
            <View className="h-9 w-9 rounded-full bg-white items-center justify-center border-2 border-[#071426]">
              <Text className="text-[#071426] text-sm font-black">V</Text>
            </View>
          </MapboxGL.MarkerView>
        ) : null}
      </MapboxSurface>
      <Text className="text-[#00f2fe] text-xs font-bold mt-2.5 leading-4">{liveLocationState?.pickupSummary || 'Live tracking active'}</Text>
    </View>
  );
}
