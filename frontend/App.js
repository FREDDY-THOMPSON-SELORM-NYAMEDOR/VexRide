import 'react-native-gesture-handler';
import React, { useEffect, useRef } from 'react';
import AppNavigator from './src/navigation/AppNavigator';
import PwaExperience from './src/components/PwaExperience';
import AppAlertHost from './src/components/AppAlertHost';
import { joinUser } from './src/services/socket';
import { getStoredUser, onUserSessionChange } from './src/services/user';
import { startLiveLocationTracking, stopLiveLocationTracking } from './src/services/liveLocation';

// Tailwind / NativeWind
import './global.css';

export default function App() {
  const stopTrackingRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    let activeSessionRun = 0;

    async function syncUserTracking(user) {
      const runId = ++activeSessionRun;
      stopTrackingRef.current?.();
      stopTrackingRef.current = null;

      if (!user?.id) {
        await stopLiveLocationTracking();
        return;
      }

      joinUser(user.id);
      const stopTracking = await startLiveLocationTracking(user.id);
      if (!mounted || runId !== activeSessionRun) {
        stopTracking?.();
        return;
      }
      stopTrackingRef.current = stopTracking;
    }

    getStoredUser()
      .then((user) => {
        if (mounted) syncUserTracking(user);
      })
      .catch((error) => {
        console.warn('Could not restore user tracking session:', error);
      });

    const unsubscribeSession = onUserSessionChange((user) => {
      if (mounted) syncUserTracking(user);
    });

    return () => {
      mounted = false;
      activeSessionRun += 1;
      unsubscribeSession();
      stopTrackingRef.current?.();
      stopTrackingRef.current = null;
      stopLiveLocationTracking();
    };
  }, []);

  return (
    <>
      <AppNavigator />
      <PwaExperience />
      <AppAlertHost />
    </>
  );
}
