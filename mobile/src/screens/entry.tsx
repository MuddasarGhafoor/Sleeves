import { useState } from "react";
import { ScrollView, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { appName } from "@/lib/site";
import { MIN_PASSWORD_LENGTH } from "@/lib/vault/crypto";
import { shareText } from "~/device/files";
import { Button, IconButton, Line } from "~/ui/button";
import { Checkbox, checkNewPassword, cleanEmail, DigitsInput, EMAIL, Field, FormMessage, useWork } from "~/ui/form";
import { ArrowLeft, Copy, Share2 } from "~/ui/icons";
import { LogoMark } from "~/ui/logo";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { toast } from "~/ui/toast";
import { useBack } from "~/vault/back";
import { useVaultActions } from "~/vault/vault-provider";

/** The screens before the notes: sign in, sign up, PIN and so on. Logo on top, everything in the middle. */
export function Entry({ onBack, children }: { onBack?: () => void; children: React.ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  useBack(onBack !== undefined, () => onBack?.());
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingTop: insets.top + 60, paddingBottom: insets.bottom + 32 }}
        >
          <View style={{ width: "100%", maxWidth: 400, alignSelf: "center" }}>
            <View style={{ alignItems: "center", marginBottom: 20 }}>
              <LogoMark size={56} />
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {onBack && <IconButton icon={ArrowLeft} label="Back" onPress={onBack} iconSize={22} style={{ position: "absolute", left: 10, top: insets.top + 8 }} />}
    </View>
  );
}

/** `error` takes the place of the text, so nothing on the screen moves. */
export function Intro({ title, error, children }: { title: string; error?: string | null; children?: string }) {
  return (
    <View style={{ gap: 8, marginBottom: 24 }}>
      <Text size="title" weight="semibold" center accessibilityRole="header">
        {title}
      </Text>
      {(error || children) && (
        <Text color={error ? "destructive" : "mutedText"} center accessibilityLiveRegion={error ? "polite" : "none"}>
          {error || children}
        </Text>
      )}
    </View>
  );
}

const Form = ({ children }: { children: React.ReactNode }) => <View style={{ gap: 16 }}>{children}</View>;
const Main = (props: React.ComponentProps<typeof Button>) => <Button look="brand" height="large" {...props} />;
/** A quiet second choice below the main button */
export const TextButton = (props: React.ComponentProps<typeof Button>) => <Button look="quiet" {...props} />;

