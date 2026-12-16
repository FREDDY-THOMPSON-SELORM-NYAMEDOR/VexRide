import * as Location from 'expo-location';
import { postJson } from './api';

let locationSubscription = null;

async function pushLocation(userId, coords) {
  if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
  try {
    await postJson('/location/update', {
      userId,
      latitude: coords.latitude,
      longitude: coords.longitude
    });
  } catch (error) {
    console.warn('Location update failed:', error.message || error);
  }
}

export async function startLiveLocationTracking(userId) {
  if (!userId) return null;

  await stopLiveLocationTracking();

  let permission;
  try {
    permission = await Location.requestForegroundPermissionsAsync();
  } catch (error) {
    console.warn('Could not request location permission:', error.message || error);
    return null;
  }

  if (permission?.status !== 'granted') {
    console.warn('Location permission not granted');
    return null;
  }

  try {
    const currentPosition = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Highest
    });
    await pushLocation(userId, currentPosition.coords);
  } catch (error) {
    console.warn('Could not get current position:', error.message || error);
  }

  try {
    locationSubscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Highest,
        distanceInterval: 5,
        timeInterval: 4000
      },
      (position) => {
        pushLocation(userId, position.coords);
      }
    );
  } catch (error) {
    console.warn('Could not start location watch:', error.message || error);
    return null;
  }

  return stopLiveLocationTracking;
}

export async function stopLiveLocationTracking() {
  if (locationSubscription) {
    const sub = locationSubscription;
    locationSubscription = null;
    try {
      sub.remove?.();
    } catch (error) {
      console.warn('Could not remove location subscription:', error.message || error);
    }
  }
}
