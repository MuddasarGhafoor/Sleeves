import { useEffect, useSyncExternalStore } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "~/ui/icon";
import { CircleCheck, TriangleAlert } from "~/ui/icons";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";

/** Short messages above the bar, with the same calls as on the website. */

type Options = { duration?: number; action?: { label: string; onClick: () => void } };
type Item = Options & { id: number; text: string; kind: "plain" | "success" | "error" };

let items: Item[] = [];
let count = 0;
const listeners = new Set<() => void>();
const set = (next: Item[]) => {
  items = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const add = (kind: Item["kind"]) => (text: string, options?: Options) => {
  // The newest two are enough to read.
  set([...items.filter((item) => item.text !== text), { ...options, id: ++count, text, kind }].slice(-2));
};
const drop = (id: number) => set(items.filter((item) => item.id !== id));

export const toast = Object.assign(add("plain"), { success: add("success"), error: add("error"), dismiss: () => set([]) });

/** `above` = the height of the bar at the bottom, if it is there. */
export function Toasts({ above }: { above: number }) {
  const shown = useSyncExternalStore(subscribe, () => items);
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 12, right: 12, bottom: insets.bottom + above + 12, gap: 8 }}>
      {shown.map((item) => (
        <Toast key={item.id} item={item} />
      ))}
    </View>
  );
}

function Toast({ item }: { item: Item }) {
  const colors = useColors();
  const { id, duration = item.action ? 6000 : 4000 } = item;
  useEffect(() => {
    const timer = setTimeout(() => drop(id), duration);
    return () => clearTimeout(timer);
  }, [id, duration]);
  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      exiting={FadeOutDown.duration(150)}
      layout={LinearTransition.duration(180)}
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 48,
        paddingLeft: 14,
        paddingRight: item.action ? 6 : 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.popover,
        elevation: 6,
        shadowColor: "#000",
        shadowOpacity: 0.12,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      {item.kind !== "plain" && <Icon icon={item.kind === "success" ? CircleCheck : TriangleAlert} size={17} color={item.kind === "success" ? "text" : "destructive"} />}
      <Text style={{ flex: 1, paddingVertical: 12 }}>{item.text}</Text>
      {item.action && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            drop(id);
            item.action!.onClick();
          }}
          style={({ pressed }) => ({ height: 36, paddingHorizontal: 12, borderRadius: 8, justifyContent: "center", backgroundColor: pressed ? colors.accent : colors.muted })}
        >
          <Text weight="medium">{item.action.label}</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}
