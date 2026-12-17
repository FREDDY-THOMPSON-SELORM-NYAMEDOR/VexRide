import React, { useEffect, useState } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import HomeScreen from '../screens/HomeScreen';
import FindRideScreen from '../screens/FindRideScreen';
import DiscoverRidersScreen from '../screens/DiscoverRidersScreen';
import ConnectionRequestsScreen from '../screens/ConnectionRequestsScreen';
import MatchResultScreen from '../screens/MatchResultScreen';
import ChatScreen from '../screens/ChatScreen';
import PaymentScreen from '../screens/PaymentScreen';
import RideDetailsScreen from '../screens/RideDetailsScreen';
import CreateGroupScreen from '../screens/CreateGroupScreen';
import BrowseGroupsScreen from '../screens/BrowseGroupsScreen';
import RideTrackingScreen from '../screens/RideTrackingScreen';
import MyRequestsScreen from '../screens/MyRequestsScreen';
import TrackingHubScreen from '../screens/TrackingHubScreen';
import MessagesScreen from '../screens/MessagesScreen';
import AuthScreen from '../screens/AuthScreen';
import { getStoredUser, onUserSessionChange } from '../services/user';
import { getJson } from '../services/api';
import { onSocket } from '../services/socket';
import { getChatRoomId, incrementUnread, isActiveChatMatch, resetUnread, setUnreadState } from '../services/chatBadge';
import { logError } from '../services/errorHandling';
import { clearSearchSession } from '../services/searchSession';
import { listenForPushNotificationOpens, registerPushNotifications } from '../services/pushNotifications';

const Stack = createStackNavigator();
const navigationRef = createNavigationContainerRef();
let pendingNotificationData;
const linking = {
  prefixes: [
    'https://vexride.app',
    'https://www.vexride.app',
    'vexride://'
  ],
  config: {
    screens: {
      Home: '',
      Auth: 'auth',
      FindRide: 'find',
      CreateRequest: 'create-request',
      DiscoverRiders: 'discover',
      Community: 'community',
      Messages: 'messages',
      ConnectionRequests: 'connection-requests',
      MatchResult: 'match/:matchId',
      Chat: 'chat/:chatId',
      Payment: 'payment',
      RideDetails: 'ride/:rideId',
      CreateGroup: 'create-group',
      BrowseGroups: 'group/:groupId',
      RideTracking: 'tracking/:matchId',
      MyRequests: 'request/:requestId',
      TrackingHub: 'tracking'
    }
  }
};

function navigateFromNotification(data) {
  let target;
  try {
    const destination = typeof data?.url === 'string' ? data.url : '/';
    target = new URL(destination, 'https://vexride.app');
  } catch (_error) {
    navigationRef.navigate('Home');
    return;
  }
  const segments = target.pathname.split('/').filter(Boolean).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch (_error) {
      return segment;
    }
  });

  if (segments[0] === 'connection-requests') {
    navigationRef.navigate('ConnectionRequests');
  } else if (segments[0] === 'chat' && segments[1]) {
    const isGroupChat = target.searchParams.get('type') === 'group' || Boolean(data.rideRequestId);
    navigationRef.navigate('Chat', isGroupChat
      ? { rideRequestId: Number(data.rideRequestId || segments[1]) }
      : { matchId: Number(data.matchId || segments[1]) });
  } else if (segments[0] === 'request' && segments[1]) {
    navigationRef.navigate('MyRequests', { requestId: Number(segments[1]) });
  } else if (segments[0] === 'group' && segments[1]) {
    navigationRef.navigate('BrowseGroups', { groupId: segments[1] });
  } else if (segments[0] === 'discover') {
    navigationRef.navigate('DiscoverRiders');
  } else if (segments[0] === 'tracking' && segments[1]) {
    navigationRef.navigate('RideTracking', { matchId: Number(segments[1]) });
  } else if (segments[0] === 'tracking') {
    navigationRef.navigate('TrackingHub');
  } else if (segments[0] === 'ride' && segments[1]) {
    navigationRef.navigate('RideDetails', { rideId: Number(segments[1]) });
  } else if (segments[0] === 'match' && segments[1]) {
    navigationRef.navigate('MatchResult', { matchId: Number(segments[1]) });
  } else {
    navigationRef.navigate('Home');
  }
}

function handleNotificationOpen(data) {
  if (!navigationRef.isReady()) {
    pendingNotificationData = data;
    return;
  }
  navigateFromNotification(data);
}

