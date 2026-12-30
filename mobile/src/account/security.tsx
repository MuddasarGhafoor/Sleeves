import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { VaultKey } from "@/lib/vault/crypto";
import { describeDevice } from "@/lib/vault/devices";
import type { Replies } from "@/lib/vault/protocol";
import { dayOf } from "@/lib/vault/tasks";
import { canUseFinger, fingerState, saveFinger } from "~/device/storage";
import { SaveRecoveryKey } from "~/screens/entry";
import { Button, Line } from "~/ui/button";
import { checkNewPassword, cleanEmail, DigitsInput, EMAIL, Field, FormError, FormMessage, Switch, useWork } from "~/ui/form";
import { Icon, Spinner } from "~/ui/icon";
import { AtSign, Fingerprint, KeyRound, LifeBuoy, Lock, Monitor, MonitorSmartphone, Smartphone, Trash2 } from "~/ui/icons";
import { Dialog, MenuItem, MenuLine, present, Sheet, useLayer } from "~/ui/layers";
import { Text } from "~/ui/text";
import { toast } from "~/ui/toast";
import { useAutoLock } from "~/vault/auto-lock";
import { NewPin } from "~/vault/door";
import { Buttons } from "~/vault/dialogs";
import { useVaultActions, useVaultState, type NewRecovery } from "~/vault/vault-provider";
import { dayLabel, useClock } from "~/vault/when";

/** Everything about the account itself. */
export function SecuritySheet() {
  const state = useVaultState();
  const hasPin = "account" in state && state.account.pin !== null;
  const hasPrivate = "account" in state && Boolean(state.account.lock.private);
  const [finger, setFinger] = useState<boolean | null>(null);
  useEffect(() => {
    if (canUseFinger()) fingerState().then((saved) => setFinger(saved === "yes"), () => {});
  }, []);
  return (
    <Sheet title="Account and security">
      <MenuItem icon={AtSign} label="Change email" onPress={() => present(<EmailDialog />)} />
      <MenuItem icon={KeyRound} label="Change password" onPress={() => present(<PasswordDialog />)} />
      {/* The first PIN is chosen when the private notes are opened. */}
      {hasPin && <MenuItem icon={Lock} label="Change PIN" onPress={() => present(<PinDialog />)} />}
      {hasPrivate && finger !== null && (
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 52, gap: 14, paddingHorizontal: 20 }}>
          <Icon icon={Fingerprint} size={19} color="mutedText" />
          <Text size="base" style={{ flex: 1 }}>
            Fingerprint for private notes
          </Text>
          <Switch
            on={finger}
            label="Fingerprint for private notes"
            onChange={(on) => {
              // Turning it on needs the key, so the password.
              if (on) return void present(<FingerDialog onDone={() => setFinger(true)} />);
              setFinger(false);
              void saveFinger(null).then(() => toast("Fingerprint turned off"));
            }}
          />
        </View>
      )}
      <MenuItem icon={LifeBuoy} label="New recovery key" onPress={() => present(<RecoveryKeyDialog />)} />
      <MenuItem icon={MonitorSmartphone} label="Your devices" onPress={() => present(<DevicesDialog />)} />
      <MenuLine />
      <MenuItem icon={Trash2} label="Delete account" destructive onPress={() => present(<DeleteAccountDialog />)} />
    </Sheet>
  );
}

function Actions({ busy, action, destructive, disabled, onPress }: { busy: boolean; action: string; destructive?: boolean; disabled?: boolean; onPress: () => void }) {
  const { close } = useLayer();
  return (
    <Buttons>
      <Button look="outline" onPress={close}>
        Cancel
      </Button>
      <Button look={destructive ? "destructive" : "primary"} busy={busy} disabled={disabled} onPress={onPress}>
        {action}
      </Button>
    </Buttons>
  );
}

