"use client";

import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useAutoLock } from "@/components/vault/auto-lock";
import { enterPrivate, leavePrivate, watchPrivateAddress } from "@/components/vault/use-place";
import { ApiError, call, OfflineError } from "@/lib/vault/api";
import { BACKUP_INFO, openBackup, privateKeyWith, writeBackup, type Backup, type BackupInfo } from "@/lib/vault/backup";
import {
  changePassword,
  createPin,
  createVault,
  isPrivate,
  passwordKeys,
  pinProof,
  recoveryProof,
  renewRecovery,
  unlockPrivate,
  unlockRecord,
  unlockVault,
  unlockWithPin,
  WrongSecretError,
  type PasswordKeys,
  type SpaceKeys,
  type VaultKey,
} from "@/lib/vault/crypto";
import { applyChange, expiredNotes, groupItems, type Change, type Note, type VaultData, type VaultItem } from "@/lib/vault/model";
import { sealedSize } from "@/lib/vault/keep";
import { MAX_SEALED, MAX_VAULT_BYTES, type SignedIn } from "@/lib/vault/protocol";
import { sealItem } from "@/lib/vault/reminders";
import type { Task } from "@/lib/vault/tasks";
import {
  clearAccount,
  exclusive,
  readAccount,
  readRecords,
  recordStore,
  startAccount,
  updateAccount,
  type Account,
} from "@/lib/vault/storage";
import { saveLocally, syncVault, type LocalRecord, type Update } from "@/lib/vault/sync";
import { keepBefore, type NoteVersion } from "@/lib/vault/versions";

/**
 * There are two spaces: the normal notes, open as long as the device is signed in, and the private
 * notes, open only after the PIN or password. `private` is there while they are open, and then
 * the whole app shows them instead. Its key and readable notes live only here, in memory: locking,
 * closing or reloading the page forgets them.
 */
type OpenState = {
  status: "open";
  account: Account;
  key: CryptoKey;
  data: VaultData;
  private: { key: CryptoKey; data: VaultData } | null;
  /** Shown once, after making the account */
  recoveryKey?: string;
};
type State =
  | { status: "loading" | "unavailable" | "signed-out" }
  /** The account is on this device, but not its key: the password is needed. */
  | { status: "locked"; account: Account; notice?: string }
  | OpenState;

export type SyncState =
  | { status: "first" | "syncing" | "synced" | "offline" }
  | { status: "problem"; message: string };

const SAVE_DELAY = 800;
const CHECK_EVERY = 20_000;

const StateContext = createContext<State>({ status: "loading" });
const SyncContext = createContext<SyncState>({ status: "synced" });
/** `checking` is true while someone waits for a sync they asked for. */
const SyncNowContext = createContext<{ checking: boolean; syncNow: () => void }>({ checking: false, syncNow: () => {} });
const ActionsContext = createContext<Actions | null>(null);
const OpenContext = createContext<OpenVault | null>(null);

type Actions = ReturnType<typeof makeActions> & {
  /** Shows the private notes. The key comes from the PIN or the password. */
  openPrivate: (key: CryptoKey) => Promise<void>;
  /** Back to the normal notes, in every tab. */
  lockPrivate: () => void;
  /** Waits until this device has everything. False without internet. */
  untilSynced: () => Promise<boolean>;
  /** Everything on this device in one locked file. */
  makeBackup: () => Promise<string>;
  /** What a note said before, newest first. Needs internet: they are not on the device. */
  olderVersions: (id: string) => Promise<NoteVersion[]>;
  noteBackup: (part: Partial<Pick<BackupInfo, "savedAt" | "quietUntil">>) => void;
  /**
   * Adds what is missing. `typed` opens the file. Private notes in it also need this account's
   * password, which is asked for only if `typed` isn't the same.
   */
  restoreBackup: (backup: Backup, typed: string, password?: string) => Promise<Restored>;
};

export type Restored =
  | { status: "password" | "no-private" | "full" }
  | { status: "done"; count: number; unreadable: number; undo: () => void };

/** The space on the screen */
type OpenVault = {
  data: VaultData;
  isPrivate: boolean;
  /** `keepOld` = the text it takes the place of becomes an older version in any case. */
  commit: (change: Partial<Change>, keepOld?: boolean) => void;
  /** To the other space. Moving into the private notes needs their key. */
  moveNotes: (notes: (Note | Task)[], privateKey?: CryptoKey) => void;
  /** Tells when another device or tab changed an item. */
  watch: (id: string, listener: (item: VaultItem) => void) => () => void;
};

