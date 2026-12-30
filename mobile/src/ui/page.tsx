import { createContext, use, useCallback, useMemo, useRef, useState } from "react";
import { View, type ScrollView as PlainScrollView } from "react-native";
import { ScrollView } from "react-native-gesture-handler";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BAR_HEIGHT } from "~/screens/phone-bar";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";

/** How often lists look at the scroll position, in points */
const STEP = 400;

type PageInfo = {
  /** Where it is scrolled to now */
  scrolled: React.RefObject<number>;
  /** The same in steps, for drawing only what is near the screen */
  near: number;
  /** The part of the screen it takes */
  frame: React.RefObject<{ top: number; height: number }>;
  scrollTo: (y: number) => void;
};
const PageContext = createContext<PageInfo | null>(null);
export function usePage() {
  const page = use(PageContext);
  if (!page) throw new Error("usePage needs a page.");
  return page;
}

/** One scrolling page. Use a `key` for each step: a new page starts at the top, Back where it was. */
export function Page({ start = 0, onScroll, children }: { start?: number; onScroll?: (y: number) => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const list = useRef<React.ComponentRef<typeof PlainScrollView>>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const scrolled = useRef(start);
  const frame = useRef({ top: 0, height: 800 });
  const [near, setNear] = useState(() => Math.floor(start / STEP) * STEP);
  const scrollTo = useCallback((y: number) => list.current?.scrollTo({ y, animated: false }), []);
  const page = useMemo(() => ({ scrolled, near, frame, scrollTo }), [near, scrollTo]);

  return (
    <PageContext value={page}>
      <Animated.View entering={FadeIn.duration(140)} style={{ flex: 1 }}>
        <View
          ref={box}
          collapsable={false}
          style={{ flex: 1 }}
          onLayout={() => box.current?.measureInWindow((_x, top, _width, height) => void (frame.current = { top, height }))}
        >
          <ScrollView
            ref={list as never}
            contentOffset={{ x: 0, y: start }}
            scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onScroll={({ nativeEvent }) => {
              const { y } = nativeEvent.contentOffset;
              scrolled.current = y;
              onScroll?.(y);
              setNear(Math.floor(y / STEP) * STEP);
            }}
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: insets.bottom + BAR_HEIGHT + 60 }}
          >
            {children}
          </ScrollView>
        </View>
      </Animated.View>
    </PageContext>
  );
}

/** For a page with nothing on it */
export function Message({ children }: { children: string }) {
  const colors = useColors();
  return (
    <View style={{ borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: colors.input, paddingHorizontal: 20, paddingVertical: 52 }}>
      <Text color="mutedText" center>
        {children}
      </Text>
    </View>
  );
}
