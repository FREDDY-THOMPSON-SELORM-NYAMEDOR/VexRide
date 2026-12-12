import React from 'react';
import { View, TouchableOpacity, Text, Platform } from 'react-native';
import { HomeIcon, SearchIcon, TrackingIcon, GroupsIcon, ChatIcon } from './Icons';
import { useUnreadCount } from '../services/chatBadge';

const navItems = [
  { name: 'Home', label: 'Home', IconComponent: HomeIcon },
  { name: 'FindRide', label: 'Search', IconComponent: SearchIcon },
  { name: 'Messages', label: 'Messages', IconComponent: ChatIcon },
  { name: 'TrackingHub', label: 'Tracking', IconComponent: TrackingIcon },
  { name: 'BrowseGroups', label: 'Groups', IconComponent: GroupsIcon }
];

export default function BottomNav({ navigation, activeRoute }) {
  const unreadCount = useUnreadCount();

  return (
    <View
      className="w-full left-0 right-0 z-50 items-center justify-center px-3 pb-3 pt-1"
      style={
        Platform.OS === 'web'
          ? { position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 999, paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }
          : { position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 999 }
      }
    >
      <View className="w-full max-w-md bg-[#07162b]/95 border border-[#00f2fe]/40 rounded-3xl px-1.5 py-1.5 flex-row justify-around items-center shadow-2xl shadow-[#00f2fe]/30 backdrop-blur-2xl">
        {navItems.map((item) => {
          const active = item.name === 'BrowseGroups'
            ? ['BrowseGroups', 'Community'].includes(activeRoute)
            : item.name === 'FindRide'
              ? ['FindRide', 'CreateRequest'].includes(activeRoute)
              : item.name === 'TrackingHub'
                ? ['TrackingHub', 'MyRequests', 'RideTracking'].includes(activeRoute)
                : activeRoute === item.name;
          const { IconComponent } = item;
          return (
            <TouchableOpacity
              key={item.name}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => navigation.navigate(item.name)}
              activeOpacity={0.8}
              style={{ minHeight: 50 }}
              className={`flex-1 items-center justify-center py-1.5 px-1 rounded-2xl flex-col gap-1 transition-all ${
                active
                  ? 'bg-[#00f2fe] border border-[#00f2fe] shadow-lg shadow-[#00f2fe]/40'
                  : 'bg-transparent active:bg-white/[0.08]'
              }`}
            >
              <View className="relative items-center justify-center">
                <IconComponent size={18} color={active ? '#050c1a' : '#8eb4c6'} />
                {item.name === 'Messages' && unreadCount > 0 ? (
                  <View className="absolute -top-2 -right-3.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#ff5e36] border border-[#07162b] items-center justify-center">
                    <Text className="text-white text-[9px] font-black">{unreadCount > 99 ? '99+' : unreadCount}</Text>
                  </View>
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                className={`font-black text-[10px] tracking-wide ${
                  active ? 'text-[#050c1a]' : 'text-[#8eb4c6]'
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
