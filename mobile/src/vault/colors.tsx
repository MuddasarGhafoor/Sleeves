import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { NOTE_COLORS, type NoteColor, type PlaceColor } from "@/lib/vault/model";
import { Field } from "~/ui/form";
import { Icon } from "~/ui/icon";
import { Check, Pipette } from "~/ui/icons";
import { Text } from "~/ui/text";
import { fromHsv, toHsv, useTheme } from "~/ui/theme";

export const colorName = (color: NoteColor) => (color === "none" ? "No color" : color[0].toUpperCase() + color.slice(1));
const isOwn = (color: PlaceColor | null | undefined): color is `#${string}` => color?.startsWith("#") ?? false;

/** One ready-made color: soft for notes, strong for folders and categories. */
export function Swatch({ color, look, selected, size = 30 }: { color: PlaceColor; look: "note" | "dot"; selected?: boolean; size?: number }) {
  const { colors, note, dot } = useTheme();
  const strong = look === "dot" ? dot(color) : null;
  return (
    <View style={{ width: size + 8, height: size + 8, borderRadius: size, borderWidth: 2, borderColor: selected ? colors.ring : "transparent", alignItems: "center", justifyContent: "center" }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: strong ?? (look === "note" ? note(color as NoteColor) : colors.card),
          borderWidth: strong ? 0 : 1,
          borderColor: colors.input,
        }}
      >
        {selected && <Icon icon={Check} size={size * 0.5} color={strong ? "#ffffff" : "text"} />}
      </View>
    </View>
  );
}

/** All colors in rows of five. */
export function ColorPicker({ look = "note", value, onChange, children }: { look?: "note" | "dot"; value: PlaceColor | null; onChange: (color: NoteColor) => void; children?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {NOTE_COLORS.map((color) => (
        <Pressable
          key={color}
          accessibilityRole="button"
          accessibilityLabel={colorName(color)}
          accessibilityState={{ selected: value === color }}
          onPress={() => onChange(color)}
          style={{ width: "20%", alignItems: "center", paddingVertical: 4 }}
        >
          <Swatch color={color} look={look} selected={value === color} />
        </Pressable>
      ))}
      {children}
    </View>
  );
}

/** For folders and categories: the ready-made colors, or any other one. */
export function PlaceColorPicker({ value, onChange, startOpen = false }: { value: PlaceColor; onChange: (color: PlaceColor) => void; startOpen?: boolean }) {
  const { colors } = useTheme();
  const own = isOwn(value);
  const [open, setOpen] = useState(startOpen || own);
  return (
    <View style={{ gap: 12 }}>
      <ColorPicker look="dot" value={value} onChange={onChange}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Any color"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={{ width: "20%", alignItems: "center", paddingVertical: 4 }}
        >
          {own ? (
            <Swatch color={value} look="dot" selected />
          ) : (
            <View style={{ width: 30, height: 30, margin: 4, borderRadius: 15, borderWidth: 1, borderColor: colors.input, alignItems: "center", justifyContent: "center" }}>
              <Icon icon={Pipette} size={15} color="mutedText" />
            </View>
          )}
        </Pressable>
      </ColorPicker>
      {open && <AnyColor color={own ? value : "#3b82f6"} onChange={onChange} />}
    </View>
  );
}

/** A square for how strong and how light, a bar for which color, and its code. */
function AnyColor({ color, onChange }: { color: `#${string}`; onChange: (color: PlaceColor) => void }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(1);
  // Gray and black have no hue of their own, so the last one is remembered.
  const [picked, setPicked] = useState(() => toHsv(color));
  const [code, setCode] = useState<string>(color);
  const height = 150;

  const pick = (part: Partial<typeof picked>) => {
    const next = { ...picked, ...part };
    const hex = fromHsv(next);
    setPicked(next);
    setCode(hex);
    onChange(hex);
  };
  const share = (at: number, of: number) => Math.min(1, Math.max(0, at / of));
  const onSquare = (event: { x: number; y: number }) => pick({ s: share(event.x, width), v: 1 - share(event.y, height) });
  const onBar = (event: { x: number }) => pick({ h: share(event.x, width) * 359.9 });
  const drag = <Event,>(move: (event: Event) => void) => Gesture.Pan().runOnJS(true).minDistance(0).onBegin(move as never).onUpdate(move as never);
  const pure = fromHsv({ h: picked.h, s: 1, v: 1 });
  const rainbow = useMemo(() => [0, 60, 120, 180, 240, 300, 359.9].map((h) => fromHsv({ h, s: 1, v: 1 })), []);
  const knob = (left: number, top: number, fill: string) => (
    <View pointerEvents="none" style={{ position: "absolute", left: left - 11, top: top - 11, width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: "#ffffff", backgroundColor: fill, elevation: 2 }} />
  );

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ gap: 14 }}>
      <GestureDetector gesture={drag(onSquare)}>
        <View collapsable={false} accessibilityLabel="How strong and light">
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="strong" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#ffffff" />
                <Stop offset="1" stopColor={pure} />
              </LinearGradient>
              <LinearGradient id="light" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                <Stop offset="1" stopColor="#000000" />
              </LinearGradient>
            </Defs>
            <Rect width={width} height={height} rx={10} fill="url(#strong)" />
            <Rect width={width} height={height} rx={10} fill="url(#light)" />
          </Svg>
          {knob(picked.s * width, (1 - picked.v) * height, fromHsv(picked))}
        </View>
      </GestureDetector>
      <GestureDetector gesture={drag(onBar)}>
        <View collapsable={false} accessibilityLabel="Which color" style={{ height: 22, justifyContent: "center" }}>
          <Svg width={width} height={14}>
            <Defs>
              <LinearGradient id="hues" x1="0" y1="0" x2="1" y2="0">
                {rainbow.map((stop, index) => (
                  <Stop key={index} offset={String(index / 6)} stopColor={stop} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect width={width} height={14} rx={7} fill="url(#hues)" />
          </Svg>
          {knob((picked.h / 359.9) * width, 11, pure)}
        </View>
      </GestureDetector>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text color="mutedText">Color code</Text>
        <Field
          accessibilityLabel="Color code"
          value={code}
          maxLength={7}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(text) => {
            const next = `#${text.replace(/[^0-9a-f]/gi, "")}`;
            setCode(next);
            if (next.length !== 7) return;
            setPicked(toHsv(next));
            onChange(next.toLowerCase() as PlaceColor);
          }}
          style={{ width: 110, minHeight: 40, borderColor: colors.input }}
        />
      </View>
    </View>
  );
}
