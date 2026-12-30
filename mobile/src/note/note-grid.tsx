import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import * as Haptics from "expo-haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { placeCards } from "@/lib/vault/layout";
import type { Note } from "@/lib/vault/model";
import { usePage } from "~/ui/page";
import { markUsed } from "~/vault/auto-lock";

/** How high each card was last time. Kept, so a list is in place right away when you come back. */
const heights = new Map<string, number>();
const GUESS = 170;
/** Cards this far above and below the screen are ready */
const MARGIN = 900;
const HOLD = 380;
const EDGE = 90;

/** A finger is holding a card, or just let it go: that isn't a tap as well. */
let holding = false;
let letGoAt = 0;
export const wasHeld = () => holding || Date.now() - letGoAt < 100;

type Drag = { id: string; ids: string[] };

type Now = {
  ids: string[];
  layout: ReturnType<typeof placeCards>;
  known: Map<string, number>;
  notes: Note[];
  canDrag: boolean;
  onMove: (id: string, to: number) => void;
  onHold: (id: string) => void;
  page: ReturnType<typeof usePage>;
  drag: Drag | null;
};
type Finger = { x: number; y: number; translationX: number; translationY: number; absoluteY: number };

/**
 * What the finger does, and where the card goes. Outside of the gesture's own functions: Reanimated
 * gives each of those a copy of the variables around it, so they can't remember things together.
 */
function makeHand(now: { current: Now }, x: SharedValue<number>, y: SharedValue<number>, setDrag: (drag: Drag | null) => void) {
  /** `free` = it can be dragged. Decided before holding selects it. */
  let held: { id: string; x: number; y: number; scroll: number; free: boolean } | null = null;
  let moved = { x: 0, y: 0 };
  let finger = 0;
  let over: string | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;

  const cardAt = (at: { x: number; y: number }, except?: string) =>
    now.current.ids.find((id) => {
      const spot = now.current.layout.spots.get(id)!;
      return id !== except && at.x >= spot.x && at.x <= spot.x + now.current.layout.columnWidth && at.y >= spot.y && at.y <= spot.y + now.current.known.get(id)!;
    });

  const follow = () => {
    if (!held || !now.current.drag) return;
    const { id } = held;
    const scrolled = now.current.page.scrolled.current - held.scroll;
    x.value = start.x + moved.x;
    y.value = start.y + moved.y + scrolled;
    const target = cardAt({ x: held.x + moved.x, y: held.y + moved.y + scrolled }, id) ?? null;
    // Only when it comes onto another card, so two cards don't keep changing places.
    if (target && target !== over) {
      const rest = now.current.ids.filter((item) => item !== id);
      const to = now.current.ids.indexOf(target);
      setDrag({ id, ids: rest.toSpliced(to, 0, id) });
    }
    over = target;
  };
  /** Near the top or bottom of the screen, the page goes along. */
  const scrollAlong = () => {
    const { frame, scrolled, scrollTo } = now.current.page;
    const fromTop = finger - frame.current.top;
    const fromBottom = frame.current.height - fromTop - 60;
    const speed = fromTop < EDGE ? fromTop - EDGE : fromBottom < EDGE ? EDGE - fromBottom : 0;
    if (speed === 0) return;
    scrollTo(Math.max(0, scrolled.current + speed / 6));
    follow();
  };
  let start = { x: 0, y: 0 };

  return {
    start(event: Finger) {
      markUsed();
      const id = cardAt(event);
      if (!id) return;
      held = { id, x: event.x, y: event.y, scroll: now.current.page.scrolled.current, free: now.current.canDrag };
      holding = true;
      moved = { x: 0, y: 0 };
      over = null;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      now.current.onHold(id);
    },
    move(event: Finger) {
      if (!held?.free) return;
      moved = { x: event.translationX, y: event.translationY };
      finger = event.absoluteY;
      if (!now.current.drag) {
        if (Math.hypot(moved.x, moved.y) < 10 || timer) return;
        // It becomes dragging, so the card isn't selected after all.
        now.current.onHold(held.id);
        start = now.current.layout.spots.get(held.id)!;
        x.value = start.x + moved.x;
        y.value = start.y + moved.y;
        setDrag({ id: held.id, ids: now.current.ids });
        timer = setInterval(scrollAlong, 16);
      }
      follow();
    },
    end() {
      clearInterval(timer);
      timer = undefined;
      const { drag: last, notes: before } = now.current;
      if (held) letGoAt = Date.now();
      holding = false;
      held = null;
      if (!last) return;
      const to = last.ids.indexOf(last.id);
      setDrag(null);
      if (before[to]?.id !== last.id) now.current.onMove(last.id, to);
    },
  };
}

