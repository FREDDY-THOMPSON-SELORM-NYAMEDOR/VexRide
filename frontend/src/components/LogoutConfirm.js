import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Modal, ActivityIndicator } from 'react-native';
import { LogoutIcon } from './Icons';

export default function LogoutConfirm({ onLogout, loading = false, children, renderTrigger }) {
  const [visible, setVisible] = useState(false);
  function open() { if (!loading) setVisible(true); }

  return (
    <View>
      {renderTrigger ? renderTrigger({ open, disabled: loading }) : (
        <TouchableOpacity onPress={open} className="bg-[#FF5E36] px-4 py-2.5 rounded-xl flex-row items-center gap-2" disabled={loading}>
          {loading ? <ActivityIndicator color="white" /> : children ? children : (
            <>
              <LogoutIcon size={16} color="#ffffff" />
              <Text className="text-white font-bold text-sm">Logout</Text>
            </>
          )}
        </TouchableOpacity>
      )}

      <Modal transparent visible={visible} animationType="fade" onRequestClose={() => setVisible(false)}>
        <View className="flex-1 bg-black/75 justify-center items-center p-6">
          <View className="bg-[#0C1424] w-full max-w-sm rounded-3xl p-6 border border-white/[0.12] shadow-2xl">
            <View className="flex-row items-center gap-3 mb-3">
              <View className="w-10 h-10 rounded-2xl bg-[#FF5E36]/15 border border-[#FF5E36]/30 items-center justify-center">
                <LogoutIcon size={18} color="#FF5E36" />
              </View>
              <Text className="text-lg font-extrabold text-white">Sign out?</Text>
            </View>
            <Text className="text-slate-400 mb-6 leading-5 text-sm">
              You can sign back in anytime to view your rides, crews, and messages.
            </Text>
            <View className="flex-row gap-3">
              <TouchableOpacity
                onPress={() => setVisible(false)}
                className="flex-1 py-3.5 rounded-2xl bg-[#121D33] border border-white/[0.10] items-center"
              >
                <Text className="text-slate-200 font-bold text-sm">Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => { setVisible(false); await onLogout?.(); }}
                className="flex-1 bg-[#FF5E36] py-3.5 rounded-2xl items-center"
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="white" /> : <Text className="text-white font-extrabold text-sm">Sign Out</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
