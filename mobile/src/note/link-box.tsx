import { useEffect, useRef, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import type { NoteLink } from "@/lib/vault/model";
import { ApiError, call, OfflineError } from "~/device/api";
import { IconButton } from "~/ui/button";
import { Icon, Spinner } from "~/ui/icon";
import { Link2, X } from "~/ui/icons";
import { Text } from "~/ui/text";
import { faded, useColors } from "~/ui/theme";
import { toast } from "~/ui/toast";

/** Only http(s) gets here (lib/vault/links.ts), so this can't open anything else. */
export const openLink = (url: string) => Linking.openURL(url).catch(() => toast.error("No app on this phone could open this link."));

/**
 * A link of a note: opens it outside the app. The title is only fetched when asked, because the
 * server has to open the page for that.
 */
export function LinkBox({
  link: { url, site, path, title },
  onTitle,
  wide = false,
  onHold,
}: {
  link: NoteLink;
  /** Without it, nothing can be changed (in the trash) */
  onTitle?: (title: string | null) => void;
  /** In the open note, where there is more room than on a card */
  wide?: boolean;
  onHold?: () => void;
}) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  /** The latest one: the note can change while the page is being read. Undefined once it's gone. */
  const save = useRef(onTitle);
  useEffect(() => {
    save.current = onTitle;
    return () => {
      save.current = undefined;
    };
  }, [onTitle]);

  const getTitle = async () => {
    setBusy(true);
    try {
      const info = await call("link-info", { url });
      save.current?.(info.title);
    } catch (error) {
      toast.error(error instanceof ApiError || error instanceof OfflineError ? error.message : "Couldn't read this page. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flexDirection: wide ? "row" : "column", alignItems: wide ? "center" : "stretch", overflow: "hidden", borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: faded(colors.background, 0.6) }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${title ?? site}`}
        onPress={() => openLink(url)}
        onLongPress={onHold}
        style={({ pressed }) => ({ flexGrow: 1, flexShrink: 1, flexDirection: "row", alignItems: "center", backgroundColor: pressed ? colors.press : "transparent" })}
      >
        <View style={{ marginLeft: 10 }}>
          <Icon icon={Link2} size={16} color="mutedText" />
        </View>
        <View style={{ flexShrink: 1, paddingHorizontal: 9, paddingVertical: 8 }}>
          <Text weight="medium" numberOfLines={title ? 2 : 1}>
            {title ?? site}
          </Text>
          {Boolean(title || path) && (
            <Text size="small" color="mutedText" numberOfLines={1}>
              {title ? site : path}
            </Text>
          )}
        </View>
      </Pressable>
      {onTitle && !title && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Get title"
          accessibilityHint="The server opens this link once to read its title"
          disabled={busy}
          onPress={getTitle}
          style={({ pressed }) => ({
            height: 34,
            paddingHorizontal: 12,
            alignItems: "center",
            justifyContent: "center",
            borderTopWidth: wide ? 0 : 1,
            borderColor: colors.line,
            backgroundColor: pressed ? colors.press : "transparent",
          })}
        >
          {busy ? (
            <Spinner size={15} color="mutedText" />
          ) : (
            <Text size="small" weight="medium" color="mutedText">
              Get title
            </Text>
          )}
        </Pressable>
      )}
      {onTitle && title && wide && <IconButton icon={X} label="Remove the title" size={32} iconSize={16} color="mutedText" onPress={() => onTitle(null)} style={{ marginRight: 4 }} />}
    </View>
  );
}
