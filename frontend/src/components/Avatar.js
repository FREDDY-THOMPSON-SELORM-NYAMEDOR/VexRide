import React from 'react';
import { Text, View } from 'react-native';

function initials(name) {
  return (String(name || 'Rider').trim() || 'Rider')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

export default function Avatar({
  name,
  size = 34,
  color = '#ff5e36',
  borderColor = '#ffffff',
  borderWidth = 2,
  className = ''
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        borderColor,
        borderWidth
      }}
      className={`overflow-hidden items-center justify-center ${className}`}
    >
      <Text style={{ fontSize: Math.max(9, size * 0.3) }} className="text-white font-black">
        {initials(name)}
      </Text>
    </View>
  );
}
