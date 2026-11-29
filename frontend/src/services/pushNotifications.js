import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { deleteJson, postJson } from './api';

const DEVICE_ID_KEY = 'vex-push-device-id';
let foregroundMessageUnsubscribe;
let foregroundWebMessageUnsubscribe;
let notificationHandlerConfigured = false;

function createDeviceId() {
  return `vex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

async function getDeviceId() {
  let deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (!deviceId) {
    deviceId = createDeviceId();
    await AsyncStorage.setItem(DEVICE_ID_KEY, deviceId);
  }
  return deviceId;
}

async function storeToken(user, token, platform) {
  const deviceId = await getDeviceId();
  await postJson('/api/push-tokens', {
    userId: Number(user.id),
    deviceId,
    token,
    platform
  }, user.accessToken);
}

function webFirebaseConfig() {
  return {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID
  };
}

async function registerWebPush(user) {
  const userId = Number(user.id);
  if (!('Notification' in globalThis) || !('serviceWorker' in navigator)) {
    console.warn('Push registration is unavailable in this browser.');
    return;
  }
  const config = webFirebaseConfig();
  const vapidKey = process.env.EXPO_PUBLIC_FIREBASE_VAPID_KEY;
  if (Object.values(config).some((value) => !value) || !vapidKey) {
    console.warn('Web push is not configured: set the EXPO_PUBLIC_FIREBASE_* web settings and VAPID key.');
    return;
  }

  const firebaseApp = await import('firebase/app');
  const firebaseMessaging = await import('firebase/messaging');
  if (!await firebaseMessaging.isSupported()) {
    console.warn('Firebase Cloud Messaging is not supported in this browser.');
    return;
  }
  const app = firebaseApp.getApps().length
    ? firebaseApp.getApp()
    : firebaseApp.initializeApp(config);
  const permission = Notification.permission === 'default'
    ? await Notification.requestPermission()
    : Notification.permission;
  if (permission !== 'granted') return;

  const registration = await navigator.serviceWorker.getRegistration('/')
    || await navigator.serviceWorker.register('/service-worker.js', { scope: '/' });
  const messaging = firebaseMessaging.getMessaging(app);
  if (!foregroundWebMessageUnsubscribe) {
    foregroundWebMessageUnsubscribe = firebaseMessaging.onMessage(messaging, (message) => {
      const title = message.notification?.title || message.data?.title || 'VexRide';
      const notification = new Notification(title, {
        body: message.notification?.body || message.data?.body || 'There is an update to your ride.',
        icon: '/icons/vex-192.png',
        data: { url: message.data?.url || '/' }
      });
      notification.onclick = () => {
        window.focus();
        window.location.assign(notification.data.url);
        notification.close();
      };
    });
  }
  const token = await firebaseMessaging.getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration
  });
  if (token) await storeToken(user, token, 'web');
}

async function registerNativePush(user) {
  const notifications = await import('expo-notifications');
  let permission = await notifications.getPermissionsAsync();
  if (!permission.granted) permission = await notifications.requestPermissionsAsync();
  if (!permission.granted) return;

  const messagingModule = await import('@react-native-firebase/messaging');
  const messaging = messagingModule.default();
  const authorizationStatus = await messaging.requestPermission();
  const allowedStatuses = [
    messagingModule.AuthorizationStatus?.AUTHORIZED ?? 1,
    messagingModule.AuthorizationStatus?.PROVISIONAL ?? 2
  ];
  if (!allowedStatuses.includes(authorizationStatus)) return;

  if (!notificationHandlerConfigured) {
    notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false
      })
    });
    notificationHandlerConfigured = true;
  }
  if (Platform.OS === 'android') {
    await notifications.setNotificationChannelAsync('default', {
      name: 'VexRide updates',
      importance: notifications.AndroidImportance.HIGH,
      sound: 'default'
    });
  }

  if (!foregroundMessageUnsubscribe) {
    foregroundMessageUnsubscribe = messaging.onMessage(async (message) => {
      await notifications.scheduleNotificationAsync({
        content: {
          title: message.notification?.title || message.data?.title || 'VexRide',
          body: message.notification?.body || message.data?.body || 'There is an update to your ride.',
          data: message.data || {}
        },
        trigger: null
      });
    });
  }
  const token = await messaging.getToken();
  if (token) await storeToken(user, token, Platform.OS);
}

export async function registerPushNotifications(user) {
  if (!user?.id || !user?.accessToken) {
    console.warn('Push registration skipped: a signed-in user session is required.');
    return;
  }
  if (Platform.OS === 'web') {
    await registerWebPush(user);
    return;
  }
  await registerNativePush(user);
}

export async function unregisterPushNotifications(user) {
  if (!user?.id) return;
  const deviceId = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (deviceId && user.accessToken) {
    await deleteJson('/api/push-tokens', { userId: Number(user.id), deviceId }, user.accessToken);
  }

  if (Platform.OS === 'web') {
    const config = webFirebaseConfig();
    try {
      if (Object.values(config).every(Boolean)) {
        const firebaseApp = await import('firebase/app');
        const firebaseMessaging = await import('firebase/messaging');
        if (await firebaseMessaging.isSupported()) {
          const app = firebaseApp.getApps().length ? firebaseApp.getApp() : firebaseApp.initializeApp(config);
          await firebaseMessaging.deleteToken(firebaseMessaging.getMessaging(app));
        }
      }
    } finally {
      if (foregroundWebMessageUnsubscribe) {
        foregroundWebMessageUnsubscribe();
        foregroundWebMessageUnsubscribe = undefined;
      }
    }
    return;
  }

  const messagingModule = await import('@react-native-firebase/messaging');
  await messagingModule.default().deleteToken();
  if (foregroundMessageUnsubscribe) {
    foregroundMessageUnsubscribe();
    foregroundMessageUnsubscribe = undefined;
  }
}

export async function listenForPushNotificationOpens(handler) {
  if (Platform.OS === 'web') return () => {};
  const messagingModule = await import('@react-native-firebase/messaging');
  const messaging = messagingModule.default();
  const unsubscribeMessaging = messaging.onNotificationOpenedApp((message) => {
    handler(message.data || {});
  });
  const initialMessage = await messaging.getInitialNotification();
  if (initialMessage) handler(initialMessage.data || {});
  const notifications = await import('expo-notifications');
  const subscription = notifications.addNotificationResponseReceivedListener((response) => {
    handler(response.notification.request.content.data || {});
  });
  const initialResponse = await notifications.getLastNotificationResponseAsync();
  if (initialResponse) {
    handler(initialResponse.notification.request.content.data || {});
    await notifications.clearLastNotificationResponseAsync();
  }
  return () => {
    unsubscribeMessaging();
    subscription.remove();
  };
}
