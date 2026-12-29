// Runs in the browser, next to the app. It does three things:
//
// 1. Opens the app without internet, from the copy that components/vault/app-worker.tsx keeps.
//    With internet, everything always comes from the server, so a new version is never missed.
// 2. Takes in what is shared to the app from the phone's share menu. It stays on the phone: the
//    words go into the address after the #, which browsers never send to a server.
//    The mark is SHARE_MARK in lib/vault/links.ts.
// 3. Shows reminders, also when the app is closed. The server only sends the locked words; they are
//    opened here, with the key that is on this device (lib/vault/reminders.ts, lib/vault/crypto.ts).

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { pathname, origin } = new URL(request.url);
  if (origin !== self.location.origin) return;

  if (request.method === "GET") {
    const copy = request.mode === "navigate" && pathname === "/app" ? "/app" : pathname.startsWith("/_next/static/") ? request.url : null;
    if (copy) event.respondWith(fetch(request).catch(async () => (await caches.match(copy)) ?? Response.error()));
    return;
  }

  if (request.method !== "POST" || pathname !== "/share") return;
  event.respondWith(
    request.formData().then((form) => {
      const shared = new URLSearchParams();
      for (const name of ["title", "text", "url"]) {
        const value = form.get(name);
        if (typeof value === "string" && value) shared.set(name, value.slice(0, 20000));
      }
      return Response.redirect(`/app#share?${shared}`, 303);
    }),
  );
});

// --- Reminders ---------------------------------------------------------------------------------

self.addEventListener("push", (event) => {
  event.waitUntil(remind(event.data ? event.data.json() : {}));
});

async function remind({ id, text }) {
  const words = text ? await openWords(id, text).catch(() => null) : null;
  // The words of private ones never come here. Browsers want a notification for every message.
  const title = words ? words.title : text === null ? "Private reminder" : "Reminder";
  const later = { action: "later", title: "In 1 hour" };
  await self.registration.showNotification(title, {
    body: words ? whenText(words) : "Open the app to see it.",
    tag: id,
    renotify: Boolean(id),
    icon: "/icon-192.png",
    actions: words ? (words.kind === "task" ? [{ action: "done", title: "Done" }, later] : [later]) : [],
    data: { id, text, date: words && words.date },
  });
}

self.addEventListener("notificationclick", (event) => {
  const { id, text, date } = event.notification.data;
  event.notification.close();
  event.waitUntil(
    event.action === "later"
      ? // Without internet it can't come later, so it stays.
        snooze(id).catch(() => remind({ id, text }))
      : openApp({ id, ...(date && { date }), ...(event.action === "done" && { done: "" }), ...(text === null && { private: "" }) }),
  );
});

async function snooze(id) {
  const response = await fetch("/api/snooze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!response.ok) throw new Error("Not saved.");
}

/** Read by components/vault/reminders.tsx. After the #, so the server doesn't see it. */
async function openApp(params) {
  const remind = String(new URLSearchParams(params));
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find((window) => new URL(window.url).pathname === "/app");
  if (!open) return self.clients.openWindow(`/app#remind?${remind}`);
  // Some browsers refuse to bring it to the front. The app does its part anyway.
  await open.focus().catch(() => {});
  open.postMessage({ remind });
}

/** "Today, 6:00 – 6:30 PM" */
function whenText({ date, time, endTime }) {
  const at = (clock) => new Date(`${date}T${clock}:00`);
  const language = navigator.language.startsWith("en") ? navigator.language : "en";
  const day = new Date();
  const days = Math.round((at("12:00") - day.setHours(12, 0, 0, 0)) / 86400000);
  const name = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : at("12:00").toLocaleDateString(language, { weekday: "long", day: "numeric", month: "long" });
  if (!time) return name;
  const clock = new Intl.DateTimeFormat(language, { timeStyle: "short" });
  return `${name}, ${endTime ? clock.formatRange(at(time), at(endTime)) : clock.format(at(time))}`;
}

async function openWords(id, sealed) {
  const { key } = await readAccount();
  const bytes = Uint8Array.from(atob(sealed.slice(3).replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
  const additionalData = new TextEncoder().encode(`vault/v1/record/${id}/reminder`);
  const words = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData }, key, bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(words));
}

/** Who is signed in on this device (lib/vault/storage.ts) */
function readAccount() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("vault-account");
    // Nobody ever signed in here: don't make an empty database.
    request.onupgradeneeded = () => request.transaction.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const account = database.transaction("info").objectStore("info").get("account");
      account.onsuccess = () => resolve(account.result);
      account.onerror = () => reject(account.error);
      database.close();
    };
  });
}