/** To show once. `finish` makes it the one that works. */
export type NewRecovery = { key: string; finish: () => Promise<void> };

type Message = { ids: string[] } | { account: true } | { lock: true };

const isSignedOut = (error: unknown) => error instanceof ApiError && error.status === 401;

/** What is in the records, as far as the keys can open them. */
async function readable(keys: SpaceKeys, records: Pick<LocalRecord, "id" | "sealed">[]): Promise<Update[]> {
  let unreadable = 0;
  const updates = await Promise.all(
    records.map(async ({ id, sealed }): Promise<Update | null> => {
      const secret = sealed !== null && isPrivate(sealed);
      const key = secret ? keys.private : keys.normal;
      if (!sealed || !key) return { id, private: secret, item: null };
      try {
        return { id, private: secret, item: await unlockRecord<VaultItem>(key, id, sealed) };
      } catch {
        unreadable += 1;
        return null;
      }
    }),
  );
  if (unreadable > 0) toast.error(`${unreadable} saved ${unreadable === 1 ? "item" : "items"} couldn't be read.`);
  return updates.filter((update) => update !== null);
}

/** Everything in one space. Call inside `exclusive`. */
async function readSpace(keys: SpaceKeys, secret: boolean): Promise<VaultData> {
  const records = (await readRecords()).filter(
    ({ sealed, waiting }) =>
      sealed !== null &&
      isPrivate(sealed) === secret &&
      // Moved to private on another device while it was changed here.
      (secret || !waiting || !isPrivate(waiting.sealed)),
  );
  return groupItems((await readable(keys, records)).flatMap((update) => update.item ?? []));
}

/** Shows new versions, each in its own space. */
function withUpdates(state: OpenState, updates: Update[]): OpenState {
  const next = (data: VaultData, secret: boolean) => {
    const save = updates.flatMap((update) => (update.private === secret && update.item ? [update.item] : []));
    const saved = new Set(save.map((item) => item.id));
    return applyChange(data, { save, remove: updates.flatMap(({ id }) => (saved.has(id) ? [] : [id])) });
  };
  return {
    ...state,
    data: next(state.data, false),
    private: state.private && { ...state.private, data: next(state.private.data, true) },
  };
}

type Set = React.Dispatch<React.SetStateAction<State>>;
type Tools = {
  set: Set;
  tell: (message: Message) => void;
  reauth: React.RefObject<string | null>;
  forgetDevice: () => Promise<void>;
};

async function openAccount(account: Account, set: Set, recoveryKey?: string) {
  const { key } = account;
  if (!key) return set({ status: "locked", account });
  // Waits for saves that are still going on.
  const data = await exclusive(() => readSpace({ normal: key, private: null }, false));
  set({ status: "open", account, key, data, private: null, recoveryKey });
}

