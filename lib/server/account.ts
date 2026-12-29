import "server-only";
import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { auth, requireSession } from "@/lib/server/auth";
import { sendAccountExistsEmail, sendCodeEmail, sendEmailChangedEmail } from "@/lib/server/email";
import { PublicError } from "@/lib/server/errors";
import { clearConfirmTries, clearSignInTries, enforceLimits, limits } from "@/lib/server/limits";
import { prisma } from "@/lib/server/prisma";
import type { Prisma } from "@/lib/generated/prisma/client";
import { KDF } from "@/lib/vault/kdf";
import type { Device, Lock, RequestOf, SignedIn } from "@/lib/vault/protocol";

const CODE_MINUTES = 15;

const secret = () => {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) throw new Error("BETTER_AUTH_SECRET is missing.");
  return value;
};
const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");
export const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function clientIp() {
  const list = await headers();
  return list.get("x-real-ip") ?? list.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}

/** What a code is for */
const forSignUp = (email: string) => `sign-up:${email}`;
const forNewEmail = (userId: string, email: string) => `email:${userId}:${email}`;

// --- Making an account ------------------------------------------------------------------------

/**
 * The account is only made once the code is right, so nobody can take someone else's email. The
 * answer is the same when the email already has an account; only its owner is told, by email.
 */
export async function sendCode({ email }: RequestOf<"send-code">) {
  await sendCodeTo(email, forSignUp(email), "finish making your account");
  return null;
}

async function sendCodeTo(email: string, identifier: string, purpose: string) {
  await enforceLimits(limits.sendCode(email, await clientIp()));
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return sendAccountExistsEmail(email);
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await prisma.$transaction([
    prisma.verification.deleteMany({ where: { OR: [{ identifier }, { expiresAt: { lt: new Date() } }] } }),
    prisma.verification.create({
      data: { identifier, value: sign(`${email}:${code}`), expiresAt: new Date(Date.now() + CODE_MINUTES * 60 * 1000) },
    }),
  ]);
  await sendCodeEmail(email, code, purpose);
}

/** Deleting it is also the check, so a code works once. */
async function spendCode(tx: Prisma.TransactionClient, identifier: string, email: string, code: string) {
  const used = await tx.verification.deleteMany({ where: { identifier, value: sign(`${email}:${code}`), expiresAt: { gt: new Date() } } });
  if (used.count === 0) throw new PublicError(400, "That code isn't right, or it's too old.");
}

export async function signUp({ email, code, authKey, recoveryProof, lock }: RequestOf<"sign-up">) {
  await enforceLimits(limits.signUp(email, await clientIp()));
  const password = await (await auth.$context).password.hash(authKey);

  await prisma.$transaction(async (tx) => {
    await spendCode(tx, forSignUp(email), email, code);
    const id = randomUUID();
    await tx.user.create({
      data: {
        id,
        email,
        emailVerified: true,
        name: email.split("@")[0],
        accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password } },
        vault: { create: { lock, recoveryHash: sha256(recoveryProof) } },
      },
    });
  });
  return startSession(email, authKey);
}

// --- Signing in -------------------------------------------------------------------------------

/** What the browser needs to turn the password into the sign-in key. Unknown emails get a made-up answer. */
export async function prelogin({ email }: RequestOf<"prelogin">) {
  await enforceLimits(limits.prelogin(await clientIp()));
  const user = await prisma.user.findUnique({ where: { email }, select: { vault: { select: { lock: true } } } });
  if (!user?.vault) return { salt: sign(`prelogin:${email}`).slice(0, 22), kdf: KDF };
  const { salt, kdf } = user.vault.lock as Lock;
  return { salt, kdf };
}

async function startSession(email: string, authKey: string): Promise<SignedIn> {
  const { user } = await auth.api.signInEmail({ body: { email, password: authKey }, headers: await headers() });
  const vault = await prisma.vault.findUniqueOrThrow({
    where: { userId: user.id },
    select: { lock: true, privatePin: { select: { id: true, sealed: true } } },
  });
  return { userId: user.id, email: user.email, lock: vault.lock as Lock, pin: vault.privatePin };
}

export async function signIn({ email, authKey }: RequestOf<"sign-in">) {
  await enforceLimits(limits.signIn(email, await clientIp()));
  const result = await startSession(email, authKey).catch((error) => {
    if (error?.status === "UNAUTHORIZED") throw new PublicError(400, "That email or password isn't right.");
    throw error;
  });
  await clearSignInTries(email);
  return result;
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() }).catch((error) => {
    // Already signed out.
    if (error?.status !== "BAD_REQUEST" && error?.status !== "UNAUTHORIZED") throw error;
  });
  return null;
}

// --- Recovery key -----------------------------------------------------------------------------

async function checkRecovery(email: string, recoveryProof: string) {
  await enforceLimits(limits.recover(await clientIp()));
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, vault: { select: { lock: true, recoveryHash: true } } },
  });
  if (!user?.vault || !same(user.vault.recoveryHash, sha256(recoveryProof))) {
    throw new PublicError(400, "That email and recovery key don't belong together.");
  }
  return { userId: user.id, lock: user.vault.lock as Lock };
}

