import React from 'react';
import { View, TouchableOpacity, Text, Platform } from 'react-native';
import { HomeIcon, SearchIcon, TrackingIcon, GroupsIcon, ChatIcon } from './Icons';
import { useUnreadCount } from '../services/chatBadge';

const navItems = [
  { name: 'Home', label: 'Home', IconComponent: HomeIcon },
  { name: 'FindRide', label: 'Find', IconComponent: SearchIcon },
  { name: 'Messages', label: 'Chats', IconComponent: ChatIcon },
  { name: 'TrackingHub', label: 'Rides', IconComponent: TrackingIcon },
  { name: 'BrowseGroups', label: 'Crews', IconComponent: GroupsIcon }
];

export default function BottomNav({ navigation, activeRoute }) {
  const unreadCount = useUnreadCount();

  return (
    <View
      className="w-full left-0 right-0 z-50 items-center justify-center px-3 pb-3 pt-1"
      style={
        Platform.OS === 'web'
          ? { position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 999, paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }
          : { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 999 }
      }
    >
      <View className="w-full max-w-md bg-[#0B1324]/95 border border-white/[0.11] rounded-[28px] px-1.5 py-1.5 flex-row justify-around items-center shadow-2xl backdrop-blur-2xl">
        {navItems.map((item) => {
          const active = item.name === 'BrowseGroups'
            ? ['BrowseGroups', 'Community', 'CreateGroup'].includes(activeRoute)
            : item.name === 'FindRide'
              ? ['FindRide', 'CreateRequest', 'DiscoverRiders'].includes(activeRoute)
              : item.name === 'TrackingHub'
                ? ['TrackingHub', 'MyRequests', 'RideTracking', 'RideDetails', 'MatchResult', 'ConnectionRequests'].includes(activeRoute)
                : activeRoute === item.name;
          const { IconComponent } = item;
          return (
            <TouchableOpacity
              key={item.name}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => navigation.navigate(item.name)}
              activeOpacity={0.75}
              style={{ minHeight: 52 }}
              className={`flex-1 items-center justify-center py-1.5 px-1 rounded-[22px] flex-col gap-1 ${
                active
                  ? 'bg-[#00E5FF]/[0.14] border border-[#00E5FF]/35'
                  : 'bg-transparent active:bg-white/[0.06]'
              }`}
            >
              <View className="relative items-center justify-center">
                <IconComponent size={19} color={active ? '#00E5FF' : '#94A3B8'} />
                {item.name === 'Messages' && unreadCount > 0 ? (
                  <View className="absolute -top-2 -right-3.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF5E36] border border-[#0B1324] items-center justify-center">
                    <Text className="text-white text-[9px] font-black">{unreadCount > 99 ? '99+' : unreadCount}</Text>
                  </View>
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                className={`text-[10px] tracking-wide ${
                  active ? 'text-[#00E5FF] font-extrabold' : 'text-slate-400 font-semibold'
                }`}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