/** Everything around the account. `account` is the one on this device, if any. */
function makeActions(account: Account | null, { set, tell, reauth, forgetDevice }: Tools) {
  const needAccount = () => {
    if (!account) throw new Error("Nobody is signed in.");
    return account;
  };
  const needKey = () => {
    const { key } = needAccount();
    if (!key) throw new Error("The notes are locked.");
    return key;
  };

  /** After signing in. Changes on this device that aren't online yet stay, if it's the same account. */
  const start = async (signedIn: SignedIn, key: CryptoKey, recoveryKey?: string) => {
    const next: Account = { ...signedIn, key };
    await exclusive(async () =>
      (await readAccount())?.userId === next.userId ? updateAccount(next) : startAccount(next),
    );
    tell({ account: true });
    // Asks the browser not to clear the notes when it runs low on space.
    void navigator.storage?.persist?.();
    await openAccount(next, set, recoveryKey);
  };

  const save = async (part: Partial<Account>) => {
    const { userId } = needAccount();
    const next = await exclusive(async () => {
      const now = await readAccount();
      if (now?.userId !== userId) throw new Error("Another account is signed in.");
      const changed = { ...now, ...part };
      await updateAccount(changed);
      return changed;
    });
    tell({ account: true });
    set((current) => ("account" in current ? { ...current, account: next } : current));
  };

  /** For requests that need to be signed in. */
  const online = async <T,>(request: Promise<T>) => {
    try {
      return await request;
    } catch (error) {
      if (isSignedOut(error)) await forgetDevice();
      throw error;
    }
  };

  /** A new recovery key. Only `finish` saves it, so nothing changes until it was written down. */
  const recoveryFor = async (lock: Account["lock"], keys: PasswordKeys) => {
    const made = await renewRecovery(lock, keys);
    const finish = async () => {
      await online(call("new-recovery", { authKey: keys.authKey, recoveryProof: made.recoveryProof, lock: made.lock }));
      await save({ lock: made.lock });
    };
    return { key: made.key, recovery: { key: made.recoveryKey, finish } };
  };

  /** Checks a password with the server. */
  const signInOnline = async (email: string, password: string) => {
    const keys = await passwordKeys(password, await call("prelogin", { email }));
    const signedIn = await call("sign-in", { email, authKey: keys.authKey });
    return { signedIn, vault: await unlockVault(signedIn.lock, keys) };
  };

  return {
    sendCode: (email: string) => call("send-code", { email }),

    async signUp(email: string, code: string, password: string) {
      const vault = await createVault(password);
      const { authKey, lock } = vault;
      const next = await call("sign-up", { email, code, authKey, recoveryProof: vault.recoveryProof, lock });
      await start(next, vault.key, vault.recoveryKey);
    },
    recoveryKeySaved: () => set((current) => (current.status === "open" ? { ...current, recoveryKey: undefined } : current)),

    async signIn(email: string, password: string) {
      const { signedIn, vault } = await signInOnline(email, password);
      await start(signedIn, vault.key);
    },

    /** Forgot the password: sets a new one and signs out every other device. */
    async recover(email: string, recoveryKey: string, newPassword: string) {
      const proof = await recoveryProof(recoveryKey);
      const { lock } = await call("recover-start", { email, recoveryProof: proof });
      const vault = await changePassword(lock, { recoveryKey }, newPassword);
      const next = await call("recover-finish", { email, recoveryProof: proof, authKey: vault.authKey, lock: vault.lock });
      await start(next, vault.key);
    },

    /** This device was signed out. Without internet, the password still opens what is on it. */
    async unlock(password: string) {
      const { userId, email, lock } = needAccount();
      try {
        const { signedIn, vault } = await signInOnline(email, password);
        return await start(signedIn, vault.key);
      } catch (error) {
        if (error instanceof ApiError && error.status === 400) throw new WrongSecretError();
        if (!(error instanceof OfflineError)) throw error;
      }
      const keys = await passwordKeys(password, lock);
      const vault = await unlockVault(lock, keys);
      // The first sync signs in again with this.
      reauth.current = keys.authKey;
      await start({ userId, email, lock, pin: null }, vault.key);
    },

    /** Another device can have changed the PIN or password. */
    refresh: async () => save(await online(call("account", {}))),

    /** The key of the private notes, or what to say when the PIN is wrong. Without a PIN, `account.pin` is gone too. */
    async tryPin(pin: string): Promise<{ key: CryptoKey } | { problem: string }> {
      const key = needKey();
      let lock = needAccount().pin;
      while (lock) {
        const reply = await online(call("check-pin", { id: lock.id, proof: await pinProof(key, lock, pin) }));
        if (reply.secret) return { key: (await unlockWithPin(key, lock, reply.secret)).key };
        if (reply.pin?.id === lock.id) {
          return { problem: `Wrong PIN. ${reply.triesLeft} ${reply.triesLeft === 1 ? "try" : "tries"} left.` };
        }
        // Another PIN was set on another device: these digits can be that one.
        await save({ pin: reply.pin });
        lock = reply.pin;
      }
      return { problem: "" };
    },

    /**
     * The key of the private notes. An account from before private notes first gets one, together
     * with a new recovery key.
     */
    async privateByPassword(password: string): Promise<{ key: VaultKey; recovery?: NewRecovery }> {
      const { lock } = needAccount();
      if (lock.private) return { key: await unlockPrivate(lock, { password }) };

      const now = await online(call("account", {}));
      const keys = await passwordKeys(password, now.lock);
      if (now.lock.private) {
        const key = await unlockPrivate(now.lock, keys);
        await save(now);
        return { key };
      }
      return recoveryFor(now.lock, keys);
    },

    async newRecovery(password: string): Promise<NewRecovery> {
      const { lock } = await online(call("account", {}));
      return (await recoveryFor(lock, await passwordKeys(password, lock))).recovery;
    },

    /** Sends a code to the new address. */
    async sendEmailCode(email: string, password: string) {
      const { lock } = await online(call("account", {}));
      const { authKey } = await passwordKeys(password, lock);
      await online(call("email-code", { email, authKey }));
    },
    async changeEmail(email: string, code: string) {
      await online(call("change-email", { email, code }));
      await save({ email });
    },

    devices: () => online(call("devices", {})),
    /** Without `id`: every device but this one */
    signOutDevice: (id?: string) => online(call("sign-out-device", { id })),

    async setPin({ raw }: Pick<VaultKey, "raw">, pin: string) {
      const { lock, proof, secret } = await createPin(needKey(), raw, pin);
      await online(call("set-pin", { ...lock, proof, secret }));
      await save({ pin: lock });
    },

    async changePassword(password: string, newPassword: string) {
      const { lock } = await online(call("account", {}));
      const keys = await passwordKeys(password, lock);
      const next = await changePassword(lock, keys, newPassword);
      await online(call("change-password", { authKey: keys.authKey, newAuthKey: next.authKey, lock: next.lock }));
      await save({ lock: next.lock });
    },

    unsynced: async () => (await recordStore(needAccount().userId).dirty()).length,

    async signOut() {
      await call("sign-out", {});
      await exclusive(clearAccount);
      tell({ account: true });
      set({ status: "signed-out" });
    },

    async deleteAccount(password: string) {
      const { authKey } = await passwordKeys(password, needAccount().lock);
      await online(call("delete-account", { authKey }));
      await exclusive(clearAccount);
      tell({ account: true });
      set({ status: "signed-out" });
    },
  };
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [sync, setSync] = useState<SyncState>({ status: "synced" });
  const waiting = useRef(0);
  const channel = useRef<BroadcastChannel>(undefined);
  const reauth = useRef<string | null>(null);
  /** The same as in the state, for work that is going on */
  const privateKey = useRef<CryptoKey | null>(null);
  const watchers = useRef(new Map<string, (item: VaultItem) => void>());
  const syncSoon = useRef<(delay?: number) => void>(() => {});
  const runSync = useRef<() => Promise<void>>(async () => {});
  const [checking, setChecking] = useState(false);
  const syncStatus = useRef(sync.status);
  useEffect(() => {
    syncStatus.current = sync.status;
  }, [sync.status]);

  const tell = useCallback((message: Message) => channel.current?.postMessage(message), []);

  const show = useCallback((updates: Update[]) => {
    setState((current) => (current.status === "open" ? withUpdates(current, updates) : current));
    const secret = privateKey.current !== null;
    for (const update of updates) if (update.item && update.private === secret) watchers.current.get(update.id)?.(update.item);
  }, []);

  /** The server signed this device out: from now on, only the password opens the notes here. */
  const forgetDevice = useCallback(async () => {
    const next = await exclusive(async () => {
      const account = await readAccount();
      if (!account?.key) return null;
      const locked: Account = { ...account, key: undefined };
      await updateAccount(locked);
      return locked;
    });
    if (!next) return;
    tell({ account: true });
    toast.dismiss();
    setState({ status: "locked", account: next, notice: "This device was signed out. Enter your password to open your notes." });
  }, [tell]);

  const isPrivateOpen = state.status === "open" && state.private !== null;
  const lockHere = useCallback(() => {
    if (!privateKey.current) return;
    privateKey.current = null;
    // They can name private notes and categories, and their Undo belongs to the private notes.
    toast.dismiss();
    setState((current) => (current.status === "open" ? { ...current, private: null } : current));
    leavePrivate();
  }, []);
  useAutoLock(isPrivateOpen, () => {
    lockHere();
    toast("Private notes locked");
  });
  // Before the screen is drawn, so the colors change together with the notes.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-private", isPrivateOpen);
    return () => document.documentElement.removeAttribute("data-private");
  }, [isPrivateOpen]);
  useEffect(() => {
    // Signed out, or another account.
    if (!isPrivateOpen) privateKey.current = null;
    return watchPrivateAddress(isPrivateOpen, lockHere);
  }, [isPrivateOpen, lockHere]);

  useEffect(() => {
    if (!navigator.locks || !globalThis.crypto?.subtle) {
      queueMicrotask(() => setState({ status: "unavailable" }));
      return;
    }
    readAccount()
      .then((account) => (account ? openAccount(account, setState) : setState({ status: "signed-out" })))
      .catch(() => setState({ status: "unavailable" }));
    const warnWhileSaving = (event: BeforeUnloadEvent) => {
      if (waiting.current > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", warnWhileSaving);
    return () => window.removeEventListener("beforeunload", warnWhileSaving);
  }, []);

  const key = state.status === "open" ? state.key : null;
  const account = "account" in state ? state.account : null;
  const userId = account?.userId ?? null;

  // Other tabs of this browser.
  useEffect(() => {
    const listener = new BroadcastChannel("vault");
    channel.current = listener;
    listener.onmessage = async ({ data: message }: MessageEvent<Message>) => {
      if ("lock" in message) lockHere();
      else if ("account" in message) {
        const now = await readAccount();
        if (!now) setState({ status: "signed-out" });
        else if (!now.key) setState((current) => (current.status === "locked" ? current : { status: "locked", account: now }));
        else if (key && userId === now.userId) setState((current) => ("account" in current ? { ...current, account: now } : current));
        else await openAccount(now, setState);
      } else if (key && userId) {
        await exclusive(async () => {
          const records = await recordStore(userId).read(message.ids);
          const gone = message.ids.filter((id) => !records.has(id)).map((id) => ({ id, sealed: null }));
          show(await readable({ normal: key, private: privateKey.current }, [...records.values(), ...gone]));
        });
      }
    };
    return () => listener.close();
  }, [key, userId, show, lockHere]);

  // Keeps this device and the server the same while the vault is open.
  useEffect(() => {
    if (!key || !userId) return;
    const store = recordStore(userId);
    let stopped = false;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const request = async (body: Parameters<typeof call<"sync">>[1]) => {
      const reply = await call("sync", body);
      // Changed on another device. Needed to sign in here again.
      const next = await exclusive(async () => {
        const now = await readAccount();
        if (now?.userId !== userId || now.email === reply.email) return null;
        const changed = { ...now, email: reply.email };
        await updateAccount(changed);
        return changed;
      });
      if (next) {
        tell({ account: true });
        setState((current) => ("account" in current ? { ...current, account: next } : current));
      }
      return reply;
    };
    const send: Parameters<typeof syncVault>[0]["send"] = async (body) => {
      try {
        return await request(body);
      } catch (error) {
        const authKey = reauth.current;
        reauth.current = null;
        if (!isSignedOut(error) || !authKey) throw error;
        await call("sign-in", { email: (await readAccount())!.email, authKey }).catch(() => {
          throw error;
        });
        return request(body);
      }
    };

    const run = async () => {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      running = true;
      again = false;
      try {
        await navigator.locks.request("vault-sync", () =>
          syncVault({
            store,
            keys: () => ({ normal: key, private: privateKey.current }),
            send,
            exclusive,
            onChange: (updates, copies) => {
              tell({ ids: updates.map((update) => update.id) });
              if (stopped) return;
              show(updates);
              if (copies > 0) toast("Something was changed on two devices. Both versions are kept.");
            },
          }),
        );
        reauth.current = null;
        if (!stopped) setSync({ status: "synced" });
      } catch (error) {
        if (stopped) return;
        if (error instanceof OfflineError) setSync({ status: "offline" });
        else if (isSignedOut(error)) await forgetDevice();
        else {
          console.error("[sync]", error);
          const message = error instanceof ApiError ? error.message : "Your notes are safe here, but couldn't go online.";
          setSync({ status: "problem", message });
        }
      } finally {
        running = false;
        if (again) void run();
      }
    };

    syncSoon.current = (delay = 0) => {
      clearTimeout(timer);
      timer = setTimeout(run, delay);
    };
    runSync.current = run;
    const onShow = () => {
      if (document.visibilityState === "visible") void run();
    };
    const onOffline = () => setSync({ status: "offline" });

    void store.cursor().then((cursor) => {
      if (stopped) return;
      setSync({ status: cursor === 0 ? "first" : "syncing" });
      void run();
    });
    const interval = setInterval(onShow, CHECK_EVERY);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    window.addEventListener("online", onShow);
    window.addEventListener("offline", onOffline);
    return () => {
      // The last changes still go online.
      void run();
      stopped = true;
      syncSoon.current = () => {};
      runSync.current = async () => {};
      clearTimeout(timer);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
      window.removeEventListener("online", onShow);
      window.removeEventListener("offline", onOffline);
    };
  }, [key, userId, show, tell, forgetDevice]);

  /** Saves in one space. `moved` = the items may come from the other one. */
  const write = useCallback(
    (key: CryptoKey, secret: boolean, { save = [], remove = [] }: Partial<Change>, moved = false, keepOld = false) => {
      if (!userId || (save.length === 0 && remove.length === 0)) return;
      const updates: Update[] = [
        ...save.map((item) => ({ id: item.id, private: secret, item })),
        ...remove.map((id) => ({ id, private: secret, item: null })),
      ];
      setState((current) => (current.status === "open" ? withUpdates(current, updates) : current));
      setSync((current) => (current.status === "synced" ? { status: "syncing" } : current));
      waiting.current += 1;
      exclusive(async () => {
        const sealed = await Promise.all(
          save.map(async (item) => ({
            ...(await sealItem(key, item, secret)),
            keepOld: async (base: string) => {
              if (item.type !== "note") return undefined;
              const before = await unlockRecord<VaultItem>(key, item.id, base).catch(() => null);
              return keepOld ? "now" : keepBefore(before, item);
            },
          })),
        );
        if (sealed.some((record) => record.sealed.length > MAX_SEALED)) throw new TooLongError();
        await saveLocally(recordStore(userId), [...sealed, ...remove.map((id) => ({ id, sealed: null }))], moved);
      })
        .then(() => {
          tell({ ids: updates.map((update) => update.id) });
          syncSoon.current(SAVE_DELAY);
        })
        .catch((error) => {
          if (error instanceof TooLongError) {
            toast.error("This is too long to save. Move part of it to another note.");
            return;
          }
          console.error("[vault] Could not save.", error);
          toast.error("Your last change couldn't be saved. Copy it somewhere safe and reload the page.");
        })
        .finally(() => {
          waiting.current -= 1;
        });
    },
    [userId, tell],
  );

  const openSpace = state.status === "open" ? (state.private ?? state) : null;
  const data = openSpace?.data ?? null;
  const spaceKey = openSpace?.key ?? null;
  const backupInfo = state.status === "open" ? state.data.backup : null;
  const commit = useCallback(
    (change: Partial<Change>, keepOld = false) => {
      if (spaceKey) write(spaceKey, isPrivateOpen, change, false, keepOld);
    },
    [spaceKey, isPrivateOpen, write],
  );

  const moveNotes = useCallback(
    (notes: (Note | Task)[], given?: CryptoKey) => {
      const secret = isPrivateOpen ? spaceKey : given;
      if (!key || !secret || notes.length === 0) return;
      const move = (list: (Note | Task)[], toPrivate: boolean) => write(toPrivate ? secret : key, toPrivate, { save: list }, true);
      // Each space has its own categories.
      move(notes.map((note) => ({ ...note, categoryId: null })), !isPrivateOpen);
      const what = notes.length > 1 ? `${notes.length} notes moved` : "Moved";
      toast(`${what} ${isPrivateOpen ? "to your normal notes" : "to your private notes"}`, {
        action: { label: "Undo", onClick: () => move(notes, isPrivateOpen) },
      });
    },
    [key, spaceKey, isPrivateOpen, write],
  );

  // Notes that were in the trash for 30 days.
  const upToDate = sync.status === "synced";
  useEffect(() => {
    if (!data || !upToDate) return;
    const expired = expiredNotes(data);
    if (expired.length > 0) commit({ remove: expired });
  }, [data, upToDate, commit]);

  const watch = useCallback((id: string, listener: (item: VaultItem) => void) => {
    watchers.current.set(id, listener);
    return () => void watchers.current.delete(id);
  }, []);

  const actions = useMemo<Actions>(() => {
    const untilSynced = async () => {
      await runSync.current();
      for (let waited = 0; waited < 60_000; waited += 200) {
        const status = syncStatus.current;
        if (status === "synced") return true;
        if (status === "offline" || status === "problem") return false;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return false;
    };
    return {
      ...makeActions(account, { set: setState, tell, reauth, forgetDevice }),
      openPrivate: async (secret) => {
        if (!key) return;
        // Inside `exclusive`, so no change can come in between reading and showing.
        await exclusive(async () => {
          const data = await readSpace({ normal: key, private: secret }, true);
          privateKey.current = secret;
          setState((current) => (current.status === "open" ? { ...current, private: { key: secret, data } } : current));
        });
        toast.dismiss();
        enterPrivate();
        // Combines what had to wait for the key.
        syncSoon.current();
      },
      lockPrivate: () => {
        lockHere();
        tell({ lock: true });
      },
      untilSynced,
      olderVersions: async (id) => {
        // The last change first: it can make a new version.
        await untilSynced();
        const list = await call("versions", { id });
        const notes = await Promise.all(
          list.map(async ({ revision, sealed }): Promise<NoteVersion | null> => {
            const opens = isPrivate(sealed) ? privateKey.current : key;
            const note = opens && (await unlockRecord<Note>(opens, id, sealed).catch(() => null));
            return note && { revision, note };
          }),
        );
        return notes.filter((version) => version !== null);
      },
      makeBackup: async () => {
        if (!account) throw new Error("Nobody is signed in.");
        // The recovery key can have been changed on another device. Without internet, the old one opens the file.
        const { lock } = await call("account", {}).catch(() => account);
        return writeBackup(lock, await exclusive(readRecords));
      },
      noteBackup: (part) => {
        if (key) write(key, false, { save: [{ ...(backupInfo ?? BACKUP_INFO), ...part }] });
      },
      restoreBackup: async (backup, typed, password) => {
        if (!account || !key) throw new Error("The notes are locked.");
        const here = (await exclusive(readRecords)).filter((record) => record.sealed !== null);
        const found = await openBackup(backup, typed, new Set(here.map((record) => record.id)));
        const items = [...found.normal, ...found.private];
        const size = here.reduce((sum, record) => sum + record.sealed!.length, 0) + items.reduce((sum, item) => sum + sealedSize(item), 0);
        if (size > MAX_VAULT_BYTES) return { status: "full" };

        if (found.private.length > 0) {
          if (!account.lock.private) return { status: "no-private" };
          const secret = await privateKeyWith(account.lock, password ?? typed);
          if (!secret && password !== undefined) throw new WrongSecretError();
          if (!secret) return { status: "password" };
          write(secret, true, { save: found.private });
        }
        write(key, false, { save: found.normal });
        const undo = () => write(key, false, { remove: items.map((item) => item.id) });
        return { status: "done", count: items.length, unreadable: found.unreadable, undo };
      },
    };
  }, [account, key, backupInfo, tell, forgetDevice, lockHere, write]);
  const syncNow = useCallback(async () => {
    setChecking(true);
    // Long enough to see that something happened.
    await Promise.all([runSync.current(), new Promise((resolve) => setTimeout(resolve, 700))]);
    setChecking(false);
  }, []);
  const syncControl = useMemo(() => ({ checking, syncNow }), [checking, syncNow]);
  const open = useMemo(
    () => (data ? { data, isPrivate: isPrivateOpen, commit, moveNotes, watch } : null),
    [data, isPrivateOpen, commit, moveNotes, watch],
  );

  return (
    <StateContext value={state}>
      <ActionsContext value={actions}>
        <SyncContext value={sync}>
          <SyncNowContext value={syncControl}>
            <OpenContext value={open}>{children}</OpenContext>
          </SyncNowContext>
        </SyncContext>
      </ActionsContext>
    </StateContext>
  );
}

class TooLongError extends Error {}

export const useVaultState = () => use(StateContext);
export const useSyncState = () => use(SyncContext);
export const useSyncNow = () => use(SyncNowContext);

export function useVaultActions() {
  const actions = use(ActionsContext);
  if (!actions) throw new Error("useVaultActions needs a VaultProvider.");
  return actions;
}

/** The readable notes and how to change them. Only for screens shown while the vault is open. */
export function useVault(): OpenVault {
  const open = use(OpenContext);
  if (!open) throw new Error("useVault needs an open vault.");
  return open;
}