export default function AppNavigator() {
  const [initialRoute, setInitialRoute] = useState('Auth');
  const [ready, setReady] = useState(false);
  const [connectionNotice, setConnectionNotice] = useState(null);
  const [messageNotice, setMessageNotice] = useState(null);

  useEffect(() => {
    async function loadUser() {
      const storedUser = await getStoredUser();
      setInitialRoute(storedUser ? 'Home' : 'Auth');
      setReady(true);
      if (storedUser?.id) {
        registerPushNotifications(storedUser).catch((error) => {
          logError('Register push notifications', error);
        });
      }
    }
    loadUser();
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    let active = true;
    let disposed = false;
    let cleanPushOpens;

    listenForPushNotificationOpens((data) => {
      if (active) handleNotificationOpen(data);
    }).then((unsubscribe) => {
      if (disposed) unsubscribe();
      else cleanPushOpens = unsubscribe;
    }).catch((error) => logError('Listen for notification opens', error));

    async function refreshUnreadForUser(user) {
      if (!active) return;
      if (!user?.id) {
        resetUnread();
        return;
      }
      try {
        const result = await getJson(`/messages/unread/${user.id}`);
        if (active) setUnreadState(result.unreadCount, result.unreadByRoom);
      } catch (error) {
        logError('Load unread messages', error);
      }
    }

    getStoredUser().then(refreshUnreadForUser);
    const cleanSession = onUserSessionChange(refreshUnreadForUser);

    const cleanMessage = onSocket('chatMessage', (message) => {
      getStoredUser().then((user) => {
        const isRecipient = user?.id && (
          Number(message.receiverId) === Number(user.id)
          || (message.rideRequestId && Number(message.userId) !== Number(user.id))
        );
        const roomId = getChatRoomId(message.matchId, message.rideRequestId);
        const fallbackMatchRoomId = message.matchId ? getChatRoomId(message.matchId, null) : null;
        const viewingRoom = isActiveChatMatch(roomId) || (fallbackMatchRoomId && isActiveChatMatch(fallbackMatchRoomId));
        if (isRecipient && !message.seen && !viewingRoom) {
          incrementUnread(roomId);
          setMessageNotice(message);
        }
      });
    });

    const cleanConnectionRequest = onSocket('connectionRequested', (notification) => {
      setConnectionNotice({ type: 'received', ...notification });
    });
    const cleanAccepted = onSocket('connectionAccepted', async (notification) => {
      const user = await getStoredUser();
      if (Number(user?.id) === Number(notification.requester_id)) {
        await clearSearchSession();
        setConnectionNotice({ type: 'accepted', ...notification });
      }
    });
    const cleanDeclined = onSocket('connectionDeclined', async (notification) => {
      const user = await getStoredUser();
      if (Number(user?.id) === Number(notification.requester_id)) {
        setConnectionNotice({ type: 'declined', ...notification });
      }
    });
    const cleanGroupMatch = onSocket('groupMatchFound', async ({ rideRequestId, matchId, request }) => {
      await clearSearchSession();
      if (active && navigationRef.isReady()) {
        navigationRef.navigate('MatchResult', { groupRequestId: rideRequestId, matchId, request });
      }
    });

    return () => {
      active = false;
      disposed = true;
      cleanSession();
      cleanMessage();
      cleanConnectionRequest();
      cleanAccepted();
      cleanDeclined();
      cleanGroupMatch();
      if (cleanPushOpens) cleanPushOpens();
    };
  }, [ready]);

  if (!ready) return null;

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={linking}
      onReady={() => {
        if (pendingNotificationData) {
          const data = pendingNotificationData;
          pendingNotificationData = undefined;
          navigateFromNotification(data);
        }
      }}
    >
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{
          headerShown: false,
          cardStyle: { backgroundColor: '#060B14' },
          animationEnabled: true
        }}
      >
        <Stack.Screen name="Auth" component={AuthScreen} />
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="FindRide" component={FindRideScreen} />
        <Stack.Screen name="CreateRequest" component={FindRideScreen} />
        <Stack.Screen name="DiscoverRiders" component={DiscoverRidersScreen} />
        <Stack.Screen name="Community" component={BrowseGroupsScreen} />
        <Stack.Screen name="Messages" component={MessagesScreen} />
        <Stack.Screen name="ConnectionRequests" component={ConnectionRequestsScreen} />
        <Stack.Screen name="MatchResult" component={MatchResultScreen} />
        <Stack.Screen name="Chat" component={ChatScreen} />
        <Stack.Screen name="Payment" component={PaymentScreen} />
        <Stack.Screen name="RideDetails" component={RideDetailsScreen} />
        <Stack.Screen name="CreateGroup" component={CreateGroupScreen} />
        <Stack.Screen name="BrowseGroups" component={BrowseGroupsScreen} />
        <Stack.Screen name="RideTracking" component={RideTrackingScreen} />
        <Stack.Screen name="MyRequests" component={MyRequestsScreen} />
        <Stack.Screen name="TrackingHub" component={TrackingHubScreen} />
      </Stack.Navigator>
      <Modal
        visible={Boolean(messageNotice)}
        transparent
        animationType="fade"
        onRequestClose={() => setMessageNotice(null)}
      >
        <View className="flex-1 bg-black/75 items-center justify-center px-5">
          <View className="w-full max-w-sm bg-[#0C1424] border border-white/[0.12] rounded-3xl p-6 shadow-2xl">
            <Text className="text-white text-lg font-extrabold">New message</Text>
            <Text className="text-slate-300 text-sm leading-5 mt-2" numberOfLines={3}>
              {messageNotice?.senderName || 'A rider'}: {messageNotice?.message}
            </Text>
            <View className="flex-row gap-3 mt-6">
              <TouchableOpacity
                className="flex-1 py-3.5 rounded-2xl bg-[#121D33] border border-white/[0.10] items-center"
                onPress={() => setMessageNotice(null)}
              >
                <Text className="text-slate-200 font-bold text-sm">Later</Text>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 py-3.5 rounded-2xl bg-[#FF5E36] items-center"
                onPress={() => {
                  const message = messageNotice;
                  setMessageNotice(null);
                  if (navigationRef.isReady()) navigationRef.navigate('Chat', {
                    matchId: message.matchId,
                    rideRequestId: message.rideRequestId
                  });
                }}
              >
                <Text className="text-white font-extrabold text-sm">Open chat</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={Boolean(connectionNotice)}
        transparent
        animationType="fade"
        onRequestClose={() => setConnectionNotice(null)}
      >
        <View className="flex-1 bg-black/75 items-center justify-center px-5">
          <View className="w-full max-w-sm bg-[#0C1424] border border-white/[0.12] rounded-3xl p-6 shadow-2xl">
            <Text className="text-white text-lg font-extrabold">
              {connectionNotice?.type === 'received' ? 'New ride request' : connectionNotice?.type === 'accepted' ? 'Request accepted' : 'Request declined'}
            </Text>
            <Text className="text-slate-300 text-sm leading-5 mt-2">
              {connectionNotice?.type === 'received'
                ? `${connectionNotice?.requester?.name || 'A rider'} would like to join your ride.`
                : `${connectionNotice?.recipient?.name || 'The rider'} ${connectionNotice?.type === 'accepted' ? 'accepted' : 'declined'} your request to join their ride${connectionNotice?.rideRequest?.destination ? ` to ${connectionNotice.rideRequest.destination}` : ''}.`}
            </Text>
            <View className="flex-row gap-3 mt-6">
              <TouchableOpacity
                className="flex-1 py-3.5 rounded-2xl bg-[#121D33] border border-white/[0.10] items-center"
                onPress={() => setConnectionNotice(null)}
              >
                <Text className="text-slate-200 font-bold text-sm">{connectionNotice?.type === 'received' ? 'Later' : 'Close'}</Text>
              </TouchableOpacity>
              {connectionNotice?.type === 'received' ? (
                <TouchableOpacity
                  className="flex-1 py-3.5 rounded-2xl bg-[#00E5FF] items-center"
                  onPress={() => {
                    setConnectionNotice(null);
                    if (navigationRef.isReady()) navigationRef.navigate('ConnectionRequests');
                  }}
                >
                  <Text className="text-[#060B14] font-extrabold text-sm">Review</Text>
                </TouchableOpacity>
              ) : null}
              {connectionNotice?.type === 'accepted' ? (
                <TouchableOpacity
                  className="flex-1 py-3.5 rounded-2xl bg-[#00E5FF] items-center"
                  onPress={() => {
                    const accepted = connectionNotice;
                    setConnectionNotice(null);
                    if (navigationRef.isReady()) navigationRef.navigate('Chat', {
                      rideRequestId: accepted.requestId,
                      matchId: accepted.matchId,
                      request: accepted.rideRequest
                    });
                  }}
                >
                  <Text className="text-[#060B14] font-extrabold text-sm">Open chat</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    </NavigationContainer>
  );
}