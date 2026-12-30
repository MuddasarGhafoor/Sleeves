import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

const MINUTE = 60 * 1000;
/** In the background: another app, or the screen is off */
const HIDDEN_FOR = MINUTE;
/** Open on the screen, but nobody touches it */
const UNUSED_FOR = 5 * MINUTE;

let usedAt = Date.now();
/** Called for every touch and every letter typed. */
export const markUsed = () => void (usedAt = Date.now());

/** Locks by itself while `active`. Works with the time of day, because phones stop timers in the background. */
export function useAutoLock(active: boolean, lock: () => void) {
  const latest = useRef(lock);
  useEffect(() => {
    latest.current = lock;
  });

  useEffect(() => {
    if (!active) return;
    let hiddenAt: number | null = null;
    markUsed();
    const check = () => {
      const now = Date.now();
      if ((hiddenAt !== null && now - hiddenAt >= HIDDEN_FOR) || now - usedAt >= UNUSED_FOR) latest.current();
    };
    const timer = setInterval(check, 5000);
    const app = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        hiddenAt ??= Date.now();
        return;
      }
      check();
      hiddenAt = null;
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, [active]);
}

/** True while the app is not in front, so private notes can be covered until the lock has decided. */
export function useInBackground(): boolean {
  const [away, setAway] = useState(AppState.currentState === "background");
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => setAway(state !== "active"));
    return () => app.remove();
  }, []);
  return away;
}
