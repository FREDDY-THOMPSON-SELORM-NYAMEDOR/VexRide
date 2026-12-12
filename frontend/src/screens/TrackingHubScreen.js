import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import ScreenLayout from '../components/ScreenLayout';
import { SearchIcon, TrackingIcon, UsersIcon } from '../components/Icons';
import ChatUnreadBadge from '../components/ChatUnreadBadge';

export default function TrackingHubScreen({ navigation, route }) {
  return (
    <ScreenLayout navigation={navigation} route={route}>
      <View className="w-full max-w-lg self-center py-1">
        <View className="mb-6 px-0.5">
          <Text className="text-2xl font-extrabold text-white tracking-tight">My rides</Text>
          <Text className="text-slate-400 text-xs mt-1">Manage open searches, incoming invites, and active trips.</Text>
        </View>

        <TouchableOpacity
          className="bg-[#0C1424] border border-white/[0.09] rounded-3xl p-5 mb-3.5 flex-row items-center gap-4 active:bg-[#121D33]"
          onPress={() => navigation.navigate('RideTracking')}
          activeOpacity={0.85}
        >
          <View className="w-12 h-12 rounded-2xl bg-[#FF5E36]/[0.14] border border-[#FF5E36]/30 items-center justify-center">
            <TrackingIcon size={20} color="#FF5E36" />
          </View>
          <View className="flex-1 min-w-0">
            <Text className="text-white text-base font-extrabold">Current & past rides</Text>
            <Text className="text-slate-400 text-xs mt-0.5 leading-4">Track live GPS, confirm pickups, and open trip chat.</Text>
          </View>
          <ChatUnreadBadge />
          <Text className="text-slate-400 text-xl font-bold">›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          className="bg-[#0C1424] border border-white/[0.09] rounded-3xl p-5 mb-3.5 flex-row items-center gap-4 active:bg-[#121D33]"
          onPress={() => navigation.navigate('MyRequests')}
          activeOpacity={0.85}
        >
          <View className="w-12 h-12 rounded-2xl bg-[#00E5FF]/[0.14] border border-[#00E5FF]/25 items-center justify-center">
            <SearchIcon size={20} color="#00E5FF" />
          </View>
          <View className="flex-1 min-w-0">
            <Text className="text-white text-base font-extrabold">My ride requests</Text>
            <Text className="text-slate-400 text-xs mt-0.5 leading-4">Finalize groups, view joined rides, or cancel searches.</Text>
          </View>
          <Text className="text-slate-400 text-xl font-bold">›</Text>
        </TouchableOpacity>

        <TouchableOpacity
          className="bg-[#0C1424] border border-white/[0.09] rounded-3xl p-5 flex-row items-center gap-4 active:bg-[#121D33]"
          onPress={() => navigation.navigate('ConnectionRequests')}
          activeOpacity={0.85}
        >
          <View className="w-12 h-12 rounded-2xl bg-amber-400/[0.14] border border-amber-400/25 items-center justify-center">
            <UsersIcon size={20} color="#FBBF24" />
          </View>
          <View className="flex-1 min-w-0">
            <Text className="text-white text-base font-extrabold">Incoming requests</Text>
            <Text className="text-slate-400 text-xs mt-0.5 leading-4">Accept or decline riders asking to join your route.</Text>
          </View>
          <Text className="text-slate-400 text-xl font-bold">›</Text>
        </TouchableOpacity>
      </View>
    </ScreenLayout>
  );
}
