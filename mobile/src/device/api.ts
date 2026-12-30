import { Platform } from "react-native";
import * as Application from "expo-application";
import { ApiError, OfflineError } from "@/lib/vault/api";
import type { Action, Replies, RequestOf } from "@/lib/vault/protocol";

export { ApiError, OfflineError };

/** The website, which keeps the locked notes. In a browser (only while building): this same address. */
export const SERVER = Platform.OS === "web" ? "" : (process.env.EXPO_PUBLIC_SERVER ?? "https://sleeves-notes.vercel.app");
const TIMEOUT = 30_000;

const headers: Record<string, string> =
  Platform.OS === "web"
    ? { "Content-Type": "application/json" }
    : {
        "Content-Type": "application/json",
        // The server only answers its own pages and this app.
        Origin: SERVER,
        // For the list of devices (lib/vault/devices.ts).
        "User-Agent": `PhoneApp/${Application.nativeApplicationVersion ?? "1"} (Android)`,
      };

/** The phone keeps the cookie of the session by itself. */
export async function call<A extends Action>(action: A, body: RequestOf<A>): Promise<Replies[A]> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${SERVER}/api/${action}`, { method: "POST", headers, body: JSON.stringify(body), signal: stop.signal, credentials: "include" });
    text = await response.text();
  } catch {
    throw new OfflineError();
  } finally {
    clearTimeout(timer);
  }
  let reply: { data?: unknown; error?: string } | null = null;
  try {
    reply = JSON.parse(text);
  } catch {}
  if (!response.ok) throw new ApiError(response.status, reply?.error ?? "Something went wrong. Try again.");
  // A Wi-Fi sign-in page answers everything with a page of its own.
  if (!reply) throw new OfflineError();
  return reply.data as Replies[A];
}
