import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Keyboard, Pressable, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PaintedIcon, Icon } from "~/ui/icon";
import { Check, ChevronRight, type LucideIcon } from "~/ui/icons";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import type { PlaceColor } from "@/lib/vault/model";

/**
 * Everything that comes over the page: menus from the bottom, windows in the middle and whole
 * screens. `present(<Something />)` shows one; inside, `useLayer().close()` takes it away. They
 * don't belong to the part that opened them, so a menu closes calmly even if its note is gone.
 */

type Layer = { id: number; node: React.ReactNode; closing: boolean };
const LEAVE = 170;

let layers: Layer[] = [];
let count = 0;
const listeners = new Set<() => void>();
const set = (next: Layer[]) => {
  layers = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function closeLayer(id: number) {
  if (!layers.some((layer) => layer.id === id && !layer.closing)) return;
  Keyboard.dismiss();
  set(layers.map((layer) => (layer.id === id ? { ...layer, closing: true } : layer)));
  setTimeout(() => set(layers.filter((layer) => layer.id !== id)), LEAVE);
}

export function present(node: React.ReactNode): () => void {
  const id = ++count;
  set([...layers, { id, node, closing: false }]);
  return () => closeLayer(id);
}
/** At once, for when the private notes lock. */
export const dismissLayers = () => layers.length > 0 && set([]);

const backs = new Map<number, () => boolean>();
/** The phone's Back: the top one goes away, or does its own step back first. */
export function layersBack(): boolean {
  const top = layers.findLast((layer) => !layer.closing);
  if (!top) return false;
  if (!backs.get(top.id)?.()) closeLayer(top.id);
  return true;
}

const LayerContext = createContext<{ id: number; closing: boolean; close: () => void } | null>(null);
export function useLayer() {
  const layer = use(LayerContext);
  if (!layer) throw new Error("useLayer needs a layer.");
  return layer;
}
/** Steps inside a layer: `back` returns true if it went one step back itself. */
export function useLayerBack(back: () => boolean) {
  const { id } = useLayer();
  const latest = useRef(back);
  useEffect(() => {
    latest.current = back;
  });
  useEffect(() => {
    backs.set(id, () => latest.current());
    return () => void backs.delete(id);
  }, [id]);
}

export function LayerHost() {
  const shown = useSyncExternalStore(subscribe, () => layers);
  return shown.map((layer) => <Host key={layer.id} layer={layer} />);
}
function Host({ layer: { id, node, closing } }: { layer: Layer }) {
  const value = useMemo(() => ({ id, closing, close: () => closeLayer(id) }), [id, closing]);
  return <LayerContext value={value}>{node}</LayerContext>;
}

const FILL: ViewStyle = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 };

/** 0 = away, 1 = here */
function useShown() {
  const { closing } = useLayer();
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(closing ? 0 : 1, { duration: closing ? LEAVE - 20 : 220, easing: closing ? Easing.in(Easing.quad) : Easing.out(Easing.cubic) });
  }, [closing, shown]);
  return shown;
}

function Shade({ shown, onPress }: { shown: { value: number }; onPress: () => void }) {
  const colors = useColors();
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View style={[FILL, { backgroundColor: colors.shade }, style]}>
      <Pressable accessibilityLabel="Close" onPress={onPress} style={FILL} />
    </Animated.View>
  );
}

