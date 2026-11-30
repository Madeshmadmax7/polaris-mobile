/**
 * ShieldAppsModal — Manage which essential Android apps stay accessible during
 * Strict Focus Mode (WhatsApp, Teams, Phone, Camera, etc.) — everything else
 * is locked until the Focus timer ends.
 */
import React, { useEffect, useState, useMemo } from 'react';
import {
  Modal,
  View,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  FlatList,
  ActivityIndicator,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, X, ShieldCheck, RotateCcw, Lock } from 'lucide-react-native';
import PolarisUsage, {
  InstalledAppInfo,
  isPolarisUsageAvailable,
} from '../../modules/polaris-usage/src';
import { Colors, Radius } from '../theme';
import PolarisText from './PolarisText';
import {
  AppCategory,
  classifyMobileApp,
  getAppOverrides,
  resetFocusAllowedPackagesToDefaults,
  resolveEffectiveFocusAllowedPackages,
  saveAppOverride,
  saveFocusAllowedPackages,
} from '../services/appClassifier';
import { tracking } from '../api';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved?: (allowedCount: number) => void;
}

const CATEGORIES: AppCategory[] = ['productive', 'neutral', 'distracting'];

export default function ShieldAppsModal({ visible, onClose, onSaved }: Props) {
  const [apps, setApps] = useState<InstalledAppInfo[]>([]);
  const [allowedSet, setAllowedSet] = useState<Set<string>>(new Set());
  const [overrides, setOverrides] = useState<Record<string, AppCategory>>({});
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!visible) return;
    (async () => {
      setLoading(true);
      try {
        if (!isPolarisUsageAvailable || !PolarisUsage) {
          setApps([]);
          return;
        }
        const [installed, ovr] = await Promise.all([
          PolarisUsage.getInstalledApps(),
          getAppOverrides(),
        ]);
        const allowed = await resolveEffectiveFocusAllowedPackages(installed);
        setApps(installed);
        setOverrides(ovr);
        setAllowedSet(new Set(allowed));
      } finally {
        setLoading(false);
      }
    })();
  }, [visible]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? apps.filter(
          (a) =>
            a.appName.toLowerCase().includes(q) ||
            a.packageName.toLowerCase().includes(q)
        )
      : apps;

    return [...list].sort((a, b) => {
      const aAllowed = allowedSet.has(a.packageName) ? 1 : 0;
      const bAllowed = allowedSet.has(b.packageName) ? 1 : 0;
      if (aAllowed !== bAllowed) return bAllowed - aAllowed;
      return a.appName.localeCompare(b.appName);
    });
  }, [apps, allowedSet, query]);

  const toggleAllowed = async (pkg: string) => {
    const next = new Set(allowedSet);
    if (next.has(pkg)) next.delete(pkg);
    else next.add(pkg);
    setAllowedSet(next);
    await saveFocusAllowedPackages(Array.from(next));
    onSaved?.(next.size);
  };

  const handleResetDefaults = async () => {
    if (apps.length === 0) return;
    const defaults = await resetFocusAllowedPackagesToDefaults(apps);
    setAllowedSet(new Set(defaults));
    onSaved?.(defaults.length);
  };

  const cycleCategory = async (app: InstalledAppInfo) => {
    const current = classifyMobileApp(
      app.packageName,
      app.appName,
      app.androidCategory,
      overrides
    );
    const nextCat =
      CATEGORIES[(CATEGORIES.indexOf(current) + 1) % CATEGORIES.length];
    const updated = await saveAppOverride(app.packageName, nextCat);
    setOverrides(updated);
    tracking.setCategory(`mobile://${app.appName}`, nextCat).catch(() => {});
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <PolarisText variant="h2">Allowed Focus Apps</PolarisText>
            <PolarisText variant="micro" dim style={{ marginTop: 4 }}>
              {allowedSet.size} allowed · All other apps locked during Focus
            </PolarisText>
          </View>
          <TouchableOpacity style={styles.doneBtn} onPress={onClose}>
            <PolarisText variant="micro" style={{ color: Colors.bg }}>
              Done
            </PolarisText>
          </TouchableOpacity>
        </View>

        {!isPolarisUsageAvailable ? (
          <View style={styles.emptyWrap}>
            <Lock size={32} color={Colors.textDim} style={{ marginBottom: 12 }} />
            <PolarisText variant="h3" style={{ marginBottom: 8 }}>
              Development Build Required
            </PolarisText>
            <PolarisText variant="caption" dim style={{ textAlign: 'center' }}>
              Expo Go cannot inspect installed phone apps or render lock overlays.
              Install the Polaris Android APK to manage your strict Focus Allowlist.
            </PolarisText>
          </View>
        ) : (
          <>
            <View style={styles.bannerCard}>
              <ShieldCheck size={16} color={Colors.greenBright} />
              <PolarisText variant="caption" muted style={{ flex: 1 }}>
                Only toggled ON apps (e.g. WhatsApp, Teams, Phone, Camera) stay accessible until your Focus timer ends.
              </PolarisText>
            </View>

            <View style={styles.toolbar}>
              <View style={styles.searchWrap}>
                <Search size={15} color={Colors.textDim} />
                <TextInput
                  style={styles.searchInput}
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search apps or games..."
                  placeholderTextColor={Colors.textFaint}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {query.length > 0 && (
                  <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}>
                    <X size={15} color={Colors.textDim} />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity style={styles.resetBtn} onPress={handleResetDefaults}>
                <RotateCcw size={13} color={Colors.textMuted} />
                <PolarisText variant="micro" muted>
                  Essentials
                </PolarisText>
              </TouchableOpacity>
            </View>

            {loading ? (
              <View style={styles.emptyWrap}>
                <ActivityIndicator color={Colors.textFaint} />
              </View>
            ) : (
              <FlatList
                data={filtered}
                keyExtractor={(item) => item.packageName}
                contentContainerStyle={styles.listContent}
                renderItem={({ item }) => {
                  const cat = classifyMobileApp(
                    item.packageName,
                    item.appName,
                    item.androidCategory,
                    overrides
                  );
                  const isAllowed = allowedSet.has(item.packageName);
                  const catColor =
                    cat === 'productive'
                      ? Colors.greenBright
                      : cat === 'distracting'
                      ? Colors.red
                      : Colors.textDim;

                  return (
                    <View style={styles.row}>
                      <View style={styles.rowInfo}>
                        <PolarisText style={styles.appName} numberOfLines={1}>
                          {item.appName}
                        </PolarisText>
                        <View style={styles.subRow}>
                          <PolarisText
                            variant="caption"
                            faint
                            numberOfLines={1}
                            style={{ flexShrink: 1 }}
                          >
                            {item.packageName}
                          </PolarisText>
                        </View>
                      </View>

                      <TouchableOpacity
                        style={[styles.catBadge, { borderColor: `${catColor}40` }]}
                        onPress={() => cycleCategory(item)}
                      >
                        <PolarisText
                          variant="micro"
                          style={{ color: catColor, fontSize: 9, letterSpacing: 0.5 }}
                        >
                          {cat}
                        </PolarisText>
                      </TouchableOpacity>

                      <View style={styles.switchCol}>
                        <Switch
                          value={isAllowed}
                          onValueChange={() => toggleAllowed(item.packageName)}
                          trackColor={{
                            false: Colors.zinc800,
                            true: `${Colors.green}75`,
                          }}
                          thumbColor={isAllowed ? Colors.greenBright : Colors.zinc600}
                        />
                        <PolarisText
                          variant="micro"
                          style={{
                            fontSize: 8,
                            letterSpacing: 0.6,
                            color: isAllowed ? Colors.greenBright : Colors.textFaint,
                          }}
                        >
                          {isAllowed ? 'ALLOW' : 'LOCK'}
                        </PolarisText>
                      </View>
                    </View>
                  );
                }}
              />
            )}
          </>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
    gap: 12,
  },
  headerLeft: {
    flex: 1,
  },
  doneBtn: {
    backgroundColor: Colors.text,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radius.full,
  },
  bannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: 'rgba(34,197,94,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.2)',
    borderRadius: Radius.md,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  searchWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.text,
    paddingVertical: 0,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  rowInfo: { flex: 1, gap: 3 },
  subRow: { flexDirection: 'row', alignItems: 'center' },
  appName: {
    fontFamily: 'Outfit_500Medium',
    fontSize: 14,
    color: Colors.text,
  },
  catBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.full,
    borderWidth: 1,
    backgroundColor: Colors.white05,
  },
  switchCol: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 48,
    gap: 1,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
});
