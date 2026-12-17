import { Platform } from 'react-native';
import * as Location from 'expo-location';
import { getJson } from './api';
import { reverseSpecificPlace } from './places';

function getWebPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export async function getCurrentLocation() {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
    try {
      const position = await getWebPosition({ enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
      return enrichLocation(position.coords.latitude, position.coords.longitude);
    } catch (error) {
      if (error?.code !== 1) {
        try {
          const fallbackPosition = await getWebPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
          return enrichLocation(fallbackPosition.coords.latitude, fallbackPosition.coords.longitude);
        } catch (_fallbackError) {
          return getApproximateLocation();
        }
      }
      return getApproximateLocation();
    }
  }

  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') return getApproximateLocation();
    try {
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      return enrichLocation(position.coords.latitude, position.coords.longitude);
    } catch (_error) {
      const lastKnown = await Location.getLastKnownPositionAsync({ maxAge: 120000 });
      if (lastKnown?.coords) {
        return enrichLocation(lastKnown.coords.latitude, lastKnown.coords.longitude);
      }
      return getApproximateLocation();
    }
  } catch (_permissionError) {
    return getApproximateLocation();
  }
}

export async function getSilentCurrentProximity() {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
      if (navigator.permissions?.query) {
        const permission = await navigator.permissions.query({ name: 'geolocation' });
        if (permission.state !== 'granted') return null;
        const position = await getWebPosition({ enableHighAccuracy: false, timeout: 5000, maximumAge: 120000 });
        return { latitude: position.coords.latitude, longitude: position.coords.longitude };
      }
      return null;
    }
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted') return null;
    const position = await Location.getLastKnownPositionAsync({ maxAge: 300000 })
      || await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    if (!position?.coords) return null;
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch (_error) {
    return null;
  }
}

async function getApproximateLocation() {
  const result = await getJson('/places/ip');
  const location = result.location || {};
  return {
    ...location,
    isApproximate: true,
    source: 'ip',
    label: location.label || 'Approximate current area'
  };
}

async function enrichLocation(latitude, longitude) {
  const resolved = await reverseSpecificPlace(latitude, longitude);
  return {
    ...resolved,
    isApproximate: false,
    source: 'gps'
  };
}
