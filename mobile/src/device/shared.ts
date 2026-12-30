import { AppState } from "react-native";
import { clearSharedPayloads, getSharedPayloads } from "expo-sharing";

/** Text and links that another app shared to this one. Each is given once. */
export function takeShared(): string | null {
  try {
    const texts = getSharedPayloads().flatMap(({ value, shareType }) => (shareType === "text" || shareType === "url" ? [value] : []));
    if (texts.length === 0) return null;
    clearSharedPayloads();
    return texts.join("\n");
  } catch {
    // An app without the share menu, such as an older AppBeam.
    return null;
  }
}

/** Now, and every time the app comes to the front. */
export function onShared(run: (text: string) => void) {
  const look = () => {
    const text = takeShared();
    if (text?.trim()) run(text);
  };
  look();
  const app = AppState.addEventListener("change", (state) => state === "active" && setTimeout(look, 150));
  return () => app.remove();
}
