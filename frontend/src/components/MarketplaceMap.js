import React, { useEffect, useMemo, useState } from 'react';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import MapboxGL from '@rnmapbox/maps';
import MapboxSurface from './MapboxSurface';
import {
  DEFAULT_MAP_CENTER,
  distanceInKilometers,
  getMapPressLocation,
  getDrivingRoute,
  lineFeature,
  midpoint,
  pointFeature,
  toMapCoordinate,
  toLocation
} from '../services/mapbox';

function initials(name) {
  return String(name || 'Rider')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

function Avatar({ member, size = 34, color = '#ff5e36' }) {
  const image = member?.profileImage || member?.profile_image;
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }}
      className="overflow-hidden items-center justify-center border-2 border-white"
    >
      {image ? (
        <Image source={{ uri: image }} style={{ width: size, height: size }} />
      ) : (
        <Text style={{ fontSize: Math.max(9, size * 0.3) }} className="text-white font-black">{initials(member?.name || member?.userName)}</Text>
      )}
    </View>
  );
}

function RiderMarker({ rider, selected, onPress }) {
  const members = rider.members?.length ? rider.members : [{
    name: rider.userName,
    profileImage: rider.profileImage
  }];
  const size = Number(rider.groupSize || members.length || 1);
  return (
    <MapboxGL.MarkerView coordinate={toMapCoordinate(rider.origin)} allowOverlap>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${rider.userName || 'Rider'} travelling to ${rider.destination || 'their destination'}`}
        onPress={onPress}
        className={`items-center ${selected ? 'scale-110' : ''}`}
      >
        {size === 1 ? (
          <Avatar member={members[0]} size={46} color="#ff5e36" />
        ) : size === 2 ? (
          <View className="flex-row items-center">
            <View className="z-10"><Avatar member={members[0]} size={38} color="#ff5e36" /></View>
            <View className="-ml-3"><Avatar member={members[1] || members[0]} size={38} color="#00a9c2" /></View>
          </View>
        ) : (
          <View className="h-12 w-12 rounded-full bg-[#071426]/95 border-2 border-[#00f2fe] items-center justify-center">
            <View className="flex-row -mb-1">
              <Avatar member={members[0]} size={23} color="#ff5e36" />
              <View className="-ml-2"><Avatar member={members[1] || members[0]} size={23} color="#00a9c2" /></View>
            </View>
            <View className="absolute -right-2 -top-2 rounded-full bg-[#ff5e36] px-1.5 py-0.5 border border-white">
              <Text className="text-white text-[9px] font-black">{size}</Text>
            </View>
          </View>
        )}
        {size >= 3 ? null : (
          <View className="absolute -right-2 -top-2 rounded-full bg-[#071426] px-1.5 py-0.5 border border-white/80">
            <Text className="text-white text-[9px] font-black">{size}</Text>
          </View>
        )}
        <View className={`mt-1 rounded-full px-2 py-0.5 border ${selected ? 'bg-[#ff5e36] border-white' : 'bg-[#071426]/95 border-[#00f2fe]/70'}`}>
          <Text className="text-white text-[9px] font-black" numberOfLines={1}>{rider.userName || 'Rider'}</Text>
        </View>
      </TouchableOpacity>
    </MapboxGL.MarkerView>
  );
}

function GroupMarker({ group, selected, onPress }) {
  const memberCount = Number(group.memberCount || 1);
  const members = group.members?.slice(0, 3) || [];
  return (
    <MapboxGL.MarkerView
      coordinate={toMapCoordinate({ latitude: group.origin_latitude, longitude: group.origin_longitude })}
      allowOverlap
    >
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Ride group, ${memberCount} riders, ${group.origin} to ${group.location}`}
        onPress={onPress}
        className={`items-center ${selected ? 'scale-110' : ''}`}
      >
        <View className="h-12 min-w-12 rounded-full bg-[#071426] border-2 border-[#00f2fe] items-center justify-center px-1">
          {members.length ? (
            <View className="flex-row">
              {members.slice(0, 2).map((member, index) => (
                <View key={member.userId || member.id} className={index ? '-ml-2' : ''}>
                  <Avatar member={member} size={27} color={index ? '#00a9c2' : '#ff5e36'} />
                </View>
              ))}
            </View>
          ) : (
            <Text className="text-[#00f2fe] text-[10px] font-black">CREW</Text>
          )}
          <View className="absolute -right-2 -top-2 rounded-full bg-[#ff5e36] px-1.5 py-0.5 border border-white">
            <Text className="text-white text-[9px] font-black">{memberCount}</Text>
          </View>
        </View>
        <View className={`mt-1 rounded-full px-2 py-0.5 border ${selected ? 'bg-[#ff5e36] border-white' : 'bg-[#071426]/95 border-[#00f2fe]/70'}`}>
          <Text className="text-white text-[9px] font-black">GROUP RIDE</Text>
        </View>
      </TouchableOpacity>
    </MapboxGL.MarkerView>
  );
}

