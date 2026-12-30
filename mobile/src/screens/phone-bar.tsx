import { Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { pageOf, type PageName, type View as Place } from "@/lib/vault/model";
import { PAGE_COLORS, PaintedIcon } from "~/ui/icon";
import { CircleCheck, Folder, Layers, NotebookText, Plus, type LucideIcon } from "~/ui/icons";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { goTo, viewKey } from "~/vault/place";
import { useVault } from "~/vault/vault-provider";

export const BAR_HEIGHT = 56;
/** From one side of the round button to the other */
const CURVE = "C12 .5 17 4 20 13C25 29 38 39 56 39C74 39 87 29 92 13C95 4 100 .5 112 .5";
const MIDDLE = 112;
const BUTTON = 60;

/** The pages on both sides of the button for something new, within reach of the thumb. */
export function PhoneBar({ view, add, onGo }: { view: Place; add: { label: string; run: () => void }; onGo: () => void }) {
  const colors = useColors();
  const { data } = useVault();
  const insets = useSafeAreaInsets();
  const page = pageOf(data, view);
  const size = useSharedValue(1);
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }));

  const tab = (label: string, icon: LucideIcon, name: PageName) => (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: page === name }}
      onPress={() => {
        onGo();
        if (viewKey(view) !== name) goTo({ name });
      }}
      style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}
    >
      <PaintedIcon icon={icon} color={PAGE_COLORS[name]} size={21} />
      <Text size="tiny" weight={page === name ? "medium" : "regular"} color={page === name ? "text" : "mutedText"} numberOfLines={1} maxFontSizeMultiplier={1.1}>
        {label}
      </Text>
    </Pressable>
  );
  const side = (tabs: React.ReactNode) => (
    <View style={{ flex: 1, flexDirection: "row", borderTopWidth: 1, borderColor: colors.border, backgroundColor: colors.background }}>{tabs}</View>
  );

  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
      <View pointerEvents="box-none" style={{ flexDirection: "row", height: BAR_HEIGHT }}>
        {side(
          <>
            {tab("Notes", NotebookText, "all")}
            {tab("Tasks", CircleCheck, "tasks")}
          </>,
        )}
        <View pointerEvents="box-none" style={{ width: MIDDLE }}>
          {/* The bar curves around the button. */}
          <Svg pointerEvents="none" width={MIDDLE} height={BAR_HEIGHT} viewBox={`0 0 ${MIDDLE} ${BAR_HEIGHT}`}>
            <Path d={`M0 .5${CURVE}V56H0Z`} fill={colors.background} />
            <Path d={`M0 .5${CURVE}`} fill="none" stroke={colors.border} />
          </Svg>
        </View>
        {side(
          <>
            {tab("Folders", Folder, "folders")}
            {tab("Categories", Layers, "categories")}
          </>,
        )}
        <Animated.View style={[{ position: "absolute", left: "50%", marginLeft: -BUTTON / 2, top: -28 }, pressed]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={add.label}
            onPressIn={() => void (size.value = withTiming(0.92, { duration: 80 }))}
            onPressOut={() => void (size.value = withTiming(1, { duration: 120 }))}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => {});
              add.run();
            }}
            style={{
              width: BUTTON,
              height: BUTTON,
              borderRadius: BUTTON / 2,
              backgroundColor: colors.brand,
              alignItems: "center",
              justifyContent: "center",
              elevation: 5,
              shadowColor: "#000",
              shadowOpacity: 0.18,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 4 },
            }}
          >
            <Plus size={28} color="#ffffff" strokeWidth={2.25} />
          </Pressable>
        </Animated.View>
      </View>
      <View style={{ height: insets.bottom, backgroundColor: colors.background }} />
    </View>
  );
}
