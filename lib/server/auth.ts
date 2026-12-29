import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { PublicError } from "@/lib/server/errors";
import { prisma } from "@/lib/server/prisma";

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/**
 * Better Auth looks after sessions, cookies and password hashes. Its own web addresses
 * (/api/auth/...) are not switched on: everything goes through app/api/[action]/route.ts.
 * Its "password" is the sign-in key made in the browser, never the real password.
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: { enabled: true, disableSignUp: true },
  // A device stays signed in for 60 days after it was last used.
  session: { expiresIn: 60 * DAY, updateAge: DAY },
  // Nobody needs to know where someone was.
  advanced: { ipAddress: { disableIpTracking: true } },
  // nextCookies lets our routes set the session cookie. Must be the last plugin.
  plugins: [nextCookies()],
});

export async function requireSession() {
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current) throw new PublicError(401, "Sign in again to continue.");
  // For "last used" in the list of devices. Better Auth itself does this once a day.
  const { id, updatedAt } = current.session;
  if (Date.now() - updatedAt.getTime() > HOUR * 1000) await prisma.session.updateMany({ where: { id }, data: { updatedAt: new Date() } });
  return current;
}
