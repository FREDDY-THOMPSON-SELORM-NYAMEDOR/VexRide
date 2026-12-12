import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Linking } from 'react-native';
import { postJson, getJson } from '../services/api';
import { onSocket } from '../services/socket';
import ScreenLayout from '../components/ScreenLayout';
import { getStoredUser } from '../services/user';
import { CardIcon, InfoIcon, LockIcon, CheckIcon } from '../components/Icons';
import { friendlyError, logError } from '../services/errorHandling';

export default function PaymentScreen({ navigation, route }) {
  const amount = route.params?.amount || 24;
  const matchId = route.params?.matchId;
  const paymentType = route.params?.paymentType || 'match';
  const groupId = route.params?.groupId;
  const groupMemberId = route.params?.groupMemberId;
  const groupTitle = route.params?.groupTitle;
  const share = Math.round(amount / 2);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Ready to pay');
  const [reference, setReference] = useState('');
  const [paymentUrl, setPaymentUrl] = useState('');
  const [currentUser, setCurrentUser] = useState(null);

  useEffect(() => {
    let active = true;
    getStoredUser().then((user) => {
      if (active) setCurrentUser(user);
    });
    const clean1 = onSocket('paymentStatus', ({ status }) => setStatusMessage(`Payment update: ${status}`));
    const cleanGroup = onSocket('groupPaymentStatus', ({ status }) => setStatusMessage(`Group payment update: ${status}`));
    const cleanVerified = onSocket('groupMemberVerified', () => setStatusMessage('Group membership verified.'));
    return () => { active = false; clean1(); cleanGroup(); cleanVerified(); };
  }, []);

  async function handlePaystack() {
    if (!currentUser?.id) {
      setStatusMessage('Please sign in to start a payment.');
      return;
    }
    try {
      setLoading(true);
      setStatusMessage('Initializing payment...');
      const payload = paymentType === 'group'
        ? { groupId, groupMemberId, userId: currentUser.id, amount }
        : { matchId, userId: currentUser.id, amount };
      const data = await postJson('/processPayment', payload);
      if (!data.authorizationUrl) {
        throw new Error('Payment checkout link was not returned.');
      }
      setReference(data.reference);
      setPaymentUrl(data.authorizationUrl);
      setStatusMessage('Opening Paystack checkout...');
      await Linking.openURL(data.authorizationUrl);
    } catch (err) {
      logError('Initialize payment', err);
      setStatusMessage(friendlyError(err, 'Payment could not be started. Please try again.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify() {
    if (!reference) {
      setStatusMessage('Please start payment first.');
      return;
    }
    try {
      setLoading(true);
      setStatusMessage('Verifying payment...');
      const result = await getJson(`/verifyPayment/${encodeURIComponent(reference)}`);
      const status = result.payment.status;
      setStatusMessage(status === 'success' ? 'Payment verified!' : 'Payment failed.');
      if (status === 'success' && paymentType !== 'group') {
        setStatusMessage('Payment verified successfully.');
      }
      if (status === 'success' && paymentType === 'group') navigation.goBack();
    } catch (err) {
      logError('Verify payment', err);
      setStatusMessage(friendlyError(err, 'Payment verification failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  }

  const payableAmount = paymentType === 'group' ? amount : share;

  return (
    <ScreenLayout navigation={navigation} route={route} headerTitle="Checkout">
      <View className="w-full max-w-md self-center py-1">

        {/* Header */}
        <View className="flex-row items-center gap-3 mb-5 px-0.5">
          <View className="w-11 h-11 rounded-2xl bg-[#00E5FF]/[0.14] border border-[#00E5FF]/25 items-center justify-center">
            <CardIcon size={20} color="#00E5FF" />
          </View>
          <View className="flex-1 min-w-0">
            <Text className="text-xl font-extrabold text-white">Paystack Checkout</Text>
            <Text className="text-slate-400 text-xs" numberOfLines={1}>
              {groupTitle || 'Secure instant payment verification'}
            </Text>
          </View>
        </View>

        {/* Fare Breakdown Card */}
        <View className="bg-[#0C1424] rounded-3xl overflow-hidden border border-white/[0.10] shadow-2xl mb-4">
          <View className="h-1 w-full bg-[#00E5FF]" />
          <View className="p-5">
            <View className="flex-row justify-between items-center pb-4 mb-4 border-b border-white/[0.08]">
              <View>
                <Text className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                  {paymentType === 'group' ? 'Crew Share' : 'Total Ride Fare'}
                </Text>
                <Text className="text-2xl font-black text-white mt-0.5">GHS {amount}</Text>
              </View>
              <View className="bg-[#00E5FF]/12 border border-[#00E5FF]/25 px-3 py-1 rounded-full">
                <Text className="text-[#00E5FF] font-extrabold text-[10px] uppercase">
                  {paymentType === 'group' ? 'Group Seat' : '50/50 Split'}
                </Text>
              </View>
            </View>

            <View className="flex-row justify-between items-center bg-[#121D33] px-4 py-3.5 rounded-2xl border border-white/[0.07]">
              <Text className="text-slate-300 text-xs font-bold">Amount Due Now</Text>
              <Text className="text-[#00E5FF] text-lg font-black">GHS {payableAmount}</Text>
            </View>
          </View>
        </View>

        {/* Status Card */}
        <View className="bg-[#0C1424] border border-white/[0.09] px-4 py-3.5 rounded-2xl mb-4 flex-row items-center gap-3">
          <View className="w-2.5 h-2.5 rounded-full bg-[#00E5FF]" />
          <View className="flex-1 min-w-0">
            <Text className="text-slate-400 text-[10px] uppercase font-bold">Status</Text>
            <Text className="text-white text-xs font-bold mt-0.5">{statusMessage}</Text>
          </View>
        </View>

        {/* Paystack Test Card Hint */}
        <View className="bg-[#0C1424] border border-white/[0.07] px-4 py-3 rounded-2xl mb-5 flex-row items-center gap-2.5">
          <InfoIcon size={15} color="#94A3B8" />
          <View className="flex-1 min-w-0">
            <Text className="text-slate-400 text-[10px] font-bold uppercase">Sandbox Test Card</Text>
            <Text className="text-slate-200 text-xs font-bold tracking-wider mt-0.5">4084 4084 0840 8408</Text>
          </View>
        </View>

        {/* Primary Pay Action */}
        <TouchableOpacity
          className={`py-4 rounded-2xl items-center mb-3 flex-row justify-center gap-2 ${
            loading ? 'bg-[#FF5E36]/50' : 'bg-[#FF5E36] active:opacity-90'
          }`}
          onPress={handlePaystack}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <>
              <LockIcon size={15} color="#ffffff" />
              <Text className="text-white font-extrabold text-sm md:text-base tracking-wide">
                Pay GHS {payableAmount} with Paystack
              </Text>
            </>
          )}
        </TouchableOpacity>

        {/* Secondary Verify Action */}
        <TouchableOpacity
          className={`py-3.5 rounded-2xl items-center flex-row justify-center gap-2 border ${
            !reference
              ? 'bg-[#0C1424] border-white/[0.08]'
              : 'bg-[#00E5FF]/12 border-[#00E5FF]/35'
          }`}
          onPress={handleVerify}
          disabled={loading || !reference}
        >
          <CheckIcon size={15} color={!reference ? '#64748B' : '#00E5FF'} />
          <Text className={`font-extrabold text-xs md:text-sm ${!reference ? 'text-slate-500' : 'text-[#00E5FF]'}`}>
            {reference ? 'Verify Payment Transaction' : 'Start payment before verifying'}
          </Text>
        </TouchableOpacity>

        {paymentUrl ? (
          <Text className="text-slate-400 text-[11px] text-center mt-3 font-medium">
            Checkout opened in your browser. Tap Verify once complete.
          </Text>
        ) : null}

      </View>
    </ScreenLayout>
  );
}
