import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, Image } from 'react-native';
import { postJson } from '../services/api';
import { saveUser } from '../services/user';
import ScreenLayout from '../components/ScreenLayout';
import { friendlyError, logError } from '../services/errorHandling';

export default function AuthScreen({ navigation, route }) {
  const [mode, setMode] = useState('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  function switchMode(nextMode) {
    setMode(nextMode);
    setMessage('');
  }

  async function handleSubmit() {
    try {
      setLoading(true);
      setMessage('');
      const trimmedName = name.trim();
      const trimmedEmail = email.trim();
      const trimmedPhone = phone.trim();
      const endpoint = mode === 'signup' ? '/auth/signup' : '/auth/login';
      const body = mode === 'signup'
        ? { name: trimmedName, email: trimmedEmail, phone: trimmedPhone, password }
        : { email: trimmedEmail, password };
      if (mode === 'signup') {
        if (!password || password.length < 6) throw new Error('Password must be at least 6 characters');
        if (password !== confirmPassword) throw new Error('Passwords do not match');
      }
      const result = await postJson(endpoint, body);
      await saveUser({ ...result.user, accessToken: result.accessToken });
      navigation.replace('Home');
    } catch (error) {
      logError('Authentication', error);
      setMessage(friendlyError(error, 'Authentication failed. Please check your details and try again.'));
    } finally {
      setLoading(false);
    }
  }

  const strengthInfo = passwordStrength(password);
  const submitDisabled = loading || !canSubmit(mode, name, email, password, confirmPassword);

  return (
    <ScreenLayout navigation={navigation} route={route} hideBottomNav={true}>
      <View className="flex-1 justify-center py-4">
        <View className="w-full max-w-md self-center bg-[#0C1424] rounded-3xl overflow-hidden border border-white/[0.10] shadow-2xl">
          <View className="h-1 w-full bg-[#00E5FF]" />
          <View className="p-6 md:p-7">

            {/* Brand Header */}
            <View className="items-center mb-6">
              <View className="w-14 h-14 rounded-2xl bg-[#121D33] border border-white/[0.12] items-center justify-center mb-3.5 overflow-hidden">
                <Image
                  source={require('../../assets/icon.png')}
                  resizeMode="contain"
                  style={{ width: 42, height: 42, borderRadius: 10 }}
                />
              </View>
              <Text className="text-2xl font-extrabold text-white tracking-tight">
                {mode === 'signup' ? 'Join VexRide' : 'Welcome back'}
              </Text>
              <Text className="text-slate-400 text-xs text-center mt-1 leading-5">
                {mode === 'signup'
                  ? 'Share routes, split fares, and travel with verified riders'
                  : 'Sign in to continue your trips and chats'}
              </Text>
            </View>

            {/* Mode Switcher Tabs */}
            <View className="flex-row bg-[#070D19] p-1 rounded-2xl border border-white/[0.08] mb-6">
              <TouchableOpacity
                className={`flex-1 py-2.5 rounded-xl items-center ${mode === 'signup' ? 'bg-[#00E5FF]' : ''}`}
                onPress={() => switchMode('signup')}
              >
                <Text className={`font-extrabold text-xs ${mode === 'signup' ? 'text-[#060B14]' : 'text-slate-400'}`}>
                  Create Account
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                className={`flex-1 py-2.5 rounded-xl items-center ${mode === 'login' ? 'bg-[#00E5FF]' : ''}`}
                onPress={() => switchMode('login')}
              >
                <Text className={`font-extrabold text-xs ${mode === 'login' ? 'text-[#060B14]' : 'text-slate-400'}`}>
                  Log In
                </Text>
              </TouchableOpacity>
            </View>

            {/* Signup Specific Fields */}
            {mode === 'signup' ? (
              <>
                <View className="mb-4">
                  <Text className="text-slate-300 text-xs font-bold mb-1.5">Full Name</Text>
                  <TextInput
                    className="bg-[#121D33] rounded-2xl px-4 py-3.5 text-white border border-white/[0.10] focus:border-[#00E5FF] text-sm font-semibold"
                    placeholder="Kwame Mensah"
                    placeholderTextColor="#64748B"
                    value={name}
                    onChangeText={setName}
                  />
                </View>

                <View className="mb-4">
                  <Text className="text-slate-300 text-xs font-bold mb-1.5">Phone Number</Text>
                  <TextInput
                    className="bg-[#121D33] rounded-2xl px-4 py-3.5 text-white border border-white/[0.10] focus:border-[#00E5FF] text-sm font-semibold"
                    placeholder="+233 24 123 4567"
                    placeholderTextColor="#64748B"
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                  />
                </View>
              </>
            ) : null}

            {/* Email Field */}
            <View className="mb-4">
              <Text className="text-slate-300 text-xs font-bold mb-1.5">Email Address</Text>
              <TextInput
                className="bg-[#121D33] rounded-2xl px-4 py-3.5 text-white border border-white/[0.10] focus:border-[#00E5FF] text-sm font-semibold"
                placeholder="you@example.com"
                placeholderTextColor="#64748B"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>

            {/* Password Field */}
            <View className="mb-4">
              <Text className="text-slate-300 text-xs font-bold mb-1.5">Password</Text>
              <View className="relative justify-center">
                <TextInput
                  className="bg-[#121D33] rounded-2xl px-4 py-3.5 text-white border border-white/[0.10] focus:border-[#00E5FF] text-sm font-semibold pr-16"
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                  placeholderTextColor="#64748B"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                />
                <TouchableOpacity className="absolute right-4 py-1" onPress={() => setShowPassword((s) => !s)}>
                  <Text className="text-[#00E5FF] font-bold text-xs">{showPassword ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Confirm Password + Strength */}
            {mode === 'signup' ? (
              <>
                <View className="mb-3">
                  <Text className="text-slate-300 text-xs font-bold mb-1.5">Confirm Password</Text>
                  <View className="relative justify-center">
                    <TextInput
                      className="bg-[#121D33] rounded-2xl px-4 py-3.5 text-white border border-white/[0.10] focus:border-[#00E5FF] text-sm font-semibold pr-16"
                      placeholder="Repeat password"
                      placeholderTextColor="#64748B"
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                      secureTextEntry={!showConfirmPassword}
                    />
                    <TouchableOpacity className="absolute right-4 py-1" onPress={() => setShowConfirmPassword((s) => !s)}>
                      <Text className="text-[#00E5FF] font-bold text-xs">{showConfirmPassword ? 'Hide' : 'Show'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {password ? (
                  <View className="mb-4">
                    <View className="flex-row justify-between items-center mb-1.5">
                      <Text className="text-slate-400 text-[11px] font-semibold">Password strength</Text>
                      <Text className={`text-[11px] font-bold ${strengthInfo.color}`}>{strengthInfo.label}</Text>
                    </View>
                    <View className="h-1.5 w-full bg-white/[0.08] rounded-full overflow-hidden">
                      <View className={`h-full ${strengthInfo.width} ${strengthInfo.bgColor}`} />
                    </View>
                    {password.length < 6 ? (
                      <Text className="text-[#FF8C73] text-[11px] font-semibold mt-1.5">
                        Password must be at least 6 characters.
                      </Text>
                    ) : confirmPassword && password !== confirmPassword ? (
                      <Text className="text-[#FF8C73] text-[11px] font-semibold mt-1.5">
                        Passwords do not match.
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </>
            ) : null}

            {/* Error Notification */}
            {message ? (
              <View className="bg-[#FF5E36]/15 border border-[#FF5E36]/35 p-3.5 rounded-2xl mb-4">
                <Text className="text-[#FF9B83] font-semibold text-xs text-center leading-4">{message}</Text>
              </View>
            ) : null}

            {/* Submit Button */}
            <TouchableOpacity
              className={`py-4 rounded-2xl mt-2 items-center ${
                submitDisabled ? 'bg-[#FF5E36]/35' : 'bg-[#FF5E36] active:opacity-90'
              }`}
              onPress={handleSubmit}
              disabled={submitDisabled}
            >
              {loading ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text className="text-white font-extrabold text-base tracking-wide">
                  {mode === 'signup' ? 'Create Account' : 'Log In'}
                </Text>
              )}
            </TouchableOpacity>

            {/* Footer Switch */}
            <TouchableOpacity className="mt-5 items-center py-1" onPress={() => switchMode(mode === 'signup' ? 'login' : 'signup')}>
              <Text className="text-slate-400 font-semibold text-xs">
                {mode === 'signup' ? 'Already have an account? ' : 'New to VexRide? '}
                <Text className="text-[#00E5FF] font-extrabold">
                  {mode === 'signup' ? 'Log In' : 'Sign Up'}
                </Text>
              </Text>
            </TouchableOpacity>

          </View>
        </View>
      </View>
    </ScreenLayout>
  );
}

function passwordStrength(pw) {
  if (!pw) return { label: '', width: 'w-0', color: 'text-white', bgColor: 'bg-white' };
  let score = 0;
  if (pw.length >= 6) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { label: 'Weak', width: 'w-1/3', color: 'text-[#FF5E36]', bgColor: 'bg-[#FF5E36]' };
  if (score === 2) return { label: 'Okay', width: 'w-2/3', color: 'text-amber-400', bgColor: 'bg-amber-400' };
  return { label: 'Strong', width: 'w-full', color: 'text-emerald-400', bgColor: 'bg-emerald-400' };
}

function canSubmit(mode, name, email, password, confirm) {
  const hasEmail = Boolean(email.trim());
  if (mode === 'login') return hasEmail && Boolean(password);
  return Boolean(name.trim()) && hasEmail && Boolean(password) && Boolean(confirm) && password === confirm && password.length >= 6;
}
