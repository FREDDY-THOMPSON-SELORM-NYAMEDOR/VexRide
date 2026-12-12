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
        <View className="w-full max-w-sm bg-[#0C1424] border border-white/[0.12] rounded-3xl p-6 shadow-2xl">
          <Text className="text-white text-lg font-extrabold">{currentAlert?.title}</Text>
          {currentAlert?.message ? (
            <Text className="text-slate-300 text-sm leading-5 mt-2">{currentAlert.message}</Text>
          ) : null}
          <View className={`mt-6 gap-2.5 ${currentAlert?.buttons?.length === 2 ? 'flex-row' : 'flex-col'}`}>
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
                      ? 'bg-[#FF5E36]'
                      : isPrimary
                        ? 'bg-[#00E5FF]'
                        : 'bg-[#121D33] border border-white/[0.10]'
                  }`}
                  onPress={() => dismiss(button)}
                >
                  <Text
                    className={`font-extrabold text-xs text-center ${
                      isPrimary
                        ? 'text-[#060B14]'
                        : isDestructive
                          ? 'text-white'
                          : 'text-slate-200'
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
