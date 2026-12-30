import { Text as PlainText, type StyleProp, type TextProps, type TextStyle } from "react-native";
import { useColors, type Colors } from "~/ui/theme";

/** The website's letters (Geist). Android needs a file for each weight. */
export const FONTS = { regular: "Geist-Regular", medium: "Geist-Medium", semibold: "Geist-SemiBold" } as const;
export type Weight = keyof typeof FONTS;

const SIZES = { tiny: [11, 15], small: [12, 17], body: [14, 20], base: [15, 22], large: [17, 24], title: [24, 31] } as const;
export type Size = keyof typeof SIZES;

/** Bigger letters set on the phone make these bigger too, up to where the screens still fit. */
export const MAX_SCALE = 1.3;

export const fontOf = (size: Size = "body", weight: Weight = "regular"): TextStyle => ({
  fontFamily: FONTS[weight],
  fontSize: SIZES[size][0],
  lineHeight: SIZES[size][1],
  // Android leaves extra room above and below, which moves words off the middle.
  includeFontPadding: false,
});

export type AppTextProps = Omit<TextProps, "style"> & {
  size?: Size;
  weight?: Weight;
  color?: keyof Colors | (string & {});
  center?: boolean;
  style?: StyleProp<TextStyle>;
};

export function Text({ size, weight, color = "text", center, style, ...props }: AppTextProps) {
  const colors = useColors();
  return (
    <PlainText
      maxFontSizeMultiplier={MAX_SCALE}
      {...props}
      style={[fontOf(size, weight), { color: colors[color as keyof Colors] ?? color }, center && { textAlign: "center" }, style]}
    />
  );
}
