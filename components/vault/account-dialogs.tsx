"use client";

import { useEffect, useState } from "react";
import { AtSign, ChevronRight, Grid3x3, KeyRound, LifeBuoy, LoaderCircle, Monitor, MonitorSmartphone, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAutoLock } from "@/components/vault/auto-lock";
import { SaveRecoveryKey } from "@/components/vault/entry-parts";
import {
  DigitsInput,
  EmailField,
  FormError,
  FormMessage,
  NewPasswordFields,
  PasswordField,
  readEmail,
  readNewPassword,
  readText,
  useForm,
  useWork,
} from "@/components/vault/form";
import { NewPin } from "@/components/vault/new-pin";
import { cn } from "@/lib/utils";
import { useVaultActions, useVaultState, type NewRecovery } from "@/components/vault/vault-provider";
import { dayLabel, useClock } from "@/components/vault/when";
import type { VaultKey } from "@/lib/vault/crypto";
import { describeDevice } from "@/lib/vault/devices";
import type { Device } from "@/lib/vault/protocol";
import { dayOf } from "@/lib/vault/tasks";

type DialogProps = { onClose: () => void };

function AccountDialog({ title, text, onClose, children }: DialogProps & { title: string; text: string; children: React.ReactNode }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Buttons({ busy, action, destructive, onClose, onClick }: DialogProps & {
  busy: boolean;
  action: string;
  destructive?: boolean;
  onClick?: () => void;
}) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button type={onClick ? "button" : "submit"} variant={destructive ? "destructive" : "default"} disabled={busy} onClick={onClick}>
        {busy && <LoaderCircle className="animate-spin" />}
        {action}
      </Button>
    </DialogFooter>
  );
}

const settings = [
  ["email", AtSign, "Change email", EmailDialog],
  ["password", KeyRound, "Change password", PasswordDialog],
  ["pin", Grid3x3, "Change PIN", PinDialog],
  ["recovery", LifeBuoy, "New recovery key", RecoveryKeyDialog],
  ["devices", MonitorSmartphone, "Your devices", DevicesDialog],
  ["delete", Trash2, "Delete account", DeleteAccountDialog],
] as const;

