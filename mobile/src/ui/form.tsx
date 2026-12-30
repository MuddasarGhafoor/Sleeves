import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { MIN_PASSWORD_LENGTH, WrongSecretError } from "@/lib/vault/crypto";
import { ApiError, OfflineError } from "~/device/api";
import { IconButton } from "~/ui/button";
import { Icon } from "~/ui/icon";
import { Check, Eye, EyeOff } from "~/ui/icons";
import { fontOf, MAX_SCALE, Text } from "~/ui/text";
import { useColors, useTheme } from "~/ui/theme";
import { markUsed } from "~/vault/auto-lock";

export type InputRef = React.ComponentRef<typeof TextInput>;

/** Parts shared by the forms for the account, password and PIN. */

export class FormError extends Error {}

/** Runs work once at a time and says what went wrong. */
export function useWork(wrongSecret = "That password isn't right. Try again.") {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (reason) {
      if (reason instanceof WrongSecretError) setError(wrongSecret);
      else if (reason instanceof FormError || reason instanceof ApiError || reason instanceof OfflineError) setError(reason.message);
      else {
        console.error("[vault]", reason);
        setError("Something went wrong. Try again.");
      }
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export const cleanEmail = (typed: string) => {
  const email = typed.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new FormError("Check the email address.");
  return email;
};
export function checkNewPassword(password: string, repeat: string): string {
  if (password.length < MIN_PASSWORD_LENGTH) throw new FormError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (password !== repeat) throw new FormError("The two passwords are different.");
  return password;
}

export type FieldProps = TextInputProps & {
  label?: string;
  hint?: string;
  /** A password, with an eye to look at it */
  secret?: boolean;
  /** Opens the keyboard once the screen has come in */
  focus?: boolean;
  ref?: React.Ref<InputRef>;
};

export function Field({ label, hint, secret, focus, style, onFocus, onBlur, onChangeText, ref, ...props }: FieldProps) {
  const { colors, dark } = useTheme();
  const [active, setActive] = useState(false);
  const [visible, setVisible] = useState(false);
  const own = useRef<InputRef>(null);
  useFocusSoon(own, focus ?? false);
  return (
    <View style={{ gap: 8 }}>
      {label !== undefined && <Text weight="medium">{label}</Text>}
      <View style={{ justifyContent: "center" }}>
        <TextInput
          ref={(input) => {
            own.current = input;
            if (typeof ref === "function") ref(input);
            else if (ref) ref.current = input;
          }}
          accessibilityLabel={label}
          placeholderTextColor={colors.mutedText}
          selectionColor={colors.brand}
          cursorColor={colors.brand}
          keyboardAppearance={dark ? "dark" : "light"}
          maxFontSizeMultiplier={MAX_SCALE}
          secureTextEntry={secret && !visible}
          autoCapitalize={secret ? "none" : undefined}
          autoCorrect={secret ? false : undefined}
          {...props}
          onChangeText={(text) => {
            markUsed();
            onChangeText?.(text);
          }}
          onFocus={(event) => {
            setActive(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setActive(false);
            onBlur?.(event);
          }}
          style={[
            fontOf("base"),
            {
              // A line height would cut letters off in a field.
              lineHeight: undefined,
              minHeight: 46,
              paddingHorizontal: 12,
              paddingVertical: 8,
              paddingRight: secret ? 48 : 12,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: active ? colors.brand : colors.input,
              backgroundColor: colors.card,
              color: colors.text,
              outlineWidth: 0,
            },
            props.editable === false && { opacity: 0.6 },
            style,
          ]}
        />
        {secret && (
          <IconButton
            icon={visible ? EyeOff : Eye}
            label={visible ? "Hide password" : "Show password"}
            iconSize={18}
            color="mutedText"
            onPress={() => setVisible(!visible)}
            style={{ position: "absolute", right: 4 }}
          />
        )}
      </View>
      {hint !== undefined && (
        <Text size="small" color="mutedText">
          {hint}
        </Text>
      )}
    </View>
  );
}

/** Android ignores a focus while something still moves in. */
export function useFocusSoon(input: React.RefObject<InputRef | null>, wanted = true) {
  useEffect(() => {
    if (!wanted) return;
    const timer = setTimeout(() => input.current?.focus(), 260);
    return () => clearTimeout(timer);
  }, [input, wanted]);
}

export const EMAIL: TextInputProps = { keyboardType: "email-address", autoCapitalize: "none", autoCorrect: false, autoComplete: "email", maxLength: 254 };

export const FormMessage = ({ error, center }: { error: string | null; center?: boolean }) =>
  error ? (
    <Text color="destructive" center={center} accessibilityLiveRegion="polite">
      {error}
    </Text>
  ) : null;

/** Boxes for a code or PIN. Calls `onDone` as soon as the last digit is typed. */
export function DigitsInput({
  length,
  label,
  masked,
  value,
  onChange,
  onDone,
  disabled,
}: {
  length: number;
  label: string;
  masked?: boolean;
  value: string;
  onChange: (value: string) => void;
  onDone: (value: string) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const input = useRef<InputRef>(null);
  const [active, setActive] = useState(false);
  useFocusSoon(input);
  const open = () => {
    // After the keyboard was put away, the field can still think it has the focus.
    input.current?.blur();
    input.current?.focus();
  };
  return (
    <Pressable onPress={open} accessible={false} style={{ alignSelf: "center", opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {Array.from({ length }, (_, index) => {
          const isNext = active && index === Math.min(value.length, length - 1);
          return (
            <View
              key={index}
              style={{
                width: 46,
                height: 50,
                borderRadius: 10,
                borderWidth: isNext ? 2 : 1,
                borderColor: isNext ? colors.brand : colors.input,
                backgroundColor: colors.card,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {value[index] !== undefined &&
                (masked ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.text }} /> : <Text size="large" weight="medium">{value[index]}</Text>)}
            </View>
          );
        })}
      </View>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        value={value}
        onChangeText={(text) => {
          // Not turned off while busy: that would close the keyboard.
          if (disabled) return;
          markUsed();
          const digits = text.replace(/\D/g, "").slice(0, length);
          onChange(digits);
          if (digits.length === length && digits !== value) onDone(digits);
        }}
        onFocus={() => setActive(true)}
        onBlur={() => setActive(false)}
        keyboardType="number-pad"
        autoComplete={masked ? "off" : "one-time-code"}
        importantForAutofill={masked ? "no" : "auto"}
        secureTextEntry={masked}
        caretHidden
        contextMenuHidden={masked}
        style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, opacity: 0.02, color: "transparent", fontSize: 1 }}
      />
    </Pressable>
  );
}

export function Checkbox({ checked, onChange, label, children, disabled }: { checked: boolean; onChange: (checked: boolean) => void; label?: string; children?: React.ReactNode; disabled?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(!checked)}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 6,
          borderWidth: checked ? 0 : 1.5,
          borderColor: colors.mutedText,
          backgroundColor: checked ? colors.brand : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {checked && <Icon icon={Check} size={14} color="#ffffff" />}
      </View>
      {typeof children === "string" ? <Text style={{ flexShrink: 1 }}>{children}</Text> : children}
    </Pressable>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  const colors = useColors();
  const place = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    place.value = withTiming(on ? 1 : 0, { duration: 160 });
  }, [on, place]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(place.value, [0, 1], [colors.input, colors.brand]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: place.value * 18 }] }));
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, disabled }} disabled={disabled} hitSlop={10} onPress={() => onChange(!on)}>
      <Animated.View style={[{ width: 44, height: 26, borderRadius: 13, padding: 3, opacity: disabled ? 0.5 : 1 }, track]}>
        <Animated.View style={[{ width: 20, height: 20, borderRadius: 10, backgroundColor: "#ffffff" }, knob]} />
      </Animated.View>
    </Pressable>
  );
}

/** Two or three choices next to each other */
export function Segments<Value extends string>({ value, options, onChange, label }: { value: Value; options: { value: Value; label: string }[]; onChange: (value: Value) => void; label: string }) {
  const colors = useColors();
  return (
    <View accessibilityLabel={label} style={{ flexDirection: "row", padding: 3, borderRadius: 10, backgroundColor: colors.muted }}>
      {options.map((option) => (
        <Pressable
          key={option.value}
          accessibilityRole="button"
          accessibilityState={{ selected: option.value === value }}
          onPress={() => onChange(option.value)}
          style={{ flexGrow: 1, height: 34, paddingHorizontal: 14, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: option.value === value ? colors.card : "transparent" }}
        >
          <Text weight="medium" color={option.value === value ? "text" : "mutedText"}>
            {option.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
