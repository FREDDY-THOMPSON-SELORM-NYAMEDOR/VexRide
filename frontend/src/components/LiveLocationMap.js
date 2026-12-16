import React, { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import MapboxGL from '@rnmapbox/maps';
import Avatar from './Avatar';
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
      <View style={{ minHeight: height }} className="bg-[#0C1424] rounded-3xl p-5 border border-white/[0.10] shadow-xl justify-center items-center">
        <Text className="text-white font-extrabold text-sm mb-1.5">{title}</Text>
        <Text className="text-slate-400 text-xs font-medium text-center leading-5 mb-2">
          Waiting for live GPS coordinates from matched riders...
        </Text>
        {liveLocationState?.pickupSummary ? (
          <Text className="text-[#00E5FF] text-xs font-bold text-center leading-4">{liveLocationState.pickupSummary}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View className="bg-[#0C1424] rounded-3xl p-4 border border-white/[0.10] shadow-xl w-full">
      <View className="flex-row items-center justify-between mb-3">
        <Text className="text-white font-extrabold text-sm">{title}</Text>
        <View className="flex-row items-center gap-1.5 bg-[#00E5FF]/12 px-2.5 py-1 rounded-full border border-[#00E5FF]/25">
          <View className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]" />
          <Text className="text-[#00E5FF] font-extrabold text-[10px] uppercase">{hasLiveLocations ? 'GPS Live' : 'Pickup points'}</Text>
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
            <Avatar
              name={participant.name}
              size={44}
              color="#ff5e36"
              borderWidth={3}
              className="shadow-lg"
            />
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
      <Text className="text-[#00E5FF] text-xs font-bold mt-2.5 leading-4">{liveLocationState?.pickupSummary || 'Live tracking active'}</Text>
    </View>
  );
}
