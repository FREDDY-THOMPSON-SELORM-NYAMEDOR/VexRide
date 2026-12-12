import React, { useEffect, useState } from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import { subscribeAlerts } from '../services/alert';

export default function AppAlertHost() {
  const [queue, setQueue] = useState([]);

  useEffect(() => subscribeAlerts((alert) => {
    setQueue((current) => [...current, alert]);
  }), []);

  const currentAlert = queue[0] || null;

  function dismiss(button) {
    setQueue((current) => current.slice(1));
    if (typeof button?.onPress === 'function') {
      button.onPress();
    }
  }

  function handleBackDismiss() {
    if (!currentAlert) return;
    const cancelButton = currentAlert.buttons.find((btn) => btn.style === 'cancel') || currentAlert.buttons[0];
    dismiss(cancelButton);
  }

  return (
    <Modal
      visible={Boolean(currentAlert)}
      transparent
      animationType="fade"
      onRequestClose={handleBackDismiss}
    >
      <View className="flex-1 bg-black/75 items-center justify-center px-5">
        <View className="w-full max-w-sm bg-[#0b172a] border border-[#00f2fe]/35 rounded-3xl p-6 shadow-2xl">
          <Text className="text-white text-lg font-black">{currentAlert?.title}</Text>
          {currentAlert?.message ? (
            <Text className="text-[#c9e5f4] text-sm leading-5 mt-2">{currentAlert.message}</Text>
          ) : null}
          <View className={`mt-5 gap-2.5 ${currentAlert?.buttons?.length === 2 ? 'flex-row' : 'flex-col'}`}>
            {(currentAlert?.buttons || []).map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';
              const isPrimary = !isCancel && !isDestructive && (
                currentAlert.buttons.length === 1 || index === currentAlert.buttons.length - 1
              );

              return (
                <TouchableOpacity
                  key={`${button.text || 'btn'}-${index}`}
                  accessibilityRole="button"
                  className={`py-3.5 px-4 rounded-2xl items-center ${currentAlert.buttons.length === 2 ? 'flex-1' : 'w-full'} ${
                    isDestructive
                      ? 'bg-[#ff5e36]'
                      : isPrimary
                        ? 'bg-[#00f2fe]'
                        : 'bg-white/[0.08] border border-white/[0.15]'
                  }`}
                  onPress={() => dismiss(button)}
                >
                  <Text
                    className={`font-black text-xs text-center ${
                      isPrimary
                        ? 'text-[#061426]'
                        : isDestructive
                          ? 'text-white'
                          : 'text-[#c9e5f4]'
                    }`}
                  >
                    {button.text || 'OK'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}