/** Comes up from the bottom, within reach of the thumb. */
export function Sheet({ title, children, scroll = true }: { title?: string; children: React.ReactNode; scroll?: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const { close } = useLayer();
  const shown = useShown();
  const pulled = useSharedValue(0);
  const [height, setHeight] = useState(400);

  const pull = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .onUpdate((event) => {
          pulled.value = Math.max(0, event.translationY);
        })
        .onEnd((event) => {
          if (event.translationY > 90 || event.velocityY > 700) close();
          else pulled.value = withTiming(0, { duration: 160 });
        }),
    [close, pulled],
  );
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - shown.value) * height + pulled.value }] }));
  const Body = scroll ? ScrollView : View;

  return (
    <View style={FILL}>
      <Shade shown={shown} onPress={close} />
      <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={{ flex: 1, justifyContent: "flex-end" }}>
        <Animated.View
          onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
          style={[{ maxHeight: screen.height * 0.86 - insets.top, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: colors.popover, overflow: "hidden" }, style]}
        >
          <GestureDetector gesture={pull}>
            <View style={{ alignItems: "center", paddingTop: 8, paddingBottom: title ? 6 : 8 }}>
              <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.input }} />
              {title !== undefined && (
                <Text size="base" weight="semibold" numberOfLines={1} accessibilityRole="header" style={{ alignSelf: "stretch", paddingHorizontal: 20, paddingTop: 12, paddingBottom: 4 }}>
                  {title}
                </Text>
              )}
            </View>
          </GestureDetector>
          <Body keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }} {...(scroll && { contentContainerStyle: { paddingBottom: insets.bottom + 12 } })}>
            {children}
            {!scroll && <View style={{ height: insets.bottom + 12 }} />}
          </Body>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** A window in the middle, for a question or a few fields. */
export function Dialog({ title, text, children, fixed }: { title: string; text?: string; children?: React.ReactNode; fixed?: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { close } = useLayer();
  const shown = useShown();
  const style = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: 0.96 + shown.value * 0.04 }] }));
  return (
    <View style={FILL}>
      <Shade shown={shown} onPress={() => !fixed && close()} />
      <KeyboardAvoidingView
        behavior="padding"
        pointerEvents="box-none"
        style={{ flex: 1, justifyContent: "center", paddingHorizontal: 16, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }}
      >
        <Animated.View style={[{ width: "100%", maxWidth: 420, maxHeight: "100%", alignSelf: "center", borderRadius: 18, backgroundColor: colors.popover, overflow: "hidden" }, style]}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 20, gap: 16 }}>
            <View style={{ gap: 6 }}>
              <Text size="large" weight="semibold" accessibilityRole="header">
                {title}
              </Text>
              {text !== undefined && <Text color="mutedText">{text}</Text>}
            </View>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Covers everything, such as an open task or the PIN. */
export function Screen({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const shown = useShown();
  const moving = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * 24 }] }));
  return <Animated.View style={[FILL, { backgroundColor: colors.background }, moving, style]}>{children}</Animated.View>;
}

// --- Menus ----------------------------------------------------------------------------------

type ItemProps = {
  icon?: LucideIcon;
  /** Of a folder or category */
  paint?: PlaceColor | undefined;
  label: string;
  detail?: string;
  /** Has a check mark */
  checked?: boolean;
  /** Opens another list instead of closing the menu */
  more?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

export function MenuItem({ icon, label, detail, checked, more, destructive, disabled, onPress, ...props }: ItemProps) {
  const colors = useColors();
  const { close } = useLayer();
  const color = destructive ? "destructive" : "text";
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => {
        if (!more) close();
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingHorizontal: 20,
        paddingVertical: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        backgroundColor: pressed ? colors.accent : "transparent",
        opacity: disabled ? 0.45 : 1,
      })}
    >
      {icon && ("paint" in props ? <PaintedIcon icon={icon} color={props.paint} size={19} /> : <Icon icon={icon} size={19} color={destructive ? color : "mutedText"} />)}
      <View style={{ flex: 1 }}>
        <Text size="base" color={color} numberOfLines={1}>
          {label}
        </Text>
        {detail !== undefined && (
          <Text size="small" color="mutedText" numberOfLines={2}>
            {detail}
          </Text>
        )}
      </View>
      {checked && <Icon icon={Check} size={18} />}
      {more && <Icon icon={ChevronRight} size={18} color="mutedText" />}
    </Pressable>
  );
}

export const MenuLine = () => <View style={{ height: 1, marginVertical: 6, backgroundColor: useColors().border }} />;

/** A menu with lists inside lists: Back goes one list up. */
export function useMenuPages<Page extends string>(first: Page) {
  const [pages, setPages] = useState<Page[]>([first]);
  const up = useCallback(() => {
    if (pages.length === 1) return false;
    setPages(pages.slice(0, -1));
    return true;
  }, [pages]);
  useLayerBack(up);
  return { page: pages[pages.length - 1], go: (page: Page) => setPages([...pages, page]), up };
}
