import React from 'react';
import { View, ScrollView, KeyboardAvoidingView, Platform, TouchableOpacity, Text, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BottomNav from './BottomNav';
import { ArrowLeftIcon } from './Icons';

export default function ScreenLayout({
  navigation,
  route,
  children,
  refreshControl,
  showsVerticalScrollIndicator = false,
  className = '',
  hideBottomNav = false,
  scrollable = true,
  headerTitle,
  headerRight
}) {
  const canGoBack = navigation?.canGoBack?.() ?? false;

  const headerBar = (
    <View className="pt-2 pb-4 flex-row justify-between items-center gap-3">
      {canGoBack ? (
        <TouchableOpacity
          className="px-3.5 py-2 rounded-full bg-[#0E1729] border border-white/[0.10] active:bg-white/[0.08] flex-row items-center gap-2"
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeftIcon size={15} color="#00E5FF" />
          <Text className="text-slate-200 font-bold text-xs tracking-wide">Back</Text>
        </TouchableOpacity>
      ) : (
        <View className="flex-row items-center gap-2.5">
          <View className="w-9 h-9 rounded-xl bg-[#0F1B30] border border-white/[0.12] items-center justify-center overflow-hidden">
            <Image
              source={require('../../assets/icon.png')}
              resizeMode="contain"
              style={{ width: 28, height: 28, borderRadius: 8 }}
            />
          </View>
          <View>
            <Text className="text-white font-black text-base tracking-wider leading-5">
              VEX<Text className="text-[#00E5FF]">RIDE</Text>
            </Text>
            <Text className="text-slate-400 text-[10px] font-semibold tracking-wider uppercase">
              Shared Mobility
            </Text>
          </View>
        </View>
      )}

      {headerTitle ? (
        <Text className="text-slate-100 font-extrabold text-sm flex-1 text-center" numberOfLines={1}>
          {headerTitle}
        </Text>
      ) : null}

      {headerRight ? (
        <View className="flex-shrink-0">{headerRight}</View>
      ) : canGoBack ? (
        <View className="flex-row items-center gap-1.5 bg-[#0C1526] px-2.5 py-1.5 rounded-full border border-white/[0.08]">
          <View className="w-1.5 h-1.5 rounded-full bg-[#00E5FF]" />
          <Text className="text-slate-300 font-extrabold text-[10px] tracking-widest uppercase">VEX</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-[#060B14] relative">
      {/* Subtle Atmospheric Ambient Backdrop (Zero Visual Clutter) */}
      <View
        pointerEvents="none"
        className="absolute inset-0 z-0 overflow-hidden"
        style={
          Platform.OS === 'web'
            ? {
                position: 'fixed',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundImage:
                  'radial-gradient(620px circle at 12% -6%, rgba(0, 229, 255, 0.11), transparent 60%), radial-gradient(520px circle at 92% 96%, rgba(255, 94, 54, 0.08), transparent 58%)'
              }
            : { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }
        }
      >
        {Platform.OS !== 'web' ? (
          <>
            <View
              style={{
                position: 'absolute',
                top: -120,
                left: -90,
                width: 320,
                height: 320,
                borderRadius: 160,
                backgroundColor: 'rgba(0, 229, 255, 0.07)'
              }}
            />
            <View
              style={{
                position: 'absolute',
                bottom: -100,
                right: -80,
                width: 280,
                height: 280,
                borderRadius: 140,
                backgroundColor: 'rgba(255, 94, 54, 0.06)'
              }}
            />
          </>
        ) : null}
      </View>

      {/* Main Content Layout Overlay */}
      <KeyboardAvoidingView
        className="flex-1 relative z-10"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}
      >
        {scrollable ? (
          <ScrollView
            className="flex-1"
            style={Platform.OS === 'web' ? { flex: 1, minHeight: '100%', overflowY: 'auto' } : { flex: 1 }}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: hideBottomNav ? 36 : 116 }}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
            showsVerticalScrollIndicator={showsVerticalScrollIndicator}
          >
            <View className={`w-full self-center max-w-2xl px-4 md:px-6 py-2 ${className}`}>
              {headerBar}
              <View className="flex-1 w-full">
                {children}
              </View>
            </View>
          </ScrollView>
        ) : (
          <View
            className={`flex-1 w-full self-center max-w-2xl px-4 md:px-6 py-2 ${className}`}
            style={{ paddingBottom: hideBottomNav ? 16 : 100 }}
          >
            {headerBar}
            <View className="flex-1 w-full min-h-0">
              {children}
            </View>
          </View>
        )}

        {!hideBottomNav && navigation && <BottomNav navigation={navigation} activeRoute={route?.name} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
