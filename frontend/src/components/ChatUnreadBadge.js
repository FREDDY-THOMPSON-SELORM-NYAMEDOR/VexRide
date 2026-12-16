import React from 'react';
import { View, Text } from 'react-native';
import { useRoomUnreadCount, useUnreadCount } from '../services/chatBadge';

export default function ChatUnreadBadge({ roomId }) {
  const globalUnreadCount = useUnreadCount();
  const roomUnreadCount = useRoomUnreadCount(roomId);
  const unreadCount = roomId ? roomUnreadCount : globalUnreadCount;
  if (!unreadCount) return null;

  return (
    <View className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#FF5E36] items-center justify-center">
      <Text className="text-white text-[10px] font-black">{unreadCount > 99 ? '99+' : unreadCount}</Text>
    </View>
  );
}
