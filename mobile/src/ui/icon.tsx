import type { PlaceColor } from "@/lib/vault/model";
import { LoaderCircle, type LucideIcon } from "~/ui/icons";
import { faded, useTheme, type Colors } from "~/ui/theme";
import { useEffect } from "react";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

/** The icon of each page has its own color, the same everywhere. */
export const PAGE_COLORS = { all: "orange", tasks: "teal", folders: "blue", categories: "purple", archive: "green", trash: "red" } as const;

export function Icon({ icon: Shape, size = 18, color = "text", fill }: { icon: LucideIcon; size?: number; color?: keyof Colors | (string & {}); fill?: string }) {
  const { colors } = useTheme();
  return <Shape size={size} strokeWidth={2} color={colors[color as keyof Colors] ?? color} fill={fill ?? "none"} />;
}

/** An icon in the color of its page, folder or category, gray if it has none. */
export function PaintedIcon({ icon, color, size = 18 }: { icon: LucideIcon; color: PlaceColor | undefined; size?: number }) {
  const dot = useTheme().dot(color);
  return dot ? <Icon icon={icon} size={size} color={dot} fill={faded(dot, 0.25)} /> : <Icon icon={icon} size={size} color="mutedText" />;
}

export function Spinner({ size = 18, color = "text" }: { size?: number; color?: keyof Colors | (string & {}) }) {
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(360, { duration: 900, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <Animated.View style={[{ width: size, height: size }, style]}>
      <Icon icon={LoaderCircle} size={size} color={color} />
    </Animated.View>
  );
}