/** One password and a button: many windows start with this. */
function PasswordStep({ label = "Your password", action, destructive, noAutofill, onPassword }: { label?: string; action: string; destructive?: boolean; noAutofill?: boolean; onPassword: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState("");
  const { busy, error, run } = useWork();
  const submit = () => run(() => onPassword(password));
  return (
    <>
      <Field
        label={label}
        secret
        focus
        value={password}
        onChangeText={setPassword}
        autoComplete={noAutofill ? "off" : "current-password"}
        importantForAutofill={noAutofill ? "no" : "auto"}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <FormMessage error={error} />
      <Actions busy={busy} action={action} destructive={destructive} disabled={!password} onPress={submit} />
    </>
  );
}

function FingerDialog({ onDone }: { onDone: () => void }) {
  const { close } = useLayer();
  const { privateByPassword } = useVaultActions();
  useAutoLock(true, close);
  return (
    <Dialog title="Use your fingerprint" text="Enter your password once. After that, your fingerprint or face opens your private notes on this phone.">
      <PasswordStep
        action="Turn on"
        noAutofill
        onPassword={async (password) => {
          const { key } = await privateByPassword(password);
          try {
            await saveFinger(key.raw);
          } catch {
            throw new FormError("Your fingerprint wasn't read. Try again.");
          }
          toast.success("Fingerprint turned on");
          onDone();
          close();
        }}
      />
    </Dialog>
  );
}

/** The password first (it's needed to lock the private notes with the new PIN), then the PIN. */
function PinDialog() {
  const { close } = useLayer();
  const { privateByPassword, setPin } = useVaultActions();
  const [key, setKey] = useState<VaultKey | null>(null);
  // With the password typed, nobody else may choose the PIN.
  useAutoLock(true, close);
  return (
    <Dialog fixed={key !== null} title="Change PIN" text="It opens your private notes on all your devices. After five wrong tries, your password is needed.">
      {key ? (
        <NewPin
          onSave={async (pin) => {
            await setPin(key, pin);
            toast.success("PIN saved");
            close();
          }}
        />
      ) : (
        <PasswordStep action="Next" noAutofill onPassword={async (password) => setKey((await privateByPassword(password)).key)} />
      )}
    </Dialog>
  );
}

function PasswordDialog() {
  const { close } = useLayer();
  const { changePassword } = useVaultActions();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const { busy, error, run } = useWork("Your current password isn't right.");
  const submit = () =>
    run(async () => {
      await changePassword(current, checkNewPassword(password, repeat));
      toast.success("Password changed");
      close();
    });
  return (
    <Dialog fixed title="Change password" text="Your other devices are signed out. Your PIN and recovery key stay the same.">
      <Field label="Current password" secret focus autoComplete="current-password" value={current} onChangeText={setCurrent} />
      <Field label="New password" secret autoComplete="new-password" value={password} onChangeText={setPassword} hint="A few random words work well." />
      <Field label="Repeat the password" secret autoComplete="new-password" value={repeat} onChangeText={setRepeat} returnKeyType="go" onSubmitEditing={submit} />
      <FormMessage error={error} />
      <Actions busy={busy} action="Change password" disabled={!current || !password} onPress={submit} />
    </Dialog>
  );
}

/** For someone who lost the old one but is still signed in. The old one works until the new one was saved. */
function RecoveryKeyDialog() {
  const { close } = useLayer();
  const { newRecovery } = useVaultActions();
  const [made, setMade] = useState<NewRecovery | null>(null);
  // The key opens everything, so it doesn't stay on the screen.
  useAutoLock(true, close);
  return (
    <Dialog
      fixed={made !== null}
      title="New recovery key"
      text={
        made
          ? "Save it now, it's shown only once. When you continue, the old key stops working."
          : "Lost the old one? Make a new one here. It opens all your notes if you forget your password."
      }
    >
      {made ? (
        <SaveRecoveryKey
          recoveryKey={made.key}
          title={null}
          onSaved={async () => {
            await made.finish();
            toast.success("New recovery key saved");
            close();
          }}
        />
      ) : (
        <PasswordStep action="Next" onPassword={async (password) => setMade(await newRecovery(password))} />
      )}
    </Dialog>
  );
}

/** The new address first has to receive a code. */
function EmailDialog() {
  const { close } = useLayer();
  const state = useVaultState();
  const { sendEmailCode, changeEmail } = useVaultActions();
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [current] = useState("account" in state ? state.account.email : "");
  const asking = useWork();
  const checking = useWork();

  const ask = () =>
    asking.run(async () => {
      const next = cleanEmail(typed);
      if (next === current) throw new FormError("That's the email you have now.");
      await sendEmailCode(next, password);
      setEmail(next);
    });
  const finish = (value: string) =>
    checking.run(async () => {
      try {
        await changeEmail(email!, value);
      } catch (reason) {
        setCode("");
        throw reason;
      }
      toast.success("Email changed");
      close();
    });

  if (email) {
    return (
      <Dialog fixed title="Check your email" text={`We sent a code with 6 digits to ${email}. It works for 15 minutes.`}>
        <DigitsInput length={6} label="Code from the email" value={code} onChange={setCode} onDone={finish} disabled={checking.busy} />
        <FormMessage error={checking.error} />
        <Actions busy={checking.busy} action="Change email" disabled={code.length < 6} onPress={() => finish(code)} />
      </Dialog>
    );
  }
  return (
    <Dialog title="Change email" text={`You sign in with ${current} now. We'll send a code to the new address first.`}>
      <Field label="New email" focus value={typed} onChangeText={setTyped} {...EMAIL} />
      <Field label="Your password" secret autoComplete="current-password" value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={ask} />
      <FormMessage error={asking.error} />
      <Actions busy={asking.busy} action="Send code" disabled={!typed || !password} onPress={ask} />
    </Dialog>
  );
}

type Device = Replies["devices"][number];

/** Where the account is signed in, with a way to sign out a lost phone. */
function DevicesDialog() {
  const { devices, signOutDevice } = useVaultActions();
  const { today } = useClock();
  const [list, setList] = useState<Device[] | null>(null);
  /** The device being signed out, or "all" */
  const [leaving, setLeaving] = useState<string | null>(null);
  const { busy, error, run } = useWork();
  const load = useRef(() => run(async () => setList(await devices())));
  useEffect(() => void load.current(), []);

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
    <Dialog title="Your devices" text="A device you sign out locks its notes and asks for your password. A lost phone does that as soon as it has internet.">
      {list && (
        <View>
          {list.map((device) => {
            const { name, kind } = describeDevice(device.browser);
            return (
              <View key={device.id}>
                <Line />
                <View style={{ minHeight: 62, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
                  <Icon icon={kind === "phone" ? Smartphone : Monitor} size={20} color="mutedText" />
                  <View style={{ flex: 1 }}>
                    <Text weight="medium" numberOfLines={1}>
                      {name}
                    </Text>
                    <Text size="small" color="mutedText" numberOfLines={1}>
                      {device.current ? "This phone" : usedOn(device)}
                    </Text>
                  </View>
                  {!device.current && (
                    <Button look="outline" height="small" disabled={busy} busy={busy && leaving === device.id} accessibilityLabel={`Sign out ${name}`} onPress={() => signOut(device.id)}>
                      Sign out
                    </Button>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}
      {!list && !error && (
        <View style={{ alignItems: "center", paddingVertical: 16 }}>
          <Spinner size={22} color="mutedText" />
        </View>
      )}
      <FormMessage error={error} />
      {others.length > 1 && (
        <Button look="outline" disabled={busy} busy={busy && leaving === "all"} onPress={() => signOut()}>
          Sign out all other devices
        </Button>
      )}
    </Dialog>
  );
}

export function SignOutDialog() {
  const { signOut, unsynced } = useVaultActions();
  const [waiting, setWaiting] = useState<number | null>(null);
  const { busy, error, run } = useWork();
  const check = useRef(unsynced);
  useEffect(() => {
    let current = true;
    void check.current().then((count) => current && setWaiting(count));
    return () => {
      current = false;
    };
  }, []);
  const text = waiting
    ? `${waiting} ${waiting === 1 ? "change isn't" : "changes aren't"} online yet and will be lost. Open your notes with internet first to save them.`
    : "Your notes are removed from this phone and stay in your account.";
  const { close } = useLayer();
  return (
    <Dialog title="Sign out?" text={waiting === null ? "Checking your notes." : text}>
      <FormMessage error={error} />
      <Actions
        busy={busy || waiting === null}
        action={waiting ? "Sign out and lose them" : "Sign out"}
        destructive={Boolean(waiting)}
        onPress={() =>
          run(async () => {
            await signOut();
            close();
          })
        }
      />
    </Dialog>
  );
}

function DeleteAccountDialog() {
  const { close } = useLayer();
  const { deleteAccount } = useVaultActions();
  return (
    <Dialog title="Delete your account?" text="Every note, task, folder and category is deleted on all your devices, right away. This can't be undone.">
      <PasswordStep
        action="Delete everything"
        destructive
        onPassword={async (password) => {
          await deleteAccount(password);
          close();
        }}
      />
    </Dialog>
  );
}
