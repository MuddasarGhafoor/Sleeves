import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";
import { layersBack } from "~/ui/layers";
import { goBack } from "~/vault/place";

const handlers: { current: () => void }[] = [];

/** While `active`, the phone's Back does this first. The last one wins. */
export function useBack(active: boolean, run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!active) return;
    handlers.push(latest);
    return () => void handlers.splice(handlers.indexOf(latest), 1);
  }, [active]);
}

/** Once, at the root: menus and windows first, then what is open, then a page back. */
export function useBackButton() {
  useEffect(() => {
    const button = BackHandler.addEventListener("hardwareBackPress", () => {
      if (layersBack()) return true;
      const top = handlers.at(-1);
      if (!top) return goBack();
      top.current();
      return true;
    });
    return () => button.remove();
  }, []);
}
