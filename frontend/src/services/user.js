import AsyncStorage from '@react-native-async-storage/async-storage';
import { postJson } from './api';
import { stopLiveLocationTracking } from './liveLocation';
import { joinUser, leaveUser } from './socket';
import { clearPrivateOfflineCache } from './offlineCache';
import { resetUnread } from './chatBadge';
import { registerPushNotifications, unregisterPushNotifications } from './pushNotifications';

const USER_KEY = 'vex-current-user';
const sessionListeners = new Set();

function notifySessionListeners(user) {
  sessionListeners.forEach((listener) => {
    try {
      listener(user);
    } catch (error) {
      console.warn('User session listener error:', error);
    }
  });
}

export function onUserSessionChange(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

export async function saveUser(user) {
  const previousUser = await getStoredUser();
  if (previousUser?.id && Number(previousUser.id) !== Number(user?.id)) {
    await clearPrivateOfflineCache();
    resetUnread();
  }
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  if (user?.id) joinUser(user.id);
  notifySessionListeners(user || null);
  if (user?.id) {
    registerPushNotifications(user).catch((error) => {
      console.warn('Could not register push notifications:', error.message || error);
    });
  }
}

export async function getStoredUser() {
  try {
    const value = await AsyncStorage.getItem(USER_KEY);
    return value ? JSON.parse(value) : null;
  } catch (error) {
    console.warn('Could not parse stored user session:', error);
    await AsyncStorage.removeItem(USER_KEY).catch(() => {});
    return null;
  }
}

export async function clearStoredUser() {
  await AsyncStorage.removeItem(USER_KEY);
  notifySessionListeners(null);
}

export async function logoutUser() {
  const user = await getStoredUser();
  await stopLiveLocationTracking();
  if (user?.id) {
    try {
      await unregisterPushNotifications(user);
    } catch (error) {
      console.warn('Could not unregister push notifications:', error.message || error);
    }
  }
  if (user?.id) leaveUser(user.id);
  resetUnread();
  await clearPrivateOfflineCache();
  await clearStoredUser();

  try {
    await postJson('/auth/logout', {});
  } catch (error) {
    console.warn('Logout network error:', error.message || error);
  }

  return true;
}

export async function getAppUser() {
  return getStoredUser();
}

export const APP_USER = {
  id: Math.floor(1000 + Math.random() * 9000),
  name: `Guest ${Math.floor(1000 + Math.random() * 9000)}`,
  email: `guest${Math.floor(100000 + Math.random() * 900000)}@vex.app`
};