/**
 * Cards in columns. Only the ones near the screen are drawn. Holding a card selects it; moving
 * the finger after that drags it to another place.
 */
export function NoteGrid({
  notes,
  canDrag,
  onMove,
  onHold,
  children,
}: {
  notes: Note[];
  canDrag: boolean;
  onMove: (id: string, to: number) => void;
  onHold: (id: string) => void;
  children: (note: Note) => React.ReactNode;
}) {
  const page = usePage();
  const [width, setWidth] = useState(0);
  const [top, setTop] = useState(0);
  const [, setMeasured] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  const ids = drag?.ids ?? notes.map((note) => note.id);
  const known = new Map(ids.map((id) => [id, heights.get(id) ?? GUESS]));
  const layout = placeCards(ids, known, width);
  const byId = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes]);
  const seen = (id: string) => {
    if (id === drag?.id) return true;
    const from = top + layout.spots.get(id)!.y;
    return from < page.near + page.frame.current.height + MARGIN && from + known.get(id)! > page.near - MARGIN;
  };

  /** Everything the gesture needs, always the latest */
  const now = useRef<Now>({ ids, layout, known, notes, canDrag, onMove, onHold, page, drag });
  useEffect(() => {
    now.current = { ids, layout, known, notes, canDrag, onMove, onHold, page, drag };
  });

  const gesture = useMemo(() => {
    const hand = makeHand(now, x, y, setDrag);
    return Gesture.Pan()
      .runOnJS(true)
      .activateAfterLongPress(HOLD)
      .onStart((event) => hand.start(event))
      .onUpdate((event) => hand.move(event))
      .onFinalize(() => hand.end());
  }, [x, y]);

  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        onLayout={({ nativeEvent }) => {
          setWidth(nativeEvent.layout.width);
          setTop(nativeEvent.layout.y);
        }}
        style={{ height: layout.height }}
      >
        {width > 0 &&
          // The order of the notes, not of the places: cards that move keep their spot in the list of views.
          notes.map((note) => {
            const spot = layout.spots.get(note.id);
            if (!spot || !seen(note.id)) return null;
            return (
              <Cell
                key={note.id}
                spot={spot}
                width={layout.columnWidth}
                known={heights.has(note.id)}
                drag={note.id === drag?.id ? { x, y } : null}
                onHeight={(height) => {
                  if (Math.abs((heights.get(note.id) ?? 0) - height) < 0.5) return;
                  heights.set(note.id, height);
                  setMeasured((count) => count + 1);
                }}
              >
                {children(byId.get(note.id)!)}
              </Cell>
            );
          })}
      </View>
    </GestureDetector>
  );
}

function Cell({
  spot,
  width,
  known,
  drag,
  onHeight,
  children,
}: {
  spot: { x: number; y: number };
  width: number;
  /** Its height is known, so it is in the right place */
  known: boolean;
  drag: { x: SharedValue<number>; y: SharedValue<number> } | null;
  onHeight: (height: number) => void;
  children: React.ReactNode;
}) {
  const x = useSharedValue(spot.x);
  const y = useSharedValue(spot.y);
  const settled = useRef(false);
  const dragged = useRef<typeof drag>(null);

  useEffect(() => {
    if (drag) {
      dragged.current = drag;
      return;
    }
    // Slides to a new place, except the first time. After dragging, from where it was let go.
    const move = (value: SharedValue<number>, to: number, from?: number) => {
      if (from !== undefined) value.value = from;
      value.value = settled.current ? withTiming(to, { duration: 200 }) : to;
    };
    move(x, spot.x, dragged.current?.x.value);
    move(y, spot.y, dragged.current?.y.value);
    dragged.current = null;
    if (known) settled.current = true;
  }, [spot.x, spot.y, drag, known, x, y]);

  const style = useAnimatedStyle(() => {
    const [left, top] = drag ? [drag.x.value, drag.y.value] : [x.value, y.value];
    return { transform: [{ translateX: left }, { translateY: top }, { scale: drag ? 1.03 : 1 }] };
  }, [drag]);

  return (
    <Animated.View
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
      style={[{ position: "absolute", left: 0, top: 0, width, opacity: known ? 1 : 0, zIndex: drag ? 10 : 0 }, style]}
    >
      {children}
    </Animated.View>
  );
}
