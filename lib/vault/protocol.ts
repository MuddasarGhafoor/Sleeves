import { z } from "zod";

/** What the browser and the server send each other. Used by both, so they always agree. */

const base64url = z.string().regex(/^[A-Za-z0-9_-]+$/);
/** 32 bytes made from the password or recovery key. The secret itself is never sent. */
const key = base64url.length(43);
const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Check the email address."));
const code = z.string().regex(/^\d{6}$/, "The code has 6 digits.");

/** The longest locked note: about 200,000 letters. */
export const MAX_SEALED = 400_000;
/** One request may not get too big for the server. */
export const MAX_PUSH_COUNT = 200;
export const MAX_PUSH_BYTES = 1_500_000;
/** Space for one account: about 20,000 normal notes. */
export const MAX_VAULT_BYTES = 20_000_000;

/** The year 3000 */
const MAX_DATE = 32_503_680_000_000;

const sealed = z.string().regex(/^v1\.[A-Za-z0-9_-]+$/);
/** p1 = from the private notes */
export const sealedRecord = z.string().regex(/^[vp]1\.[A-Za-z0-9_-]+$/);
export const lockSchema = z.object({
  version: z.literal(1),
  kdf: z.object({ memory: z.int(), iterations: z.int(), parallelism: z.int() }),
  salt: base64url.max(64),
  byPassword: sealed.max(200),
  byRecovery: sealed.max(200),
  private: z.object({ byPassword: sealed.max(200), byRecovery: sealed.max(200) }).optional(),
});
const pin = z.object({ id: z.uuid(), sealed: sealed.max(600) });

export const requests = {
  "send-code": z.object({ email }),
  "sign-up": z.object({ email, code, authKey: key, recoveryProof: key, lock: lockSchema }),
  prelogin: z.object({ email }),
  "sign-in": z.object({ email, authKey: key }),
  "sign-out": z.object({}),
  "recover-start": z.object({ email, recoveryProof: key }),
  "recover-finish": z.object({ email, recoveryProof: key, authKey: key, lock: lockSchema }),
  "change-password": z.object({ authKey: key, newAuthKey: key, lock: lockSchema }),
  "delete-account": z.object({ authKey: key }),
  /** Accounts from before private notes also get their private key with this. */
  "new-recovery": z.object({ authKey: key, recoveryProof: key, lock: lockSchema.required({ private: true }) }),
  account: z.object({}),
  /** Sends a code to the new address. */
  "email-code": z.object({ email, authKey: key }),
  "change-email": z.object({ email, code }),
  devices: z.object({}),
  /** Without `id`: every device but this one */
  "sign-out-device": z.object({ id: z.string().max(100).optional() }),
  "set-pin": pin.extend({ proof: key, secret: key }),
  "check-pin": z.object({ id: z.uuid(), proof: key }),
  /** The only request with something readable from a note in it: a link, sent when someone asks for its title. */
  "link-info": z.object({ url: z.url({ protocol: /^https?$/ }).max(4000) }),
  /** Where notifications for this device go. The address comes from its browser. */
  "add-device": z.object({ endpoint: z.url({ protocol: /^https$/ }).max(1000), p256dh: base64url.length(87), auth: base64url.length(22) }),
  "push-key": z.object({}),
  /** Reminds again in an hour. */
  snooze: z.object({ id: z.uuid() }),
  /** Older versions of one note */
  versions: z.object({ id: z.uuid() }),
  sync: z.object({
    since: z.int().min(0),
    changes: z
      .array(
        z.object({
          id: z.uuid(),
          sealed: sealedRecord.max(MAX_SEALED).nullable(),
          base: z.int().min(0),
          /** Set the old text aside first: always, or if that wasn't done in the last hour (versions.ts). */
          keep: z.enum(["hour", "now"]).optional(),
          /** When to send a notification, and its locked words (null = private). Left out = as it was. */
          remind: z.object({ at: z.int().min(0).max(MAX_DATE), text: sealed.max(1500).nullable() }).nullish(),
        }),
      )
      .max(MAX_PUSH_COUNT)
      .refine((changes) => new Set(changes.map((change) => change.id)).size === changes.length),
  }),
};

export type Action = keyof typeof requests;
export type RequestOf<A extends Action> = z.infer<(typeof requests)[A]>;
export type Lock = z.infer<typeof lockSchema>;

type Pin = z.infer<typeof pin>;

/** A signed-in device. `browser` is what its browser says about itself. */
export type Device = { id: string; browser: string; usedAt: number; current: boolean };
export type SealedVersion = { revision: number; sealed: string };
export type SignedIn = { userId: string; email: string; lock: Lock; pin: Pin | null };
export type SyncReply = {
  /** Changes that were saved, with their new revision. The others were made to an older version. */
  accepted: { id: string; revision: number }[];
  /** What changed since `since`, oldest first */
  records: { id: string; sealed: string | null; revision: number }[];
  /** Send this as `since` next time */
  cursor: number;
  /** There is more to fetch */
  more: boolean;
};

export type Replies = {
  "send-code": null;
  "sign-up": SignedIn;
  prelogin: { salt: string; kdf: Lock["kdf"] };
  "sign-in": SignedIn;
  "sign-out": null;
  "recover-start": { lock: Lock };
  "recover-finish": SignedIn;
  "change-password": null;
  "delete-account": null;
  "new-recovery": null;
  "email-code": null;
  "change-email": null;
  devices: Device[];
  "sign-out-device": null;
  account: { lock: Lock; pin: Pin | null };
  "set-pin": null;
  /**
   * Wrong PIN: `secret` is null. `pin` is the one there is now: another id = it was changed on
   * another device, null = no tries left or no PIN, so the password is needed.
   */
  "check-pin": { secret: string | null; triesLeft: number; pin: Pin | null };
  "link-info": { title: string };
  "add-device": null;
  "push-key": { key: string };
  snooze: null;
  versions: SealedVersion[];
  /** `email`: it can have been changed on another device. */
  sync: SyncReply & { email: string };
};
