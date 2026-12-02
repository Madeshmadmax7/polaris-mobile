/**
 * ServerConfigModal — Change, test, or auto-discover the Polaris backend URL
 * directly inside the app (zero hardcoding, zero APK rebuilds).
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertCircle,
  CheckCircle2,
  Radar,
  RotateCcw,
  Server,
  Usb,
  Wifi,
  X,
} from 'lucide-react-native';
import { Colors, Radius } from '../theme';
import PolarisText from './PolarisText';
import {
  BackendUrlSource,
  ConnectionTestResult,
  discoverBackendServerUrl,
  getCurrentApiBase,
  getExpoDevServerHost,
  normalizeBackendUrl,
  resetStoredBackendUrl,
  setStoredBackendUrl,
  testBackendConnection,
} from '../api';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved?: (savedUrl: string) => void;
}

const SOURCE_LABELS: Record<BackendUrlSource, string> = {
  saved: 'Custom Saved',
  env: 'Environment',
  expo: 'Expo LAN Auto',
  discovered: 'Auto-Discovered',
  default: 'USB / Default',
};

export default function ServerConfigModal({ visible, onClose, onSaved }: Props) {
  const [input, setInput] = useState('');
  const [source, setSource] = useState<BackendUrlSource>('default');
  const [testing, setTesting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  const expoHost = useMemo(() => getExpoDevServerHost(), []);
  const previewUrl = useMemo(() => normalizeBackendUrl(input), [input]);

  useEffect(() => {
    if (!visible) return;
    const current = getCurrentApiBase();
    setInput(current.url);
    setSource(current.source);
    setTestResult(null);
    setScanMessage(null);
  }, [visible]);

  const runTest = async (urlOverride?: string) => {
    const candidate = normalizeBackendUrl(urlOverride ?? input);
    if (!candidate) {
      setTestResult({ ok: false, url: '', latencyMs: 0, error: 'Enter an IP or URL first.' });
      return null;
    }
    setTesting(true);
    setScanMessage(null);
    try {
      const res = await testBackendConnection(candidate);
      setTestResult(res);
      return res;
    } finally {
      setTesting(false);
    }
  };

  const handleAutoFind = async () => {
    setScanning(true);
    setScanMessage(null);
    setTestResult(null);
    try {
      const found = await discoverBackendServerUrl();
      if (found) {
        setInput(found);
        setTestResult({ ok: true, url: found, latencyMs: 0 });
        setScanMessage(`Found active backend at ${found}`);
      } else {
        setScanMessage(
          'No backend found on Wi-Fi / Hotspot / USB. Check --host 0.0.0.0 and Windows Firewall (Private network).'
        );
      }
    } finally {
      setScanning(false);
    }
  };

  const handleSave = async () => {
    const normalized = normalizeBackendUrl(input);
    if (!normalized) {
      setTestResult({ ok: false, url: '', latencyMs: 0, error: 'Please enter a valid IP or URL.' });
      return;
    }
    setSaving(true);
    try {
      const saved = await setStoredBackendUrl(normalized, scanMessage ? 'discovered' : 'saved');
      onSaved?.(saved);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      const resolved = await resetStoredBackendUrl();
      setInput(resolved.url);
      setSource(resolved.source);
      setTestResult(null);
      setScanMessage(`Reset to ${SOURCE_LABELS[resolved.source]}: ${resolved.url}`);
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = (presetUrl: string) => {
    setInput(presetUrl);
    setTestResult(null);
    setScanMessage(null);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconBox}>
                <Server size={18} color={Colors.text} />
              </View>
              <View>
                <PolarisText variant="h3">Backend Server</PolarisText>
                <PolarisText variant="micro" dim style={{ marginTop: 2 }}>
                  {SOURCE_LABELS[source]}
                </PolarisText>
              </View>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <X size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {/* Explanation */}
            <View style={styles.infoBanner}>
              <PolarisText variant="caption" muted>
                Enter your laptop&apos;s Wi-Fi / Hotspot IP (e.g.{' '}
                <PolarisText variant="caption" style={{ color: Colors.text }}>
                  192.168.1.10
                </PolarisText>
                ), an ngrok URL, or a hosted URL. Saved locally on device — no rebuild needed.
              </PolarisText>
            </View>

            {/* Input */}
            <View style={styles.fieldGroup}>
              <PolarisText variant="micro" dim style={{ paddingLeft: 2 }}>
                Server IP or URL
              </PolarisText>
              <TextInput
                style={styles.input}
                value={input}
                onChangeText={(txt) => {
                  setInput(txt);
                  setTestResult(null);
                }}
                placeholder="192.168.1.10 or https://..."
                placeholderTextColor={Colors.textFaint}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              {!!previewUrl && (
                <PolarisText variant="micro" dim numberOfLines={1} style={styles.previewText}>
                  Target: {previewUrl}
                </PolarisText>
              )}
            </View>

            {/* Quick Auto-Find Button */}
            <TouchableOpacity
              style={[styles.scanBtn, scanning && { opacity: 0.7 }]}
              onPress={handleAutoFind}
              disabled={scanning || testing || saving}
            >
              {scanning ? (
                <ActivityIndicator size="small" color={Colors.text} />
              ) : (
                <Radar size={16} color={Colors.greenBright} />
              )}
              <PolarisText style={styles.scanBtnText}>
                {scanning ? 'Scanning Wi-Fi / Hotspot...' : 'Auto-Find Laptop on Network'}
              </PolarisText>
            </TouchableOpacity>

            {/* Quick Presets */}
            <View style={styles.presetsSection}>
              <PolarisText variant="micro" dim style={{ marginBottom: 8 }}>
                Quick Presets
              </PolarisText>
              <View style={styles.presetRow}>
                {expoHost && (
                  <TouchableOpacity
                    style={styles.presetChip}
                    onPress={() => applyPreset(`http://${expoHost}:8000/api`)}
                  >
                    <Wifi size={13} color={Colors.textMuted} />
                    <PolarisText variant="caption" muted>
                      Expo Host ({expoHost})
                    </PolarisText>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => applyPreset('http://127.0.0.1:8000/api')}
                >
                  <Usb size={13} color={Colors.textMuted} />
                  <PolarisText variant="caption" muted>
                    USB ADB (127.0.0.1)
                  </PolarisText>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.presetChip}
                  onPress={() => applyPreset('http://10.0.2.2:8000/api')}
                >
                  <Server size={13} color={Colors.textMuted} />
                  <PolarisText variant="caption" muted>
                    Emulator (10.0.2.2)
                  </PolarisText>
                </TouchableOpacity>
              </View>
            </View>

            {/* Scan / Status Feedback */}
            {scanMessage && (
              <View style={styles.statusBox}>
                <PolarisText variant="caption" muted>
                  {scanMessage}
                </PolarisText>
              </View>
            )}

            {testResult && (
              <View
                style={[
                  styles.statusBox,
                  testResult.ok ? styles.statusSuccess : styles.statusError,
                ]}
              >
                {testResult.ok ? (
                  <CheckCircle2 size={16} color={Colors.greenBright} />
                ) : (
                  <AlertCircle size={16} color={Colors.red} />
                )}
                <View style={{ flex: 1 }}>
                  <PolarisText
                    variant="caption"
                    style={{ color: testResult.ok ? Colors.greenBright : Colors.red }}
                  >
                    {testResult.ok
                      ? `Connected (${testResult.latencyMs}ms)`
                      : testResult.error || 'Connection failed'}
                  </PolarisText>
                  {!testResult.ok && (
                    <PolarisText variant="micro" dim style={{ marginTop: 4, textTransform: 'none', letterSpacing: 0 }}>
                      Make sure uvicorn runs with --host 0.0.0.0 and Windows Wi-Fi profile is set to Private.
                    </PolarisText>
                  )}
                </View>
              </View>
            )}

            {/* Action Buttons */}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => runTest()}
                disabled={testing || scanning || saving}
              >
                {testing ? (
                  <ActivityIndicator size="small" color={Colors.text} />
                ) : (
                  <PolarisText style={styles.secondaryBtnText}>Test</PolarisText>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleSave}
                disabled={saving || scanning}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={Colors.bg} />
                ) : (
                  <PolarisText style={styles.primaryBtnText}>Save & Apply</PolarisText>
                )}
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.resetLink} onPress={handleReset} disabled={saving}>
              <RotateCcw size={13} color={Colors.textDim} />
              <PolarisText variant="caption" dim>
                Reset to Automatic Detection
              </PolarisText>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: Radius.md,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.white05,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    padding: 20,
    gap: 16,
  },
  infoBanner: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 14,
  },
  fieldGroup: {
    gap: 6,
  },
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
  previewText: {
    paddingLeft: 4,
    textTransform: 'none',
    letterSpacing: 0,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: `${Colors.green}50`,
    borderRadius: Radius.md,
    paddingVertical: 13,
  },
  scanBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
    color: Colors.text,
  },
  presetsSection: {
    marginTop: 2,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Colors.white05,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
  },
  statusSuccess: {
    borderColor: `${Colors.green}60`,
    backgroundColor: `${Colors.green}12`,
  },
  statusError: {
    borderColor: `${Colors.red}60`,
    backgroundColor: `${Colors.red}12`,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: Radius.md,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  secondaryBtnText: {
    fontFamily: 'Outfit_600SemiBold',
    fontSize: 13,
    color: Colors.text,
  },
  primaryBtn: {
    flex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: Radius.md,
    backgroundColor: Colors.text,
  },
  primaryBtnText: {
    fontFamily: 'Outfit_700Bold',
    fontSize: 13,
    color: Colors.bg,
    letterSpacing: 0.6,
  },
  resetLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
});
