/**
 * ShieldAppsModal — Pick which Android apps are classified as Distracting/Productive
 * and toggle which apps get blocked by Focus Shield during Focus sessions.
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
  resolveEffectiveBlockedPackages,
  saveAppOverride,
  saveBlockedPackages,
} from '../services/appClassifier';
import { tracking } from '../api';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved?: (blockedCount: number) => void;
}

const CATEGORIES: AppCategory[] = ['distracting', 'neutral', 'productive'];

export default function ShieldAppsModal({ visible, onClose, onSaved }: Props) {
  const [apps, setApps] = useState<InstalledAppInfo[]>([]);
  const [blockedSet, setBlockedSet] = useState<Set<string>>(new Set());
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
        const blocked = await resolveEffectiveBlockedPackages(installed);
        setApps(installed);
        setOverrides(ovr);
        setBlockedSet(new Set(blocked));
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
      const aBlocked = blockedSet.has(a.packageName) ? 1 : 0;
      const bBlocked = blockedSet.has(b.packageName) ? 1 : 0;
      if (aBlocked !== bBlocked) return bBlocked - aBlocked;
      return a.appName.localeCompare(b.appName);
    });
  }, [apps, blockedSet, query]);

  const toggleBlocked = async (pkg: string) => {
    const next = new Set(blockedSet);
    if (next.has(pkg)) next.delete(pkg);
    else next.add(pkg);
    setBlockedSet(next);
    await saveBlockedPackages(Array.from(next));
    onSaved?.(next.size);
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
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <View>
            <PolarisText variant="h2">App Shield & Rules</PolarisText>
            <PolarisText variant="micro" dim style={{ marginTop: 2 }}>
              {blockedSet.size} apps guarded during Focus Mode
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
            <PolarisText variant="h3" style={{ marginBottom: 8 }}>
              Development Build Required
            </PolarisText>
            <PolarisText variant="caption" dim style={{ textAlign: 'center' }}>
              Expo Go cannot list installed phone apps or show blocking overlays.
              Build and install the Polaris Android Dev Build APK to manage all
              installed games and social apps here.
            </PolarisText>
          </View>
        ) : (
          <>
            <View style={styles.searchWrap}>
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search installed apps or games..."
                placeholderTextColor={Colors.textFaint}
                autoCapitalize="none"
                autoCorrect={false}
              />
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
                  const isBlocked = blockedSet.has(item.packageName);
                  const catColor =
                    cat === 'productive'
                      ? Colors.greenBright
                      : cat === 'distracting'
                      ? Colors.red
                      : Colors.textFaint;

                  return (
                    <View style={styles.row}>
                      <View style={styles.rowInfo}>
                        <PolarisText style={styles.appName} numberOfLines={1}>
                          {item.appName}
                        </PolarisText>
                        <PolarisText variant="caption" faint numberOfLines={1}>
                          {item.packageName}
                        </PolarisText>
                      </View>

                      <TouchableOpacity
                        style={[styles.catBadge, { borderColor: `${catColor}40` }]}
                        onPress={() => cycleCategory(item)}
                      >
                        <PolarisText
                          variant="micro"
                          style={{ color: catColor, fontSize: 9 }}
                        >
                          {cat}
                        </PolarisText>
                      </TouchableOpacity>

                      <Switch
                        value={isBlocked}
                        onValueChange={() => toggleBlocked(item.packageName)}
                        trackColor={{
                          false: Colors.zinc800,
                          true: `${Colors.green}70`,
                        }}
                        thumbColor={isBlocked ? Colors.greenBright : Colors.zinc600}
                      />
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
  },
  doneBtn: {
    backgroundColor: Colors.text,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  searchWrap: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  searchInput: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: 'Outfit_400Regular',
    fontSize: 13,
    color: Colors.text,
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
  rowInfo: { flex: 1, gap: 2 },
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
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
});
