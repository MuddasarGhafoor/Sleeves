import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { PIN_LENGTH, type VaultKey } from "@/lib/vault/crypto";
import type { Note } from "@/lib/vault/model";
import type { Task } from "@/lib/vault/tasks";
import { OfflineError } from "~/device/api";
import { canUseFinger, fingerState, openFinger, saveFinger } from "~/device/storage";
import { keepPrivateReminders } from "~/reminders/schedule";
import { Entry, Intro, RecoverScreen, SaveRecoveryKey, TextButton, UnlockForm } from "~/screens/entry";
import { Button } from "~/ui/button";
import { DigitsInput, FormMessage, useWork } from "~/ui/form";
import { Spinner } from "~/ui/icon";
import { Fingerprint, Lock, LockOpen } from "~/ui/icons";
import { present, Screen, useLayer, useLayerBack } from "~/ui/layers";
import { Text } from "~/ui/text";
import { toast } from "~/ui/toast";
import { useAutoLock } from "~/vault/auto-lock";
import { useVault, useVaultActions, useVaultState } from "~/vault/vault-provider";

type Movable = Note | Task;

const knock = (notes?: Movable[]) =>
  present(
    <Screen>
      <Door notes={notes} />
    </Screen>,
  );

/** The lock button: asks for the PIN and opens the private notes, or goes back to the normal ones. */
export function usePrivateLock() {
  const { isPrivate } = useVault();
  const { lockPrivate } = useVaultActions();
  return isPrivate ? { label: "Lock the private notes", icon: LockOpen, run: lockPrivate } : { label: "Private notes", icon: Lock, run: () => void knock() };
}

/** For the menus of a note: moves notes to the other space. Into the private notes, the PIN is needed. */
export function useMoveSpace() {
  const { isPrivate, moveNotes } = useVault();
  return isPrivate
    ? { label: "Move out of private", icon: LockOpen, run: (notes: Movable[]) => moveNotes(notes) }
    : { label: "Move to private", icon: Lock, run: (notes: Movable[]) => void knock(notes) };
}

type Opened = Awaited<ReturnType<ReturnType<typeof useVaultActions>["privateByPassword"]>>;

/**
 * Fingerprint or PIN -> private notes. The first time, or when the PIN is gone or there is no
 * internet: the password. With `notes`, these are moved in and the normal notes stay on the screen.
 */
