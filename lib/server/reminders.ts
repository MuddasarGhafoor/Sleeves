import "server-only";
import { createECDH, createHmac } from "node:crypto";
import { sendNotification, WebPushError } from "web-push";
import type { Prisma } from "@/lib/generated/prisma/client";
import { requireSession } from "@/lib/server/auth";
import { PublicError } from "@/lib/server/errors";
import { prisma } from "@/lib/server/prisma";
import type { RequestOf } from "@/lib/vault/protocol";

/**
 * Reminders as notifications, also when the app is closed. Something has to call /api/remind
 * every minute: online that is the database (see CLAUDE.md), in development instrumentation.ts.
 */

/** Our own key pair for the notification services, made from the secret, so there is no extra setting. */
function pushKeys() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is missing.");
  const pair = createECDH("prime256v1");
  pair.setPrivateKey(createHmac("sha256", secret).update("push-keys/v1").digest());
  return { publicKey: pair.getPublicKey("base64url"), privateKey: pair.getPrivateKey().toString("base64url") };
}

/** The services of the browsers. The server sends to no other address, whatever a device says. */
const SERVICES = [
  /^fcm\.googleapis\.com$/,
  /^jmt17\.google\.com$/,
  /^([\w-]+\.)*push\.services\.mozilla\.com$/,
  /^([\w-]+\.)*push\.apple\.com$/,
  /^([\w-]+\.)*notify\.windows\.com$/,
];

export async function pushKey() {
  await requireSession();
  return { key: pushKeys().publicKey };
}

/** Each signed-in device has one address. The same browser with another account moves over. */
export async function addDevice({ endpoint, p256dh, auth }: RequestOf<"add-device">) {
  const { session } = await requireSession();
  const { hostname, port } = new URL(endpoint);
  if (port || !SERVICES.some((service) => service.test(hostname))) throw new PublicError(400, "This browser's notifications aren't supported.");
  await prisma.$transaction([
    prisma.pushDevice.deleteMany({ where: { endpoint, sessionId: { not: session.id } } }),
    prisma.pushDevice.upsert({
      where: { sessionId: session.id },
      create: { sessionId: session.id, endpoint, p256dh, auth },
      update: { endpoint, p256dh, auth },
    }),
  ]);
  return null;
}

export async function snooze({ id }: RequestOf<"snooze">) {
  const { user } = await requireSession();
  await prisma.$executeRaw`update reminder set due = now() + interval '1 hour' where "userId" = ${user.id} and id = ${id}`;
  return null;
}

type Change = Pick<RequestOf<"sync">["changes"][number], "id" | "sealed" | "remind">;

/** Saves the reminders of changed records. Part of the same transaction as the records. */
export async function saveReminders(tx: Prisma.TransactionClient, userId: string, changes: Change[]) {
  const gone = changes.filter((change) => change.sealed === null || change.remind === null).map((change) => change.id);
  const set = changes.flatMap(({ id, sealed, remind }) => (sealed !== null && remind ? [{ id, ...remind }] : []));
  if (gone.length > 0) await tx.$executeRaw`delete from reminder where "userId" = ${userId} and id = any(${gone}::text[])`;
  if (set.length === 0) return;
  // Changing something else about the task doesn't send it again or undo "In 1 hour". One that is
  // long over (from a backup, for example) isn't sent anymore.
  await tx.$executeRaw`
    insert into reminder as r ("userId", id, at, due, text)
    select ${userId}, id, at, case when at > now() - interval '1 hour' then at end, text
    from (
      select id, to_timestamp(ms / 1000) as at, text
      from unnest(${set.map((row) => row.id)}::text[], ${set.map((row) => row.at)}::float8[], ${set.map((row) => row.text)}::text[]) as given (id, ms, text)
    ) as rows
    on conflict ("userId", id) do update set
      at = excluded.at,
      text = excluded.text,
      due = case when r.at = excluded.at then r.due else excluded.due end`;
}

const HOUR = 60 * 60;
const AT_ONCE = 100;

/** Sends everything that is due. Safe to call at any moment, by anyone and twice at a time. */
export async function sendDue() {
  // Taken and marked as sent in one step, so nobody gets it twice.
  const reminders = await prisma.$queryRaw<{ userId: string; id: string; text: string | null }[]>`
    update reminder set due = null
    where ("userId", id) in (
      select "userId", id from reminder where due <= now() order by due limit ${AT_ONCE}::int for update skip locked
    )
    returning "userId", id, text`;
  if (reminders.length === 0) return;

  const devices = await prisma.pushDevice.findMany({
    where: { session: { userId: { in: reminders.map((reminder) => reminder.userId) }, expiresAt: { gt: new Date() } } },
    select: { endpoint: true, p256dh: true, auth: true, session: { select: { userId: true } } },
  });
  await Promise.all(
    reminders.map(async ({ userId, id, text }) => {
      const own = devices.filter((device) => device.session.userId === userId);
      const results = await Promise.all(own.map((device) => send(device, JSON.stringify({ id, text }))));
      // No device got it, and one of them may the next time.
      if (!results.includes("sent") && results.includes("failed")) {
        await prisma.$executeRaw`
          update reminder set due = now() + interval '2 minutes'
          where "userId" = ${userId} and id = ${id} and due is null and at > now() - interval '3 hours'`;
      }
    }),
  );
}

async function send(device: { endpoint: string; p256dh: string; auth: string }, message: string): Promise<"sent" | "gone" | "failed"> {
  const site = process.env.BETTER_AUTH_URL ?? "";
  try {
    await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, message, {
      // The services want to know who sends. They don't take a local address.
      vapidDetails: { subject: site.startsWith("https://") ? site : "mailto:nobody@example.com", ...pushKeys() },
      // A phone that is off gets it later the same day.
      TTL: 12 * HOUR,
      urgency: "high",
      timeout: 10_000,
    });
    return "sent";
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : 0;
    if (status === 404 || status === 410) {
      // Notifications were turned off there, or the app was removed.
      await prisma.pushDevice.deleteMany({ where: { endpoint: device.endpoint } });
      return "gone";
    }
    // Never log the address: whoever has it could send notifications.
    console.error("[reminders] Not sent.", status || (error as Error).message);
    return "failed";
  }
}
