/**
 * LoginScreen — matches the web LoginPage.jsx minimal style.
 */
import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, Radius, Spacing, Typography } from '../../theme';
import PolarisText from '../../components/PolarisText';
import { useAuth } from '../../context/AuthContext';
import { API_BASE } from '../../api';
import { router } from 'expo-router';

type Mode = 'login' | 'register';

export default function LoginScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!email || !password) return;
    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        if (!username) return;
        await register(email, username, password);
      }
      router.replace('/(tabs)');
    } catch (e: any) {
      const detail = e?.response?.data?.detail;
      const isNetworkError = !e?.response;
      Alert.alert(
        isNetworkError ? 'Cannot Connect to Server' : 'Authentication Failed',
        isNetworkError
          ? `Could not reach ${API_BASE}.\nMake sure backend is running with --host 0.0.0.0 and your phone is on the same Wi-Fi.`
          : detail || 'Please check your credentials.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          {/* Logo */}
          <View style={styles.logoArea}>
            <View style={styles.logoBox}>
              <PolarisText style={styles.logoMark}>⬟</PolarisText>
            </View>
            <PolarisText style={styles.logoName}>POLARIS</PolarisText>
            <PolarisText variant="micro" dim tracking="widest" style={{ marginTop: 4 }}>
              Life Operating System
            </PolarisText>
          </View>

          {/* Card */}
          <View style={styles.card}>
            {/* Mode toggle */}
            <View style={styles.modeToggle}>
              {(['login', 'register'] as Mode[]).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.modeBtn, mode === m && styles.modeBtnActive]}
                  onPress={() => setMode(m)}
                >
                  <PolarisText
                    variant="micro"
                    style={{ color: mode === m ? Colors.bg : Colors.textFaint, letterSpacing: 1 }}
                  >
                    {m === 'login' ? 'Sign In' : 'Register'}
                  </PolarisText>
                </TouchableOpacity>
              ))}
            </View>

            {/* Fields */}
            <View style={styles.fields}>
              <View style={styles.fieldGroup}>
                <PolarisText variant="micro" dim style={styles.fieldLabel}>
                  Email
                </PolarisText>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="your@email.com"
                  placeholderTextColor={Colors.textFaint}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              {mode === 'register' && (
                <View style={styles.fieldGroup}>
                  <PolarisText variant="micro" dim style={styles.fieldLabel}>
                    Username
                  </PolarisText>
                  <TextInput
                    style={styles.input}
                    value={username}
                    onChangeText={setUsername}
                    placeholder="your_username"
                    placeholderTextColor={Colors.textFaint}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
              )}

              <View style={styles.fieldGroup}>
                <PolarisText variant="micro" dim style={styles.fieldLabel}>
                  Password
                </PolarisText>
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={Colors.textFaint}
                  secureTextEntry
                />
              </View>
            </View>

            {/* Submit */}
            <TouchableOpacity
              style={styles.submitBtn}
              onPress={submit}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={Colors.bg} />
              ) : (
                <PolarisText style={styles.submitText}>
                  {mode === 'login' ? 'Sign In →' : 'Create Account →'}
                </PolarisText>
              )}
            </TouchableOpacity>
          </View>

          <PolarisText variant="micro" faint style={styles.footer}>
            Polaris — Study OS · v1.0
          </PolarisText>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
  },

  // Logo
  logoArea: { alignItems: 'center', marginBottom: 40 },
  logoBox: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  logoMark: {
    fontSize: 28,
    color: Colors.text,
  },
  logoName: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 22,
    color: Colors.text,
    letterSpacing: 6,
  },

  // Card
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 28,
    gap: 20,
  },

  // Mode toggle
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: Colors.white05,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    padding: 4,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: Colors.text },

  // Fields
  fields: { gap: 14 },
  fieldGroup: { gap: 6 },
  fieldLabel: { paddingLeft: 2 },
  input: {
    backgroundColor: Colors.bgAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontFamily: 'Outfit_400Regular',
    fontSize: 14,
    color: Colors.text,
  },

  // Submit
  submitBtn: {
    backgroundColor: Colors.text,
    borderRadius: Radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
    color: Colors.bg,
    letterSpacing: 1,
  },

  footer: { marginTop: 32 },
});