export async function recoverStart({ email, recoveryProof }: RequestOf<"recover-start">) {
  return { lock: (await checkRecovery(email, recoveryProof)).lock };
}

/** Sets a new password and signs out every device. */
export async function recoverFinish({ email, recoveryProof, authKey, lock }: RequestOf<"recover-finish">) {
  const { userId } = await checkRecovery(email, recoveryProof);
  await savePassword(userId, authKey, lock);
  await clearSignInTries(email);
  return startSession(email, authKey);
}

async function savePassword(userId: string, authKey: string, lock: Lock, keepSession?: string) {
  const password = await (await auth.$context).password.hash(authKey);
  await prisma.$transaction(async (tx) => {
    // The parts for the recovery key never change here. Others mean the device had an old copy,
    // and saving that would lose the private key.
    const now = await lockForUpdate(tx, userId);
    if (now.byRecovery !== lock.byRecovery || now.private?.byRecovery !== lock.private?.byRecovery) throw outdated();
    await tx.account.updateMany({ where: { userId, providerId: "credential" }, data: { password } });
    await tx.vault.update({ where: { userId }, data: { lock } });
    await tx.session.deleteMany({ where: { userId, id: keepSession && { not: keepSession } } });
  });
}

async function lockForUpdate(tx: Prisma.TransactionClient, userId: string) {
  const [vault] = await tx.$queryRaw<{ lock: Lock }[]>`select lock from vault where "userId" = ${userId} for update`;
  if (!vault) throw new PublicError(404, "This account has no notes storage.");
  return vault.lock;
}

const outdated = () => new PublicError(409, "Your account was changed on another device. Try again.");

// --- Settings ---------------------------------------------------------------------------------

async function confirmPassword(authKey: string) {
  const { user, session } = await requireSession();
  await enforceLimits(limits.confirm(user.id));
  const account = await prisma.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { password: true } });
  const right = account?.password && (await (await auth.$context).password.verify({ hash: account.password, password: authKey }));
  if (!right) throw new PublicError(400, "Your current password isn't right.");
  await clearConfirmTries(user.id);
  return { userId: user.id, sessionId: session.id };
}

/** Signs out the other devices. */
export async function changePassword({ authKey, newAuthKey, lock }: RequestOf<"change-password">) {
  const { userId, sessionId } = await confirmPassword(authKey);
  await savePassword(userId, newAuthKey, lock, sessionId);
  return null;
}

/** The old recovery key stops working. */
export async function newRecovery({ authKey, recoveryProof, lock }: RequestOf<"new-recovery">) {
  const { userId } = await confirmPassword(authKey);
  await prisma.$transaction(async (tx) => {
    const now = await lockForUpdate(tx, userId);
    // Only the parts for the recovery key may change: another key here would lose the notes.
    if (now.byPassword !== lock.byPassword || (now.private && now.private.byPassword !== lock.private.byPassword)) throw outdated();
    await tx.vault.update({ where: { userId }, data: { lock, recoveryHash: sha256(recoveryProof) } });
  });
  return null;
}

/** The code goes to the new address, so nobody can take one that isn't theirs. */
export async function emailCode({ email, authKey }: RequestOf<"email-code">) {
  const { userId } = await confirmPassword(authKey);
  await sendCodeTo(email, forNewEmail(userId, email), "use this email for your account");
  return null;
}

export async function changeEmail({ email, code }: RequestOf<"change-email">) {
  const { user } = await requireSession();
  await enforceLimits(limits.signUp(email, await clientIp()));
  await prisma
    .$transaction(async (tx) => {
      await spendCode(tx, forNewEmail(user.id, email), email, code);
      await tx.user.update({ where: { id: user.id }, data: { email, name: email.split("@")[0] } });
    })
    .catch((error) => {
      if (error?.code === "P2002") throw new PublicError(400, "That email already has an account.");
      throw error;
    });
  // It is changed already, so a problem with this email changes nothing.
  await sendEmailChangedEmail(user.email).catch(() => {});
  return null;
}

/** Where someone is signed in, last used first */
export async function devices(): Promise<Device[]> {
  const { user, session } = await requireSession();
  const list = await prisma.session.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    select: { id: true, userAgent: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
  });
  return list
    .map(({ id, userAgent, updatedAt }) => ({ id, browser: userAgent ?? "", usedAt: updatedAt.getTime(), current: id === session.id }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/** The device hears about it at its next sync, locks its notes and asks for the password. */
export async function signOutDevice({ id }: RequestOf<"sign-out-device">) {
  const { user, session } = await requireSession();
  await prisma.session.deleteMany({ where: { userId: user.id, id: { equals: id, not: session.id } } });
  return null;
}

/** Deletes the account and every note, right away. */
export async function deleteAccount({ authKey }: RequestOf<"delete-account">) {
  const { userId } = await confirmPassword(authKey);
  await signOut();
  await prisma.user.delete({ where: { id: userId } });
  return null;
}