function Door({ notes }: { notes?: Movable[] }) {
  const { close } = useLayer();
  const state = useVaultState();
  const { moveNotes } = useVault();
  const { refresh, privateByPassword, openPrivate, setPin } = useVaultActions();
  const [checked, setChecked] = useState(false);
  const [offline, setOffline] = useState(false);
  const [choice, setChoice] = useState<"password" | "recover" | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  /** The key, while asking about the fingerprint */
  const [asking, setAsking] = useState<VaultKey | null>(null);
  const [finger, setFinger] = useState<"loading" | "yes" | "no" | null>("loading");
  const account = state.status === "open" ? state.account : null;
  const pin = account?.pin ?? null;
  const [hadPin] = useState(pin !== null);
  const title = notes ? "Move to private" : "Private notes";

  // Someone who finds this screen half done must not be able to choose the PIN.
  useAutoLock(true, close);

  const back = () => {
    if (choice === "recover") setChoice("password");
    else if (choice && pin && !offline && !opened && !asking) setChoice(null);
    else return false;
    return true;
  };
  useLayerBack(back);
  const onBack = () => void (back() || close());

  const enter = async (key: CryptoKey) => {
    if (notes) {
      moveNotes(notes, key);
      void keepPrivateReminders(notes);
    } else {
      await openPrivate(key);
    }
    close();
  };
  const byFinger = async () => {
    try {
      const key = await openFinger();
      if (key) return await enter(key);
      setFinger(null);
      toast("The fingerprints on this phone changed. Use your PIN once more.");
    } catch {
      // Cancelled, or too many tries: the PIN is right here.
    }
  };
  /** After the PIN or password: offers the fingerprint once. */
  const enterWith = async (key: VaultKey) => {
    if (finger === null && canUseFinger()) setAsking(key);
    else await enter(key.key);
  };

  const first = useRef(byFinger);
  useEffect(() => {
    fingerState().then(
      (saved) => {
        const usable = saved === "yes" && !canUseFinger() ? "no" : saved;
        setFinger(usable);
        if (usable === "yes") void first.current();
      },
      () => setFinger("no"),
    );
  }, []);

  // The PIN can be set, changed or used up on another device.
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);
  useEffect(() => {
    let current = true;
    const check = () =>
      latest
        .current()
        .then(
          () => current && setOffline(false),
          (error) => current && setOffline(error instanceof OfflineError),
        )
        .finally(() => current && setChecked(true));
    // Tells the state right away, and then every change.
    const stop = NetInfo.addEventListener(({ isConnected }) => {
      if (isConnected !== false) return void check();
      setOffline(true);
      setChecked(true);
    });
    return () => {
      current = false;
      stop();
    };
  }, []);

  if (!account) return null;

  if (asking) {
    const answer = (yes: boolean) => async () => {
      try {
        await saveFinger(yes ? asking.raw : null);
        if (yes) toast.success("Fingerprint turned on");
      } catch {
        // Cancelled: asked again another time.
      }
      await enter(asking.key);
    };
    return (
      <Entry>
        <Intro title="Use your fingerprint?">Next time, your fingerprint or face opens your private notes on this phone, also without internet. Your PIN still works.</Intro>
        <View style={{ gap: 12 }}>
          <Button look="brand" height="large" icon={Fingerprint} onPress={answer(true)}>
            Use fingerprint
          </Button>
          <TextButton onPress={answer(false)}>Not now</TextButton>
        </View>
      </Entry>
    );
  }

  if (opened?.recovery) {
    const { finish, key } = opened.recovery;
    return (
      <Entry onBack={close}>
        <SaveRecoveryKey
          recoveryKey={key}
          title="Save your new recovery key"
          text="Private notes need a new one. It opens all your notes if you forget your password. The old recovery key stops working."
          onSaved={async () => {
            await finish();
            setOpened({ key: opened.key });
          }}
        />
      </Entry>
    );
  }

  if (opened) {
    return (
      <Entry onBack={close}>
        <Intro title="Choose a PIN">It opens your private notes on all your devices. After five wrong tries, your password is needed.</Intro>
        <View style={{ gap: 16 }}>
          <NewPin
            onSave={async (value) => {
              await setPin(opened.key, value);
              toast.success("PIN saved");
              await enterWith(opened.key);
            }}
          />
          <TextButton onPress={() => enter(opened.key.key)}>Not now</TextButton>
        </View>
      </Entry>
    );
  }

  if (choice === "recover") return <RecoverScreen email={account.email} onBack={onBack} onDone={close} />;

  if (finger === "loading" || (!pin && !checked)) {
    return (
      <Entry onBack={close}>
        <Intro title={title} />
        <View style={{ alignItems: "center" }}>
          <Spinner size={24} color="mutedText" />
        </View>
      </Entry>
    );
  }

  const usesPin = pin !== null && !offline && choice === null;
  const text = pin
    ? offline
      ? "The PIN needs internet. Without it, your password opens your private notes."
      : "Enter your password"
    : hadPin
      ? "That PIN doesn't work anymore. Enter your password, then choose a new one."
      : offline
        ? "Enter your password. You can choose a PIN once you have internet."
        : "Enter your password first, then choose a PIN. Only these two open your private notes.";

  const onPassword = async (password: string) => {
    const result = await privateByPassword(password);
    if (result.recovery || (!pin && !offline)) return setOpened(result);
    await enterWith(result.key);
  };
  const fingerButton = finger === "yes" && (
    <Button look="outline" icon={Fingerprint} onPress={byFinger}>
      Use fingerprint
    </Button>
  );

  return (
    <Entry onBack={onBack}>
      {usesPin ? (
        <PinForm title={title} onKey={enterWith}>
          {fingerButton}
          <TextButton onPress={() => setChoice("password")}>Use your password</TextButton>
        </PinForm>
      ) : (
        <UnlockForm title={title} text={text} action={pin ? "Unlock" : "Continue"} noAutofill onPassword={onPassword}>
          {fingerButton}
          <TextButton onPress={() => setChoice("recover")}>Forgot your password?</TextButton>
        </UnlockForm>
      )}
    </Entry>
  );
}

function PinForm({ title, onKey, children }: { title: string; onKey: (key: VaultKey) => Promise<void>; children: React.ReactNode }) {
  const { tryPin } = useVaultActions();
  const [pin, setPin] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const { busy, error, run, setError } = useWork();

  const check = (value: string) =>
    run(async () => {
      try {
        const result = await tryPin(value);
        if ("key" in result) await onKey(result.key);
        else setProblem(result.problem);
      } finally {
        setPin("");
      }
    });

  return (
    <>
      <Intro title={title} error={problem ?? error}>
        Enter your PIN
      </Intro>
      <View style={{ gap: 16 }}>
        <DigitsInput
          length={PIN_LENGTH}
          label="PIN"
          masked
          value={pin}
          onChange={(value) => {
            setPin(value);
            if (!value) return;
            setProblem(null);
            setError(null);
          }}
          onDone={check}
          disabled={busy}
        />
        {children}
      </View>
    </>
  );
}

/** Asks for a new PIN twice, then saves it. */
export function NewPin({ onSave }: { onSave: (pin: string) => Promise<void> }) {
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const { busy, error, run, setError } = useWork();

  const onDone = (pin: string) => {
    setValue("");
    if (first === null) return setFirst(pin);
    setFirst(null);
    if (first !== pin) return setError("The two PINs are different. Start again.");
    void run(() => onSave(pin));
  };

  return (
    <View style={{ gap: 12 }}>
      <Text weight="medium" center>
        {first === null ? `Choose ${PIN_LENGTH} digits` : "Type the same PIN again"}
      </Text>
      <DigitsInput
        length={PIN_LENGTH}
        label={first === null ? "New PIN" : "Repeat the PIN"}
        masked
        value={value}
        onChange={(next) => {
          setValue(next);
          if (next) setError(null);
        }}
        onDone={onDone}
        disabled={busy}
      />
      <FormMessage error={error} center />
    </View>
  );
}