function MeetingMarker({ coordinate }) {
  if (!coordinate) return null;
  return (
    <MapboxGL.MarkerView coordinate={coordinate} allowOverlap>
      <View className="items-center">
        <View className="rounded-full bg-[#00f2fe] px-2.5 py-1 border-2 border-white shadow-lg">
          <Text className="text-[#061426] text-[9px] font-black">MEET HERE</Text>
        </View>
      </View>
    </MapboxGL.MarkerView>
  );
}

function getSharedRouteCoordinates(firstRoute, secondRoute) {
  if (!firstRoute || !secondRoute) return [];
  const sampledSecond = secondRoute.filter((_coordinate, index) => index % 4 === 0);
  const shared = firstRoute.filter((coordinate, index) =>
    index % 4 === 0 && sampledSecond.some((other) =>
      distanceInKilometers(toLocation(coordinate), toLocation(other)) < 0.18
    )
  );
  return shared.length >= 3 ? shared : [];
}

function formatDeparture(value) {
  if (!value) return 'Departure time not set';
  return new Date(value).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

export default function MarketplaceMap({
  request,
  riders = [],
  groups = [],
  currentLocation,
  onLocate,
  onConnect,
  connectingId,
  onOpenGroup,
  height = 430
}) {
  const [selectedRiderId, setSelectedRiderId] = useState(null);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [routes, setRoutes] = useState([]);
  const selectedRider = riders.find((rider) => Number(rider.id) === Number(selectedRiderId));
  const selectedGroup = groups.find((group) => Number(group.id) === Number(selectedGroupId));
  const ownOrigin = toMapCoordinate(request?.origin);
  const ownDestination = toMapCoordinate(request?.destinationLocation);
  const selectedOrigin = toMapCoordinate(selectedRider?.origin);
  const selectedDestination = toMapCoordinate(selectedRider?.destinationLocation);
  const selectedMeetingPoint = selectedRider ? midpoint(request?.origin, selectedRider.origin) : null;
  const destinationOverlap = selectedRider && ownDestination && selectedDestination
    ? distanceInKilometers(toLocation(ownDestination), toLocation(selectedDestination)) <= 2
    : false;
  const initialCoordinate = toMapCoordinate(currentLocation) || ownOrigin || DEFAULT_MAP_CENTER;
  const mapGroups = groups.filter((group) =>
    toMapCoordinate({ latitude: group.origin_latitude, longitude: group.origin_longitude })
  );
  const groupCoordinates = selectedGroup
    ? [
      toMapCoordinate({ latitude: selectedGroup.origin_latitude, longitude: selectedGroup.origin_longitude }),
      toMapCoordinate({ latitude: selectedGroup.destination_latitude, longitude: selectedGroup.destination_longitude })
    ].filter(Boolean)
    : [];
  const cameraCoordinates = selectedGroup
    ? groupCoordinates
    : selectedRider
      ? [ownOrigin, ownDestination, selectedOrigin, selectedDestination, selectedMeetingPoint].filter(Boolean)
      : [];
  const cameraKey = selectedGroup ? `group:${selectedGroup.id}` : selectedRider ? `rider:${selectedRider.id}` : 'overview';

  const routeTargets = useMemo(() => {
    const visibleRiders = selectedRider
      ? [selectedRider]
      : riders.slice(0, 2);
    return [
      ...(ownOrigin && ownDestination ? [{ id: 'my-route', kind: 'mine', origin: request.origin, destination: request.destinationLocation }] : []),
      ...visibleRiders.map((rider) => ({
        id: `rider-${rider.id}`,
        kind: Number(rider.id) === Number(selectedRiderId) ? 'selected' : 'compatible',
        origin: rider.origin,
        destination: rider.destinationLocation
      })),
      ...(selectedGroup && groupCoordinates.length === 2
        ? [{ id: `group-${selectedGroup.id}`, kind: 'selected', origin: toLocation(groupCoordinates[0]), destination: toLocation(groupCoordinates[1]) }]
        : [])
    ];
  }, [ownOrigin?.join(','), ownDestination?.join(','), request?.id, request?._id, request?.origin, request?.destinationLocation, riders, selectedGroup, selectedRider, selectedRiderId, groupCoordinates.join('|')]);

  useEffect(() => {
    let active = true;
    Promise.all(routeTargets.map(async (target) => {
      try {
        const coordinates = await getDrivingRoute(target.origin, target.destination);
        return coordinates ? lineFeature(coordinates, { id: target.id, kind: target.kind }) : null;
      } catch (error) {
        console.warn(`Could not load ${target.id} from Mapbox Directions:`, error.message);
        const start = toMapCoordinate(target.origin);
        const end = toMapCoordinate(target.destination);
        return start && end ? lineFeature([start, end], { id: target.id, kind: target.kind, approximate: true }) : null;
      }
    })).then((features) => {
      if (active) setRoutes(features.filter(Boolean));
    });
    return () => { active = false; };
  }, [routeTargets]);

  const ownRoute = routes.find((route) => route.properties.id === 'my-route');
  const otherRoute = selectedRider
    ? routes.find((route) => route.properties.id === `rider-${selectedRider.id}`)
    : null;
  const sharedCoordinates = getSharedRouteCoordinates(
    ownRoute?.geometry.coordinates,
    otherRoute?.geometry.coordinates
  );
  const routeFeatures = [
    ...routes,
    ...(sharedCoordinates.length ? [lineFeature(sharedCoordinates, { id: 'shared-corridor', kind: 'shared' })] : [])
  ];
  const meetingFeature = selectedRider ? pointFeature(selectedMeetingPoint, { kind: 'meeting' }) : null;
  const selectedMember = selectedRider?.members?.[0] || {
    name: selectedRider?.userName,
    profileImage: selectedRider?.profileImage
  };
  const mapOverlay = selectedGroup ? (
    <View className="absolute bottom-3 left-3 right-3 rounded-2xl bg-[#071426]/95 border border-[#00f2fe]/40 p-3">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text className="text-[#00f2fe] text-[9px] font-black uppercase tracking-widest">Community ride · {selectedGroup.memberCount || 1} riders</Text>
          <Text className="text-white text-sm font-black mt-1" numberOfLines={1}>{selectedGroup.origin} → {selectedGroup.location}</Text>
          <Text className="text-[#9bb5c9] text-[10px] mt-1">{selectedGroup.schedule_date} · {selectedGroup.time}</Text>
        </View>
        <TouchableOpacity className="rounded-xl bg-[#00f2fe] px-3 py-2" onPress={() => onOpenGroup?.(selectedGroup)}>
          <Text className="text-[#061426] text-[10px] font-black">VIEW GROUP</Text>
        </TouchableOpacity>
      </View>
    </View>
  ) : selectedRider ? (
    <View className="absolute bottom-3 left-3 right-3 rounded-2xl bg-[#071426]/95 border border-[#ff5e36]/50 p-3">
      <View className="flex-row items-center gap-3">
        <Avatar member={selectedMember} size={42} />
        <View className="flex-1 min-w-0">
          <Text className="text-white text-sm font-black" numberOfLines={1}>{selectedRider.userName || 'VEX rider'}</Text>
          <Text className="text-[#c7d7e8] text-[10px] mt-0.5" numberOfLines={1}>
            {selectedRider.originLabel || 'Pickup'} → {selectedRider.destination || 'Destination'}
          </Text>
          <Text className="text-[#00f2fe] text-[9px] font-bold mt-0.5">
            {selectedRider.groupSize || 1} riders · {selectedRider.compatibility}% route fit
            {destinationOverlap ? ' · Destination overlap' : sharedCoordinates.length ? ' · Shared route' : ''}
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          className={`rounded-xl px-3 py-2 ${selectedRider.connectionStatus ? 'bg-white/10' : 'bg-[#ff5e36]'}`}
          onPress={() => onConnect?.(selectedRider)}
          disabled={Boolean(connectingId) || ['sent', 'accepted'].includes(selectedRider.connectionStatus)}
        >
          <Text className="text-white text-[10px] font-black">
            {connectingId === selectedRider.id ? 'SENDING' : selectedRider.connectionStatus === 'sent' ? 'SENT' : selectedRider.connectionStatus === 'accepted' ? 'JOINED' : 'ASK TO JOIN'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  ) : (
    <View className="absolute bottom-3 left-3 rounded-full bg-[#071426]/90 border border-white/20 px-3 py-2">
      <Text className="text-white text-[9px] font-bold">{riders.length} compatible · {mapGroups.length} groups nearby</Text>
    </View>
  );

  return (
    <View className="overflow-hidden rounded-3xl border border-[#00f2fe]/30 bg-[#0b172a]">
      <MapboxSurface
        height={height}
        centerCoordinate={initialCoordinate}
        cameraCoordinates={cameraCoordinates}
        cameraKey={cameraKey}
        initialZoom={13}
        showLocate={Boolean(currentLocation)}
        onLocate={onLocate}
        overlay={mapOverlay}
      >
        {routeFeatures.length ? (
          <MapboxGL.ShapeSource
            id="marketplace-routes"
            shape={{ type: 'FeatureCollection', features: routeFeatures }}
          >
            <MapboxGL.LineLayer
              id="marketplace-route-lines"
              style={{
                lineColor: ['match', ['get', 'kind'], 'mine', '#00f2fe', 'selected', '#ff5e36', 'shared', '#ffe17d', '#8ca7c4'],
                lineWidth: ['match', ['get', 'kind'], 'shared', 8, 'selected', 5, 3],
                lineOpacity: ['match', ['get', 'kind'], 'shared', 0.75, 'compatible', 0.48, 0.9]
              }}
            />
          </MapboxGL.ShapeSource>
        ) : null}
        {meetingFeature ? (
          <MapboxGL.ShapeSource id="meeting-point" shape={{ type: 'FeatureCollection', features: [meetingFeature] }}>
            <MapboxGL.CircleLayer
              id="meeting-point-halo"
              style={{ circleRadius: 18, circleColor: '#00f2fe', circleOpacity: 0.18, circleStrokeColor: '#ffffff', circleStrokeWidth: 1 }}
            />
          </MapboxGL.ShapeSource>
        ) : null}
        {request?.origin ? (
          <MapboxGL.MarkerView coordinate={ownOrigin || DEFAULT_MAP_CENTER} allowOverlap>
            <View className="rounded-full bg-[#00f2fe] px-2.5 py-1 border-2 border-white">
              <Text className="text-[#061426] text-[9px] font-black">YOU</Text>
            </View>
          </MapboxGL.MarkerView>
        ) : null}
        {selectedMeetingPoint ? <MeetingMarker coordinate={selectedMeetingPoint} /> : null}
        {riders.map((rider) => {
          const coordinate = toMapCoordinate(rider.origin);
          if (!coordinate) return null;
          return (
            <RiderMarker
              key={`rider-${rider.id}`}
              rider={rider}
              selected={Number(rider.id) === Number(selectedRiderId)}
              onPress={() => {
                setSelectedGroupId(null);
                setSelectedRiderId(Number(rider.id));
              }}
            />
          );
        })}
        {mapGroups.map((group) => (
          <GroupMarker
            key={`group-${group.id}`}
            group={group}
            selected={Number(group.id) === Number(selectedGroupId)}
            onPress={() => {
              setSelectedRiderId(null);
              setSelectedGroupId(Number(group.id));
            }}
          />
        ))}
        {currentLocation && toMapCoordinate(currentLocation) ? (
          <MapboxGL.MarkerView coordinate={toMapCoordinate(currentLocation)} allowOverlap>
            <View className="h-5 w-5 rounded-full bg-[#4b8cff] border-[3px] border-white shadow-lg" />
          </MapboxGL.MarkerView>
        ) : null}
      </MapboxSurface>
      <View className="flex-row items-center justify-between px-3 py-2 bg-[#0b172a]">
        <Text className="text-[#9bb5c9] text-[9px] font-bold">LIVE RIDERS · GROUPS · ROUTE CORRIDORS</Text>
        <Text className="text-[#00f2fe] text-[9px] font-black">3D MAP</Text>
      </View>
    </View>
  );
}

