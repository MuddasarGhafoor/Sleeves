import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import Geist400 from "@expo-google-fonts/geist/400Regular/Geist_400Regular.ttf";
import Geist500 from "@expo-google-fonts/geist/500Medium/Geist_500Medium.ttf";
import Geist600 from "@expo-google-fonts/geist/600SemiBold/Geist_600SemiBold.ttf";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BackupProvider } from "~/account/backups";
import { SignOutDialog } from "~/account/security";
import { startBackground } from "~/background";
import { hideFromScreenshots } from "~/device/screen";
import { dropReminders, prepareReminders } from "~/reminders/schedule";
import { Entry, Footer, Intro, RecoverScreen, SaveRecoveryKey, SignInScreen, SignUpScreen, StartScreen, TextButton, UnlockForm } from "~/screens/entry";
import { NotesApp } from "~/screens/notes-app";
import { BAR_HEIGHT } from "~/screens/phone-bar";
import { LayerHost, present } from "~/ui/layers";
import { LogoMark } from "~/ui/logo";
import { FONTS } from "~/ui/text";
import { ThemeProvider, useTheme } from "~/ui/theme";
import { Toasts } from "~/ui/toast";
import { markUsed, useInBackground } from "~/vault/auto-lock";
import { useBackButton } from "~/vault/back";
import { resetPlace, usePlace, whenLeavingPrivate } from "~/vault/place";
import { useVaultActions, useVaultState, VaultProvider } from "~/vault/vault-provider";

void SplashScreen.preventAutoHideAsync().catch(() => {});

export function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <VaultProvider>
            <BackupProvider>
              <Look />
            </BackupProvider>
          </VaultProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Look() {
  const state = useVaultState();
  return (
    <ThemeProvider isPrivate={state.status === "open" && state.private !== null}>
      <Root />
    </ThemeProvider>
  );
}

function Root() {
  const { colors, dark } = useTheme();
  const state = useVaultState();
  const { lockPrivate } = useVaultActions();
  const { noteId, taskId } = usePlace();
  const away = useInBackground();
  // If the letters can't be loaded, the phone's own are fine.
  const [hasFonts, problem] = useFonts({ [FONTS.regular]: Geist400, [FONTS.medium]: Geist500, [FONTS.semibold]: Geist600 });
  const isPrivate = state.status === "open" && state.private !== null;
  const isOpen = state.status === "open" && !state.recoveryKey;
  const ready = state.status !== "loading" && (hasFonts || problem !== null);

  useBackButton();
  useEffect(() => whenLeavingPrivate(lockPrivate), [lockPrivate]);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  useEffect(() => void hideFromScreenshots(isPrivate), [isPrivate]);
  useEffect(() => {
    prepareReminders()
      .then(startBackground)
      .catch((error) => console.error("[reminders]", error));
  }, []);

  // Signed out: nothing of the account stays, also not its reminders.
  const { status } = state;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (status === "open" || status === "locked") wasOpen.current = true;
    if (status !== "signed-out" || !wasOpen.current) return;
    wasOpen.current = false;
    resetPlace();
    void dropReminders().catch(() => {});
  }, [status]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  return (
    <View onTouchStart={markUsed} style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style={dark ? "light" : "dark"} />
      {/* A new app for each space, so nothing from one stays in the other: search, selection, open notes. */}
      {isOpen ? <NotesApp key={isPrivate ? "private" : "normal"} /> : <Gate />}
      <LayerHost />
      <Toasts above={isOpen ? (noteId || taskId ? 52 : BAR_HEIGHT + 28) : 0} />
      {/* Private notes are not in the picture of the app when it's put away. */}
      {isPrivate && away && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
          <LogoMark size={64} />
        </View>
      )}
    </View>
  );
}

/** What comes before the notes: sign in, the password, or the new recovery key. */
function Gate() {
  const state = useVaultState();
  const { recoveryKeySaved, unlock } = useVaultActions();
  const [recovering, setRecovering] = useState(false);

  if (state.status === "signed-out") return <SignedOut />;
  if (state.status === "open" && state.recoveryKey) {
    return (
      <Entry>
        <SaveRecoveryKey recoveryKey={state.recoveryKey} onSaved={recoveryKeySaved} />
      </Entry>
    );
  }
  if (state.status === "locked") {
    const { account, notice } = state;
    if (recovering) return <RecoverScreen email={account.email} onBack={() => setRecovering(false)} />;
    return (
      <Entry>
        <UnlockForm title="Welcome back" text={notice ?? "Enter your password once. After that, your notes open right away on this phone."} onPassword={unlock}>
          <TextButton onPress={() => setRecovering(true)}>Forgot your password?</TextButton>
        </UnlockForm>
        <Footer text={account.email} action="Sign out" onPress={() => present(<SignOutDialog />)} />
      </Entry>
    );
  }
  return (
    <Entry>
      <Intro title="Your notes can't be opened">The storage of this phone didn&apos;t answer. Close the app and open it again. Your notes are safe in your account.</Intro>
    </Entry>
  );
}

function SignedOut() {
  const [screen, setScreen] = useState<"start" | "sign-in" | "sign-up" | "recover">("start");
  const go = (next: typeof screen) => () => setScreen(next);
  if (screen === "sign-up") return <SignUpScreen onSignIn={go("sign-in")} onBack={go("start")} />;
  if (screen === "sign-in") return <SignInScreen onNew={go("sign-up")} onForgot={go("recover")} onBack={go("start")} />;
  if (screen === "recover") return <RecoverScreen onBack={go("sign-in")} />;
  return <StartScreen onNew={go("sign-up")} onSignIn={go("sign-in")} />;
}