/** The last line, below a rule: a few words and one thing to do */
export function Footer({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  return (
    <View style={{ marginTop: 16 }}>
      <Line />
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", paddingTop: 12 }}>
        <Text color="mutedText" numberOfLines={1} style={{ flexShrink: 1 }}>
          {text}
        </Text>
        <Button look="ghost" onPress={onPress} style={{ paddingHorizontal: 8 }}>
          {action}
        </Button>
      </View>
    </View>
  );
}

export function StartScreen({ onNew, onSignIn }: { onNew: () => void; onSignIn: () => void }) {
  return (
    <Entry>
      <Text weight="medium" color="mutedText" center style={{ marginBottom: 10 }}>
        {appName}
      </Text>
      <Text size="title" weight="semibold" center style={{ fontSize: 32, lineHeight: 39 }}>
        Notes that stay where you put them.
      </Text>
      <Text size="base" color="mutedText" center style={{ marginTop: 14 }}>
        Folders, categories and notes that only you can read.
      </Text>
      <View style={{ gap: 12, marginTop: 32 }}>
        <Main onPress={onNew}>Get started</Main>
        <Button look="outline" height="large" onPress={onSignIn}>
          Sign in
        </Button>
      </View>
    </Entry>
  );
}

export function SignInScreen({ onNew, onForgot, onBack }: { onNew: () => void; onForgot: () => void; onBack: () => void }) {
  const { signIn } = useVaultActions();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useWork();
  const submit = () =>
    run(async () => {
      await signIn(cleanEmail(email), password);
    });
  return (
    <Entry onBack={onBack}>
      <Intro title={`Sign in to ${appName}`} />
      <Form>
        <Field label="Email" value={email} onChangeText={setEmail} returnKeyType="next" {...EMAIL} />
        <Field label="Password" secret autoComplete="current-password" value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={submit} />
        <FormMessage error={error} center />
        <Main busy={busy} disabled={!email || !password} onPress={submit}>
          Sign in
        </Main>
        <TextButton onPress={onForgot}>Forgot your password?</TextButton>
      </Form>
      <Footer text="New here?" action="Create an account" onPress={onNew} />
    </Entry>
  );
}

function NewPasswordFields({ label, password, repeat, onPassword, onRepeat, onDone }: { label: string; password: string; repeat: string; onPassword: (text: string) => void; onRepeat: (text: string) => void; onDone: () => void }) {
  return (
    <>
      <Field
        label={label}
        secret
        autoComplete="new-password"
        value={password}
        onChangeText={onPassword}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. A few random words work well.`}
      />
      <Field label="Repeat the password" secret autoComplete="new-password" value={repeat} onChangeText={onRepeat} returnKeyType="go" onSubmitEditing={onDone} />
    </>
  );
}

export function SignUpScreen({ onSignIn, onBack }: { onSignIn: () => void; onBack: () => void }) {
  const { sendCode } = useVaultActions();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { busy, error, run } = useWork();
  const submit = () =>
    run(async () => {
      const address = cleanEmail(email);
      checkNewPassword(password, repeat);
      await sendCode(address);
      setSentTo(address);
    });

  if (sentTo) return <EmailCodeScreen email={sentTo} password={password} onBack={() => setSentTo(null)} />;
  return (
    <Entry onBack={onBack}>
      <Intro title="Create an account">{`Your password locks your notes before they leave this phone, so not even ${appName} can read them.`}</Intro>
      <Form>
        <Field label="Email" value={email} onChangeText={setEmail} {...EMAIL} />
        <NewPasswordFields label="Password" password={password} repeat={repeat} onPassword={setPassword} onRepeat={setRepeat} onDone={submit} />
        <FormMessage error={error} center />
        <Main busy={busy} onPress={submit}>
          Continue
        </Main>
      </Form>
      <Footer text="Have an account?" action="Sign in" onPress={onSignIn} />
    </Entry>
  );
}

function EmailCodeScreen({ email, password, onBack }: { email: string; password: string; onBack: () => void }) {
  const { sendCode, signUp } = useVaultActions();
  const [code, setCode] = useState("");
  const { busy, error, run } = useWork();
  const finish = (value: string) =>
    run(async () => {
      try {
        await signUp(email, value, password);
      } catch (reason) {
        setCode("");
        throw reason;
      }
    });
  const again = () =>
    run(async () => {
      await sendCode(email);
      toast.success("New code sent");
    });
  return (
    <Entry onBack={onBack}>
      <Intro title="Check your email">{`We sent a code with 6 digits to ${email}. It works for 15 minutes.`}</Intro>
      <Form>
        <DigitsInput length={6} label="Code from the email" value={code} onChange={setCode} onDone={finish} disabled={busy} />
        <FormMessage error={error} center />
        <Main busy={busy} disabled={code.length < 6} onPress={() => finish(code)}>
          Create account
        </Main>
        <TextButton onPress={again} disabled={busy}>
          Send a new code
        </TextButton>
      </Form>
    </Entry>
  );
}

/** Forgot the password: the recovery key sets a new one. */
export function RecoverScreen({ email: known, onBack, onDone }: { email?: string; onBack: () => void; onDone?: () => void }) {
  const { recover } = useVaultActions();
  const [email, setEmail] = useState(known ?? "");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const { busy, error, run } = useWork("That recovery key isn't right. Check it and try again.");
  const submit = () =>
    run(async () => {
      await recover(cleanEmail(email), recoveryKey, checkNewPassword(password, repeat));
      toast.success("New password saved");
      onDone?.();
    });
  return (
    <Entry onBack={onBack}>
      <Intro title="Use your recovery key">Enter the key you saved when you made your account, then choose a new password. Your other devices are signed out.</Intro>
      <Form>
        <Field label="Email" value={email} onChangeText={setEmail} editable={known === undefined} {...EMAIL} />
        <Field label="Recovery key" value={recoveryKey} onChangeText={setRecoveryKey} autoCapitalize="characters" autoCorrect={false} autoComplete="off" />
        <NewPasswordFields label="New password" password={password} repeat={repeat} onPassword={setPassword} onRepeat={setRepeat} onDone={submit} />
        <FormMessage error={error} center />
        <Main busy={busy} onPress={submit}>
          Save password and sign in
        </Main>
      </Form>
    </Entry>
  );
}

/** Asks for the password of the account on this phone. */
export function UnlockForm({
  title,
  text,
  action = "Unlock",
  noAutofill,
  onPassword,
  children,
}: {
  title: string;
  text: string;
  action?: string;
  /** For the private notes: a saved password would let anyone with this phone in. */
  noAutofill?: boolean;
  onPassword: (password: string) => Promise<void>;
  /** Other choices, below the button */
  children?: React.ReactNode;
}) {
  const [password, setPassword] = useState("");
  const { busy, error, run } = useWork();
  const submit = () => run(() => onPassword(password));
  return (
    <>
      <Intro title={title}>{text}</Intro>
      <Form>
        <Field
          label="Password"
          secret
          focus
          value={password}
          onChangeText={setPassword}
          autoComplete={noAutofill ? "off" : "current-password"}
          importantForAutofill={noAutofill ? "no" : "auto"}
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <FormMessage error={error} center />
        <Main busy={busy} disabled={!password} onPress={submit}>
          {action}
        </Main>
        {children}
      </Form>
    </>
  );
}

const MONO = { fontFamily: "monospace" };

/** The key itself with ways to keep it, and a box to tick. Also used in a window, without the title. */
export function SaveRecoveryKey({
  recoveryKey,
  title = "Save your recovery key",
  text = "This is the only way back in if you forget your password. Without both, your notes are gone for good.",
  onSaved,
}: {
  recoveryKey: string;
  title?: string | null;
  text?: string;
  onSaved: () => void | Promise<void>;
}) {
  const colors = useColors();
  const [saved, setSaved] = useState(false);
  const { busy, error, run, setError } = useWork();
  const copy = () =>
    Clipboard.setStringAsync(recoveryKey).then(
      () => toast.success("Recovery key copied"),
      () => toast.error("Couldn't copy. Write the key down instead."),
    );
  const share = () =>
    shareText(`${appName.toLowerCase()}-recovery-key.txt`, `${appName} recovery key\n\n${recoveryKey}\n`, "text/plain").catch(() => toast.error("Couldn't save. Copy the key instead."));
  return (
    <>
      {title && <Intro title={title}>{text}</Intro>}
      <Form>
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 10, paddingVertical: 18, paddingHorizontal: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
          {recoveryKey.split("-").map((group, index) => (
            <Text key={index} size="large" center style={[MONO, { width: "25%" }]}>
              {group}
            </Text>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button look="outline" icon={Copy} onPress={copy} style={{ flex: 1 }}>
            Copy
          </Button>
          <Button look="outline" icon={Share2} onPress={share} style={{ flex: 1 }}>
            Save as file
          </Button>
        </View>
        <Checkbox
          checked={saved}
          onChange={(checked) => {
            setSaved(checked);
            setError(null);
          }}
        >
          I saved it somewhere safe, such as a password manager or on paper.
        </Checkbox>
        <FormMessage error={error} center />
        <Main busy={busy} onPress={() => (saved ? run(async () => onSaved()) : setError("Save the key first, then tick the box."))}>
          Continue
        </Main>
      </Form>
    </>
  );
}
