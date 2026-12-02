/**
 * LoginScreen — matches the web LoginPage.jsx minimal style with Lucide vector icons.
 */
import React, { useEffect, useState } from 'react';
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
import { Compass, ArrowRight, Server, SlidersHorizontal } from 'lucide-react-native';
import { Colors, Radius } from '../../theme';
import PolarisText from '../../components/PolarisText';
import ServerConfigModal from '../../components/ServerConfigModal';
import { useAuth } from '../../context/AuthContext';
import { getCurrentApiBase, subscribeApiBase } from '../../api';
import { router } from 'expo-router';

type Mode = 'login' | 'register';

export default function LoginScreen() {
  const { login, register, retrySession } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverUrl, setServerUrl] = useState(() => getCurrentApiBase().url);
  const [serverModalVisible, setServerModalVisible] = useState(false);

  useEffect(() => {
    return subscribeApiBase((url) => setServerUrl(url));
  }, []);

  const handleServerSaved = async () => {
    const restored = await retrySession();
    if (restored) {
      router.replace('/(tabs)');
    }
  };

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
      if (isNetworkError) {
        Alert.alert(
          'Cannot Connect to Server',
          `Could not reach ${serverUrl}.\nMake sure backend is running with --host 0.0.0.0 and Wi-Fi is set to Private.`,
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Configure Server', onPress: () => setServerModalVisible(true) },
          ]
        );
      } else {
        Alert.alert('Authentication Failed', detail || 'Please check your credentials.');
      }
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
              <Compass size={28} color={Colors.text} strokeWidth={1.7} />
            </View>
            <PolarisText style={styles.logoName}>POLARIS</PolarisText>
            <PolarisText variant="micro" dim tracking="widest" style={{ marginTop: 6 }}>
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
                    style={{ color: mode === m ? Colors.bg : Colors.textDim, letterSpacing: 1 }}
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
                <View style={styles.submitInner}>
                  <PolarisText style={styles.submitText}>
                    {mode === 'login' ? 'Sign In' : 'Create Account'}
                  </PolarisText>
                  <ArrowRight size={15} color={Colors.bg} strokeWidth={2.2} />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Server Config Trigger (zero rebuild IP/URL switching) */}
          <TouchableOpacity
            style={styles.serverPill}
            onPress={() => setServerModalVisible(true)}
            activeOpacity={0.75}
          >
            <Server size={13} color={Colors.textDim} />
            <PolarisText
              variant="micro"
              dim
              numberOfLines={1}
              style={styles.serverUrlText}
            >
              {serverUrl.replace(/^https?:\/\//, '')}
            </PolarisText>
            <View style={styles.serverEditBadge}>
              <SlidersHorizontal size={11} color={Colors.text} />
              <PolarisText variant="micro" style={{ fontSize: 9, letterSpacing: 0.6 }}>
                Server
              </PolarisText>
            </View>
          </TouchableOpacity>

          <PolarisText variant="micro" faint style={styles.footer}>
            Polaris — Study OS · v1.1
          </PolarisText>
        </ScrollView>
      </KeyboardAvoidingView>

      <ServerConfigModal
        visible={serverModalVisible}
        onClose={() => setServerModalVisible(false)}
        onSaved={handleServerSaved}
      />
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
    paddingVertical: 40,
  },
  logoArea: { alignItems: 'center', marginBottom: 32 },
  logoBox: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  logoName: {
    fontFamily: 'Outfit_800ExtraBold',
    fontSize: 22,
    lineHeight: 28,
    color: Colors.text,
    letterSpacing: 5,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.xxl,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    gap: 20,
  },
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
  submitBtn: {
    backgroundColor: Colors.text,
    borderRadius: Radius.md,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 12,
    color: Colors.bg,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  serverPill: {
    width: '100%',
    maxWidth: 380,
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  serverUrlText: {
    flex: 1,
    textTransform: 'none',
    letterSpacing: 0,
  },
  serverEditBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.white10,
  },
  footer: {
    marginTop: 22,
  },
});
