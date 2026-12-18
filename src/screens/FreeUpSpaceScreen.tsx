import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  StyleSheet,
  Text,
  View,
} from "../rn";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { File } from "expo-file-system";
import { useTheme } from "../useTheme";
import {
  getFreeUpCandidates,
  getScreenshotSunsetCandidates,
  type PhotoRow,
} from "../lib/db";
import { formatBytes } from "../lib/format";
import { loadPrefs } from "../lib/settings";
import { AppBar, EmptyState } from "../components/ui";

// Listing or resolving a Telegram file is not a restore check. Keep this
// screen read-only until a full matching original can be verified.
type Candidate = PhotoRow & { local_uri: string };

function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function monthLabel(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTHS[parseInt(m, 10) - 1]} ${y}`;
}

export function FreeUpSpaceScreen({ navigation }: { navigation: any }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [checkProgress, setCheckProgress] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [sunsetIds, setSunsetIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const rows = await getFreeUpCandidates();
      const present: Candidate[] = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const uri = row.local_uri;
        if (uri && (uri.startsWith("file://") || uri.startsWith("content://"))) {
          try {
            if (new File(uri).exists) present.push({ ...row, local_uri: uri });
          } catch {}
        }
        if (i % 100 === 0) {
          setCheckProgress(`Checking ${i}/${rows.length} local copies…`);
          await new Promise((res) => setTimeout(res, 0));
        }
      }
      setCandidates(present);
      // Screenshot sunset (#7): when enabled, compute which of the visible
      // candidates are screenshots older than 30 days for the read-only list.
      try {
        const prefs = await loadPrefs();
        if (prefs.screenshotSunset) {
          const sunsetRows = await getScreenshotSunsetCandidates(30);
          const presentIds = new Set(present.map((c) => c.id));
          setSunsetIds(new Set(sunsetRows.map((r) => r.id).filter((id) => presentIds.has(id))));
        } else {
          setSunsetIds(new Set());
        }
      } catch {
        setSunsetIds(new Set());
      }
    } catch (e: any) {
      Alert.alert("Load failed", e?.message ?? "Could not list candidates.");
    } finally {
      setCheckProgress(null);
      setLoading(false);
    }
  }

  const totalBytes = useMemo(
    () => candidates.reduce((sum, c) => sum + (c.size ?? 0), 0),
    [candidates]
  );
  const sunsetCandidates = useMemo(
    () => candidates.filter((c) => sunsetIds.has(c.id)),
    [candidates, sunsetIds]
  );
  const sunsetBytes = useMemo(
    () => sunsetCandidates.reduce((sum, c) => sum + (c.size ?? 0), 0),
    [sunsetCandidates]
  );

  const sections = useMemo(() => {
    const byMonth = new Map<string, Candidate[]>();
    for (const c of candidates) {
      const k = monthKey(c.taken_at);
      const list = byMonth.get(k);
      if (list) list.push(c);
      else byMonth.set(k, [c]);
    }
    return Array.from(byMonth.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, items]) => ({
        key,
        label: monthLabel(key),
        items,
        bytes: items.reduce((s, c) => s + (c.size ?? 0), 0),
      }));
  }, [candidates]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <AppBar title="Free up space" onBack={() => navigation.goBack()} theme={theme} borderless />
      <Text style={[styles.subtitle, { color: theme.colors.onSurfaceVariant }]}>
        Removing local copies is paused. An upload record does not prove the full original can still be restored from Telegram. This screen only shows copies on your device and does not delete them.
      </Text>

      {loading ? (
        <View style={styles.centerCol}>
          <ActivityIndicator color={theme.colors.primary} />
          {checkProgress ? (
            <Text style={{ color: theme.colors.onSurfaceVariant, marginTop: 10, fontSize: 12.5 }}>
              {checkProgress}
            </Text>
          ) : null}
        </View>
      ) : candidates.length === 0 ? (
        <EmptyState
          theme={theme}
          title="No local copies to preview"
          message="No readable local copies matched the upload records in this view. No files were deleted."
          actionLabel="Back to maintenance"
          onAction={() => navigation.goBack()}
        />
      ) : (
        <>
          <View style={[styles.summary, { backgroundColor: theme.colors.surface }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.onSurface, fontWeight: "700", fontSize: 15 }}>
                {candidates.length} local {candidates.length === 1 ? "copy" : "copies"} · {formatBytes(totalBytes)}
              </Text>
              <Text style={{ color: theme.colors.onSurfaceVariant, fontSize: 12, marginTop: 2 }}>
                Listed as uploaded. Remote originals are not verified here.
              </Text>
            </View>
          </View>

          {sunsetCandidates.length > 0 ? (
            <View style={[styles.sunsetBanner, { backgroundColor: theme.colors.surface }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.colors.onSurface, fontWeight: "700", fontSize: 13.5 }}>
                  Screenshot sunset — {sunsetCandidates.length} older than 30 days
                </Text>
                <Text style={{ color: theme.colors.onSurfaceVariant, fontSize: 12, marginTop: 2 }}>
                  {formatBytes(sunsetBytes)} of old screenshots on this device.
                </Text>
              </View>
            </View>
          ) : null}

          <FlatList
            data={sections}
            keyExtractor={(s) => s.key}
            contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}
            renderItem={({ item }) => (
              <View>
                <Text style={[styles.monthHeader, { color: theme.colors.onSurfaceVariant }]}>
                  {item.label} · {item.items.length} · {formatBytes(item.bytes)}
                </Text>
                {item.items.map((c) => (
                  <View key={c.id} style={[styles.row, { backgroundColor: theme.colors.surface }]}>
                    <Image
                      source={{ uri: c.local_uri }}
                      style={[styles.thumbnail, { backgroundColor: theme.colors.surfaceContainer }]}
                      resizeMode="cover"
                    />
                    <View style={{ flex: 1, marginStart: 10 }}>
                      <Text style={{ color: theme.colors.onSurface, fontSize: 13.5 }} numberOfLines={1}>
                        {c.filename}
                      </Text>
                      <Text style={{ color: theme.colors.onSurfaceVariant, fontSize: 12, marginTop: 2 }}>
                        {formatBytes(c.size)}
                        {sunsetIds.has(c.id) ? " · screenshot 30+ days" : ""}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  subtitle: { fontSize: 12.5, lineHeight: 18, paddingHorizontal: 16, paddingBottom: 10 },
  centerCol: { flex: 1, alignItems: "center", justifyContent: "center" },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 14,
    borderRadius: 14,
  },
  monthHeader: {
    fontSize: 12.5,
    fontWeight: "700",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    textTransform: "uppercase",
  },
  sunsetBanner: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 14,
    gap: 8,
  },
  thumbnail: { width: 52, height: 52, borderRadius: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 14,
    padding: 10,
    gap: 4,
  },
});