/** Everything about the account itself. Each row opens its own window in place of this one. */
export function SecurityDialog({ onClose }: DialogProps) {
  const state = useVaultState();
  const [open, setOpen] = useState<(typeof settings)[number][0] | null>(null);
  const Setting = settings.find(([name]) => name === open)?.[3];
  if (Setting) return <Setting onClose={onClose} />;

  const hasPin = "account" in state && state.account.pin !== null;
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Account and security</DialogTitle>
        </DialogHeader>
        <ul className="-mx-4 -mb-4 divide-y border-t">
          {/* The first PIN is chosen when the private notes are opened. */}
          {settings.map(([name, Icon, label]) =>
            name === "pin" && !hasPin ? null : (
              <li key={name} className="group/row">
                <button
                  type="button"
                  onClick={() => setOpen(name)}
                  className={cn(
                    "flex h-12 w-full items-center gap-3 px-4 text-left outline-none group-last/row:rounded-b-xl hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                    name === "delete" && "text-destructive",
                  )}
                >
                  <Icon className={cn("size-4.5 shrink-0", name !== "delete" && "text-muted-foreground")} />
                  <span className="flex-1">{label}</span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              </li>
            ),
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** The password first (it's needed to lock the private notes with the new PIN), then the PIN. */
export function PinDialog({ onClose }: DialogProps) {
  const { privateByPassword, setPin } = useVaultActions();
  const [key, setKey] = useState<VaultKey | null>(null);
  const { busy, error, onSubmit } = useForm(async (form) => setKey((await privateByPassword(readText(form, "password"))).key));
  // With the password typed, nobody else may choose the PIN.
  useAutoLock(true, onClose);

  return (
    <AccountDialog
      title="Change PIN"
      text="It opens your private notes on all your devices. After five wrong tries, your password is needed."
      onClose={onClose}
    >
      {key ? (
        <NewPin
          onSave={async (pin) => {
            await setPin(key, pin);
            toast.success("PIN saved");
            onClose();
          }}
        />
      ) : (
        <form onSubmit={onSubmit} className="grid gap-4">
          <PasswordField label="Your password" autoFocus noAutofill />
          <FormMessage error={error} />
          <Buttons busy={busy} action="Next" onClose={onClose} />
        </form>
      )}
    </AccountDialog>
  );
}

export function PasswordDialog({ onClose }: DialogProps) {
  const { changePassword } = useVaultActions();
  const { busy, error, onSubmit } = useForm(async (form) => {
    await changePassword(readText(form, "password"), readNewPassword(form));
    toast.success("Password changed");
    onClose();
  }, "Your current password isn't right.");
  return (
    <AccountDialog title="Change password" text="Your other devices are signed out. Your PIN and recovery key stay the same." onClose={onClose}>
      <form onSubmit={onSubmit} className="grid gap-4">
        <PasswordField label="Current password" autoFocus />
        <NewPasswordFields />
        <FormMessage error={error} />
        <Buttons busy={busy} action="Change password" onClose={onClose} />
      </form>
    </AccountDialog>
  );
}

/** For someone who lost the old one but is still signed in. The old one works until the new one was saved. */
export function RecoveryKeyDialog({ onClose }: DialogProps) {
  const { newRecovery } = useVaultActions();
  const [made, setMade] = useState<NewRecovery | null>(null);
  const { busy, error, onSubmit } = useForm(async (form) => setMade(await newRecovery(readText(form, "password"))));
  // The key opens everything, so it doesn't stay on the screen.
  useAutoLock(true, onClose);

  return (
    <AccountDialog
      title="New recovery key"
      text={
        made
          ? "Save it now, it's shown only once. When you continue, the old key stops working."
          : "Lost the old one? Make a new one here. It opens all your notes if you forget your password."
      }
      onClose={onClose}
    >
      {made ? (
        <SaveRecoveryKey
          recoveryKey={made.key}
          title={null}
          onSaved={async () => {
            await made.finish();
            toast.success("New recovery key saved");
            onClose();
          }}
        />
      ) : (
        <form onSubmit={onSubmit} className="grid gap-4">
          <PasswordField label="Your password" autoFocus />
          <FormMessage error={error} />
          <Buttons busy={busy} action="Next" onClose={onClose} />
        </form>
      )}
    </AccountDialog>
  );
}

/** The new address first has to receive a code. */
export function EmailDialog({ onClose }: DialogProps) {
  const state = useVaultState();
  const { sendEmailCode, changeEmail } = useVaultActions();
  const [email, setEmail] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const current = "account" in state ? state.account.email : "";

  const asking = useForm(async (form) => {
    const next = readEmail(form);
    if (next === current) throw new FormError("That's the email you have now.");
    await sendEmailCode(next, readText(form, "password"));
    setEmail(next);
  });
  const checking = useWork();
  const finish = (value: string) =>
    checking.run(async () => {
      try {
        await changeEmail(email!, value);
      } catch (reason) {
        setCode("");
        throw reason;
      }
      toast.success("Email changed");
      onClose();
    });

  if (email) {
    return (
      <AccountDialog title="Check your email" text={`We sent a code with 6 digits to ${email}. It works for 15 minutes.`} onClose={onClose}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void finish(code);
          }}
          className="grid gap-4"
        >
          <DigitsInput length={6} label="Code from the email" value={code} onChange={setCode} onDone={finish} disabled={checking.busy} />
          <FormMessage error={checking.error} />
          <Buttons busy={checking.busy} action="Change email" onClose={onClose} />
        </form>
      </AccountDialog>
    );
  }
  return (
    <AccountDialog title="Change email" text={`You sign in with ${current} now. We'll send a code to the new address first.`} onClose={onClose}>
      <form onSubmit={asking.onSubmit} className="grid gap-4">
        <EmailField label="New email" />
        <PasswordField label="Your password" />
        <FormMessage error={asking.error} />
        <Buttons busy={asking.busy} action="Send code" onClose={onClose} />
      </form>
    </AccountDialog>
  );
}

/** Where the account is signed in, with a way to sign out a lost phone. */
export function DevicesDialog({ onClose }: DialogProps) {
  const { devices, signOutDevice } = useVaultActions();
  const { today } = useClock();
  const [list, setList] = useState<Device[] | null>(null);
  /** The device being signed out, or "all" */
  const [leaving, setLeaving] = useState<string | null>(null);
  const { busy, error, run } = useWork();

  const load = async () => setList(await devices());
  useEffect(() => {
    void run(load);
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const others = list?.filter((device) => !device.current) ?? [];
  const signOut = (id?: string) => {
    setLeaving(id ?? "all");
    void run(async () => {
      await signOutDevice(id);
      setList((now) => now?.filter((device) => device.current || (id !== undefined && device.id !== id)) ?? null);
      toast.success(id ? "Device signed out" : "Other devices signed out");
    });
  };
  const usedOn = (device: Device) => {
    const day = dayLabel(dayOf(new Date(device.usedAt)), today);
    return `Last used ${day === "Today" || day === "Yesterday" ? day.toLowerCase() : `on ${day}`}`;
  };

  return (
    <AccountDialog
      title="Your devices"
      text="A device you sign out locks its notes and asks for your password. A lost phone does that as soon as it has internet."
      onClose={onClose}
    >
      {list && (
        <ul className={cn("-mx-4 max-h-[50dvh] divide-y overflow-y-auto border-t", others.length > 1 || error ? "border-b" : "-mb-4")}>
          {list.map((device) => {
            const { name, kind } = describeDevice(device.browser);
            const Icon = kind === "phone" ? Smartphone : Monitor;
            return (
              <li key={device.id} className="flex min-h-15 items-center gap-3 px-4 py-2">
                <Icon className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{name}</p>
                  <p className="truncate text-muted-foreground">{device.current ? "This device" : usedOn(device)}</p>
                </div>
                {!device.current && (
                  <Button variant="outline" disabled={busy} onClick={() => signOut(device.id)} aria-label={`Sign out ${name}`}>
                    {busy && leaving === device.id && <LoaderCircle className="animate-spin" />}
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!list && !error && <LoaderCircle aria-label="One moment" className="mx-auto my-5 size-5 animate-spin text-muted-foreground motion-reduce:animate-none" />}
      <FormMessage error={error} />
      {others.length > 1 && (
        <Button variant="outline" size="lg" disabled={busy} onClick={() => signOut()}>
          {busy && leaving === "all" && <LoaderCircle className="animate-spin" />}
          Sign out all other devices
        </Button>
      )}
    </AccountDialog>
  );
}

export function SignOutDialog({ onClose }: DialogProps) {
  const { signOut, unsynced } = useVaultActions();
  const [waiting, setWaiting] = useState<number | null>(null);
  const { busy, error, run } = useWork();

  useEffect(() => {
    let current = true;
    void unsynced().then((count) => current && setWaiting(count));
    return () => {
      current = false;
    };
  }, [unsynced]);

  const text = waiting
    ? `${waiting} ${waiting === 1 ? "change isn't" : "changes aren't"} online yet and will be lost. Open your notes with internet first to save them.`
    : "Your notes are removed from this device and stay in your account.";
  return (
    <AccountDialog title="Sign out?" text={waiting === null ? "Checking your notes." : text} onClose={onClose}>
      <FormMessage error={error} />
      <Buttons
        busy={busy || waiting === null}
        action={waiting ? "Sign out and lose them" : "Sign out"}
        destructive={Boolean(waiting)}
        onClose={onClose}
        onClick={() => run(signOut)}
      />
    </AccountDialog>
  );
}

export function DeleteAccountDialog({ onClose }: DialogProps) {
  const { deleteAccount } = useVaultActions();
  const { busy, error, onSubmit } = useForm((form) => deleteAccount(readText(form, "password")));
  return (
    <AccountDialog
      title="Delete your account?"
      text="Every note, task, folder and category is deleted on all your devices, right away. This can't be undone."
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="grid gap-4">
        <PasswordField label="Your password" autoFocus />
        <FormMessage error={error} />
        <Buttons busy={busy} action="Delete everything" destructive onClose={onClose} />
      </form>
    </AccountDialog>
  );
}
