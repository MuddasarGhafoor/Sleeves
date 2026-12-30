import { View } from "react-native";
import { Button, IconButton } from "~/ui/button";
import { Icon, Spinner } from "~/ui/icon";
import { CloudAlert, CloudCheck, CloudOff, RefreshCw } from "~/ui/icons";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { useSyncNow, useSyncState, type SyncState } from "~/vault/vault-provider";

export const syncText = (sync: SyncState) =>
  sync.status === "problem"
    ? sync.message
    : {
        first: "Getting your notes",
        syncing: "Saving",
        synced: "Everything is saved online",
        offline: "No internet. Changes are saved on this phone.",
      }[sync.status];

const ICONS = { first: RefreshCw, syncing: RefreshCw, synced: CloudCheck, offline: CloudOff, problem: CloudAlert };

/** In the top bar: shows if the notes are online. A tap checks again right away. */
export function SyncButton() {
  const sync = useSyncState();
  const { checking, syncNow } = useSyncNow();
  if (checking || sync.status === "syncing" || sync.status === "first") {
    return (
      <View accessibilityLabel="Syncing" style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
        <Spinner size={19} color="mutedText" />
      </View>
    );
  }
  const wrong = sync.status !== "synced";
  return <IconButton icon={ICONS[sync.status]} label={`${syncText(sync)}. ${wrong ? "Try again" : "Sync now"}`} color={wrong ? "destructive" : "text"} onPress={syncNow} />;
}

/** A line below the top bar with something to do. */
export function Banner({ icon, text, children }: { icon?: React.ReactNode; text: string; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ minHeight: 52, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", columnGap: 10, rowGap: 8, paddingHorizontal: 16, paddingVertical: 9, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.muted }}>
      {icon}
      <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 170 }}>{text}</Text>
      <View style={{ flexDirection: "row", gap: 4 }}>{children}</View>
    </View>
  );
}

/** Above the notes, only when something needs attention. */
export function SyncBanner() {
  const sync = useSyncState();
  const { checking, syncNow } = useSyncNow();
  if (sync.status !== "problem" && sync.status !== "offline") return null;
  return (
    <Banner icon={<Icon icon={CloudOff} size={17} color="destructive" />} text={syncText(sync)}>
      <Button look="outline" height="small" busy={checking} onPress={syncNow}>
        Retry
      </Button>
    </Banner>
  );
}
