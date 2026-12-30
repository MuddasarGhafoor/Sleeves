import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { Icon, Spinner } from "~/ui/icon";
import type { LucideIcon } from "~/ui/icons";
import { Text, type Size } from "~/ui/text";
import { useColors } from "~/ui/theme";

type Look = "primary" | "brand" | "outline" | "ghost" | "quiet" | "destructive";
const HEIGHTS = { small: 32, normal: 40, large: 46 } as const;

type Props = Omit<PressableProps, "style" | "children"> & {
  children: string;
  look?: Look;
  height?: keyof typeof HEIGHTS;
  icon?: LucideIcon;
  busy?: boolean;
  textSize?: Size;
  style?: StyleProp<ViewStyle>;
};

export function Button({ children, look = "primary", height = "normal", icon, busy, disabled, textSize = "body", style, ...props }: Props) {
  const colors = useColors();
  const filled = { primary: colors.primary, brand: colors.brand, destructive: colors.destructive }[look as string];
  const color = look === "brand" || look === "destructive" ? "#ffffff" : look === "primary" ? "onPrimary" : look === "quiet" ? "mutedText" : "text";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || busy), busy }}
      disabled={disabled || busy}
      hitSlop={height === "small" ? 6 : 0}
      {...props}
      style={({ pressed }) => [
        {
          height: HEIGHTS[height],
          paddingHorizontal: height === "small" ? 10 : 16,
          borderRadius: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: filled ?? (pressed ? colors.accent : look === "outline" ? colors.card : "transparent"),
          borderWidth: look === "outline" ? 1 : 0,
          borderColor: colors.input,
          opacity: disabled || busy ? 0.55 : pressed && filled ? 0.88 : 1,
        },
        style,
      ]}
    >
      {busy ? <Spinner size={16} color={color} /> : icon && <Icon icon={icon} size={height === "small" ? 15 : 17} color={color} />}
      <Text size={textSize} weight={look === "quiet" ? "regular" : "medium"} color={color} numberOfLines={1}>
        {children}
      </Text>
    </Pressable>
  );
}

/** `label` is what a screen reader says. The touch area is bigger than what is drawn. */
export function IconButton({
  icon,
  label,
  size = 40,
  iconSize = 20,
  color = "text",
  fill,
  active,
  round = true,
  style,
  ...props
}: Omit<PressableProps, "style" | "children"> & {
  icon: LucideIcon;
  label: string;
  size?: number;
  iconSize?: number;
  color?: React.ComponentProps<typeof Icon>["color"];
  fill?: string;
  /** Something that is on, such as bold */
  active?: boolean;
  round?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled: Boolean(props.disabled) }}
      hitSlop={Math.max(0, (44 - size) / 2)}
      {...props}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: round ? size / 2 : 8,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: active || pressed ? colors.press : "transparent",
          opacity: props.disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      <Icon icon={icon} size={iconSize} color={color} fill={fill} />
    </Pressable>
  );
}

export const Line = ({ style }: { style?: StyleProp<ViewStyle> }) => <View style={[{ height: 1, backgroundColor: useColors().border }, style]} />;
