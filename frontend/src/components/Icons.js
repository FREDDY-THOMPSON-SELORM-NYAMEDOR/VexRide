import React from 'react';
import { View, Text, Platform } from 'react-native';

const SvgIcon = ({ size = 20, color = 'currentColor', children, viewBox = '0 0 24 24', style, glyph = '•' }) => {
  if (Platform.OS === 'web') {
    return React.createElement('svg', {
      width: size,
      height: size,
      viewBox,
      fill: 'none',
      stroke: color,
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }
    }, children);
  }
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }, style]}>
      <Text style={{ color, fontSize: Math.max(11, Math.round(size * 0.85)), fontWeight: '800', lineHeight: size }}>
        {glyph}
      </Text>
    </View>
  );
};

export const HomeIcon = (props) => (
  <SvgIcon glyph="⌂" {...props}>
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <polyline points="9 22 9 12 15 12 15 22" />
  </SvgIcon>
);

export const SearchIcon = (props) => (
  <SvgIcon glyph="⌕" {...props}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </SvgIcon>
);

export const TrackingIcon = (props) => (
  <SvgIcon glyph="➤" {...props}>
    <polygon points="12 2 19 21 12 17 5 21 12 2" />
  </SvgIcon>
);

export const GroupsIcon = (props) => (
  <SvgIcon glyph="◎" {...props}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </SvgIcon>
);

export const UsersIcon = (props) => (
  <SvgIcon glyph="◎" {...props}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </SvgIcon>
);

export const UserIcon = (props) => (
  <SvgIcon glyph="○" {...props}>
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </SvgIcon>
);

export const LogoutIcon = (props) => (
  <SvgIcon glyph="↪" {...props}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </SvgIcon>
);

export const PlusIcon = (props) => (
  <SvgIcon glyph="+" {...props}>
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </SvgIcon>
);

export const ClockIcon = (props) => (
  <SvgIcon glyph="◷" {...props}>
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </SvgIcon>
);

export const PinIcon = (props) => (
  <SvgIcon glyph="◉" {...props}>
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
    <circle cx="12" cy="10" r="3" />
  </SvgIcon>
);

export const FlagIcon = (props) => (
  <SvgIcon glyph="⚑" {...props}>
    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
    <line x1="4" y1="22" x2="4" y2="15" />
  </SvgIcon>
);

export const CardIcon = (props) => (
  <SvgIcon glyph="▭" {...props}>
    <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
    <line x1="1" y1="10" x2="23" y2="10" />
  </SvgIcon>
);

export const CheckIcon = (props) => (
  <SvgIcon glyph="✓" {...props}>
    <polyline points="20 6 9 17 4 12" />
  </SvgIcon>
);

export const CarIcon = (props) => (
  <SvgIcon glyph="⛟" {...props}>
    <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9C1.4 11.2 1 12.1 1 13v3c0 .6.4 1 1 1h2" />
    <circle cx="7" cy="17" r="2" />
    <circle cx="17" cy="17" r="2" />
  </SvgIcon>
);

export const ZapIcon = (props) => (
  <SvgIcon glyph="⚡" {...props}>
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </SvgIcon>
);

export const LockIcon = (props) => (
  <SvgIcon glyph="⚿" {...props}>
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </SvgIcon>
);

export const CalendarIcon = (props) => (
  <SvgIcon glyph="▦" {...props}>
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <line x1="16" y1="2" x2="16" y2="6" />
    <line x1="8" y1="2" x2="8" y2="6" />
    <line x1="3" y1="10" x2="21" y2="10" />
  </SvgIcon>
);

export const WalletIcon = (props) => (
  <SvgIcon glyph="▤" {...props}>
    <path d="M20 12V8H6a2 2 0 0 1-2-2c0-1.1.9-2 2-2h12v4" />
    <path d="M4 6v12a2 2 0 0 0 2 2h14v-4" />
    <path d="M18 12a2 2 0 0 0-2 2c0 1.1.9 2 2 2h4v-4h-4z" />
  </SvgIcon>
);

export const ArrowLeftIcon = (props) => (
  <SvgIcon glyph="←" {...props}>
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </SvgIcon>
);

export const ArrowRightIcon = (props) => (
  <SvgIcon glyph="→" {...props}>
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </SvgIcon>
);

export const InfoIcon = (props) => (
  <SvgIcon glyph="ⓘ" {...props}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="16" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12.01" y2="8" />
  </SvgIcon>
);

export const AlertIcon = (props) => (
  <SvgIcon glyph="▲" {...props}>
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </SvgIcon>
);

export const ChatIcon = (props) => (
  <SvgIcon glyph="✉" {...props}>
    <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    <path d="M8 8h8" />
    <path d="M8 12h5" />
  </SvgIcon>
);
