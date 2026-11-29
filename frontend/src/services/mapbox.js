import MapboxGL from '@rnmapbox/maps';

export const MAPBOX_ACCESS_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN || '';
export const MAPBOX_STREET_STYLE = 'mapbox://styles/mapbox/streets-v12';
export const MAPBOX_NIGHT_STYLE = 'mapbox://styles/mapbox/dark-v11';
export const DEFAULT_MAP_CENTER = [-0.187, 5.6037];

let accessTokenSetup;
const routeCache = new Map();

export function initializeMapbox() {
  if (!MAPBOX_ACCESS_TOKEN) return Promise.resolve(false);
  if (!accessTokenSetup) {
    accessTokenSetup = Promise.resolve(MapboxGL.setAccessToken(MAPBOX_ACCESS_TOKEN))
      .then(() => true);
  }
  return accessTokenSetup;
}

export function toMapCoordinate(location) {
  if (!location) return null;
  const longitude = Number(location.longitude ?? location.lon ?? location.lng);
  const latitude = Number(location.latitude ?? location.lat);
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude) ||
    Math.abs(longitude) > 180 || Math.abs(latitude) > 90) return null;
  return [longitude, latitude];
}

export function toLocation(coordinate) {
  if (!Array.isArray(coordinate) || coordinate.length < 2) return null;
  const [longitude, latitude] = coordinate.map(Number);
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
  return { latitude, longitude };
}

export function getMapPressLocation(event) {
  if (Array.isArray(event?.geometry?.coordinates)) return toLocation(event.geometry.coordinates);
  let payload = event?.nativeEvent?.payload;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch (_error) { return null; }
  }
  return toLocation(payload?.geometry?.coordinates || payload?.coordinates);
}

export function midpoint(first, second) {
  const start = toMapCoordinate(first);
  const end = toMapCoordinate(second);
  if (!start || !end) return null;
  return [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
}

export function distanceInKilometers(first, second) {
  const start = toMapCoordinate(first);
  const end = toMapCoordinate(second);
  if (!start || !end) return Infinity;
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(end[1] - start[1]);
  const longitudeDelta = toRadians(end[0] - start[0]);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(start[1])) * Math.cos(toRadians(end[1]))
    * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function getDrivingRoute(origin, destination) {
  const start = toMapCoordinate(origin);
  const end = toMapCoordinate(destination);
  if (!start || !end) return null;
  if (!MAPBOX_ACCESS_TOKEN) throw new Error('Set EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN to load road routes.');

  const key = `${start.join(',')};${end.join(',')}`;
  if (routeCache.has(key)) return routeCache.get(key);
  const request = fetch(
    `https://api.mapbox.com/directions/v5/mapbox/driving/${key}?geometries=geojson&overview=full&access_token=${encodeURIComponent(MAPBOX_ACCESS_TOKEN)}`
  ).then(async (response) => {
    const result = await response.json();
    if (!response.ok || result.code !== 'Ok' || !result.routes?.[0]?.geometry?.coordinates) {
      throw new Error(result.message || 'Mapbox could not find a driving route.');
    }
    return result.routes[0].geometry.coordinates;
  }).catch((error) => {
    routeCache.delete(key);
    throw error;
  });
  routeCache.set(key, request);
  return request;
}

export function lineFeature(coordinates, properties = {}) {
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  return {
    type: 'Feature',
    properties,
    geometry: { type: 'LineString', coordinates }
  };
}

export function pointFeature(coordinate, properties = {}) {
  if (!coordinate) return null;
  return {
    type: 'Feature',
    properties,
    geometry: { type: 'Point', coordinates: coordinate }
  };
}
