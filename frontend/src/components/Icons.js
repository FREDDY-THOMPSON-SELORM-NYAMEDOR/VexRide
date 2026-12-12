import React from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

const VectorIcon = ({ name, size = 20, color = '#FFFFFF', style }) => (
  <Ionicons
    name={name}
    size={size}
    color={color}
    style={[{ flexShrink: 0 }, style]}
  />
);

export const HomeIcon = (props) => <VectorIcon name="home-outline" {...props} />;
export const SearchIcon = (props) => <VectorIcon name="search-outline" {...props} />;
export const TrackingIcon = (props) => <VectorIcon name="navigate-outline" {...props} />;
export const GroupsIcon = (props) => <VectorIcon name="people-outline" {...props} />;
export const UsersIcon = (props) => <VectorIcon name="people-outline" {...props} />;
export const UserIcon = (props) => <VectorIcon name="person-outline" {...props} />;
export const LogoutIcon = (props) => <VectorIcon name="log-out-outline" {...props} />;
export const PlusIcon = (props) => <VectorIcon name="add" {...props} />;
export const ClockIcon = (props) => <VectorIcon name="time-outline" {...props} />;
export const PinIcon = (props) => <VectorIcon name="location-outline" {...props} />;
export const FlagIcon = (props) => <VectorIcon name="flag-outline" {...props} />;
export const CardIcon = (props) => <VectorIcon name="card-outline" {...props} />;
export const CheckIcon = (props) => <VectorIcon name="checkmark" {...props} />;
export const CheckDoubleIcon = (props) => <VectorIcon name="checkmark-done" {...props} />;
export const CarIcon = (props) => <VectorIcon name="car-outline" {...props} />;
export const ZapIcon = (props) => <VectorIcon name="flash-outline" {...props} />;
export const LockIcon = (props) => <VectorIcon name="lock-closed-outline" {...props} />;
export const CalendarIcon = (props) => <VectorIcon name="calendar-outline" {...props} />;
export const WalletIcon = (props) => <VectorIcon name="wallet-outline" {...props} />;
export const ArrowLeftIcon = (props) => <VectorIcon name="arrow-back" {...props} />;
export const ArrowRightIcon = (props) => <VectorIcon name="arrow-forward" {...props} />;
export const InfoIcon = (props) => <VectorIcon name="information-circle-outline" {...props} />;
export const AlertIcon = (props) => <VectorIcon name="warning-outline" {...props} />;
export const ChatIcon = (props) => <VectorIcon name="chatbubble-ellipses-outline" {...props} />;
export const ChevronLeftIcon = (props) => <VectorIcon name="chevron-back" {...props} />;
export const ChevronRightIcon = (props) => <VectorIcon name="chevron-forward" {...props} />;
export const ChevronUpIcon = (props) => <VectorIcon name="chevron-up" {...props} />;
export const ChevronDownIcon = (props) => <VectorIcon name="chevron-down" {...props} />;
export const CloseIcon = (props) => <VectorIcon name="close" {...props} />;
export const SwapIcon = (props) => <VectorIcon name="swap-vertical" {...props} />;
export const CrosshairIcon = (props) => <VectorIcon name="locate-outline" {...props} />;
export const StarIcon = (props) => <VectorIcon name="star" {...props} />;
