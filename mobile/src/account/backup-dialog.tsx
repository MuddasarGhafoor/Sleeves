import { useState } from "react";
import { View } from "react-native";
import { NotABackupError, readBackup, type Backup } from "@/lib/vault/backup";
import { dayOf } from "@/lib/vault/tasks";
import { useBackups } from "~/account/backups";
import { pickText } from "~/device/files";
import { Button, Line } from "~/ui/button";
import { Field, FormError, FormMessage, useWork } from "~/ui/form";
import { Dialog, useLayer } from "~/ui/layers";
import { Text } from "~/ui/text";
import { toast } from "~/ui/toast";
import { useAutoLock } from "~/vault/auto-lock";
import { useVaultActions, useVaultState } from "~/vault/vault-provider";
import { dayLabel, fullDay, useClock } from "~/vault/when";

/** Save a backup, save one every day, or bring one back. */
export function BackupDialog() {
  const [backup, setBackup] = useState<Backup | null>(null);
  return backup ? <Restore backup={backup} /> : <Start onFile={setBackup} />;
}

function Start({ onFile }: { onFile: (backup: Backup) => void }) {
  const state = useVaultState();
  const { today } = useClock();
  const { auto, chooseFolder, stopAuto, save } = useBackups();
  const { untilSynced } = useVaultActions();
  const { busy, error, run } = useWork();
  const [doing, setDoing] = useState<string | null>(null);
  const savedAt = state.status === "open" ? state.data.backup?.savedAt : null;

  const button = (label: string, work: () => Promise<void>) => (
    <Button
      look="outline"
      busy={busy && doing === label}
      disabled={busy}
      onPress={() => {
        setDoing(label);
        void run(work);
      }}
    >
      {label}
    </Button>
  );
  const choose = async () => {
    const text = await pickText();
    if (text === null) return;
    let backup: Backup;
    try {
      backup = readBackup(text);
    } catch (reason) {
      if (reason instanceof NotABackupError) throw new FormError("This isn't a backup from here. Choose a file that you saved with “Save”.");
      throw reason;
    }
    // Otherwise it isn't known yet what is missing.
    if (!(await untilSynced())) throw new FormError("Restoring needs internet. Try again when you're online.");
    onFile(backup);
  };

  return (
    <Dialog title="Backups" text={savedAt ? `Last backup: ${dayLabel(dayOf(new Date(savedAt)), today).toLowerCase()}` : "You don't have a backup yet."}>
      <View>
        <Line />
        <Row title="Save a backup" text="One locked file with everything in it, private notes too. Safe to keep in Google Drive.">
          {button("Save", save)}
        </Row>
        <Line />
        <Row
          title="Automatic backups"
          text={
            {
              off: "Saves one each day you use the app, in a folder you pick.",
              on: `One each day you use the app, in “${auto.folder}”.`,
              problem: `Can't be saved in “${auto.folder}” anymore. Was it moved or deleted?`,
            }[auto.status]
          }
        >
          {auto.status === "on" ? button("Stop", stopAuto) : button("Choose folder", chooseFolder)}
        </Row>
        <Line />
        <Row title="Restore a backup" text="Adds what's missing. What you already have stays as it is.">
          {button("Choose file", choose)}
        </Row>
        <Line />
      </View>
      <FormMessage error={error} />
      <Text size="small" color="mutedText">
        A backup opens with the password you have when you save it, or with your recovery key. Don&apos;t keep that key next to the backup.
      </Text>
    </Dialog>
  );
}

const Row = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12 }}>
    <View style={{ flex: 1, gap: 2 }}>
      <Text weight="medium">{title}</Text>
      <Text size="small" color="mutedText">
        {text}
      </Text>
    </View>
    {children}
  </View>
);

function Restore({ backup }: { backup: Backup }) {
  const { close } = useLayer();
  const { restoreBackup } = useVaultActions();
  /** What opened the file, while this account's own password is still needed */
  const [typed, setTyped] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const { busy, error, run } = useWork(typed === null ? "That doesn't open this backup. Use the password you had on that day, or your recovery key." : undefined);
  // With a password typed, nobody else may go on.
  useAutoLock(true, close);

  const submit = () =>
    run(async () => {
      const result = await (typed === null ? restoreBackup(backup, secret) : restoreBackup(backup, typed, secret));
      if (result.status === "password") {
        setTyped(secret);
        return setSecret("");
      }
      if (result.status === "full") throw new FormError("This backup needs more space than your account has left.");
      if (result.status !== "done") throw new FormError("This backup has private notes. Open “Private notes” in the account menu once, then try again.");
      const { count, unreadable, undo } = result;
      const broken = unreadable > 0 ? ` ${unreadable} couldn't be read.` : "";
      if (count === 0) throw new FormError(broken.trim() || "Everything in this backup is already here.");
      close();
      toast.success(`${count} ${count === 1 ? "item" : "items"} restored.${broken}`, { duration: 10_000, action: { label: "Undo", onClick: undo } });
    });

  return (
    <Dialog
      fixed
      title="Restore a backup"
      text={typed === null ? `Saved on ${fullDay(dayOf(new Date(backup.savedAt)))}.` : "This backup has private notes too. Enter the password of this account to lock them again."}
    >
      <Field key={String(typed === null)} focus secret label={typed === null ? "Password from that day, or recovery key" : "Your password"} value={secret} onChangeText={setSecret} returnKeyType="go" onSubmitEditing={submit} />
      <FormMessage error={error} />
      <Button busy={busy} disabled={!secret} onPress={submit}>
        Restore
      </Button>
      <Button look="quiet" onPress={close}>
        Cancel
      </Button>
    </Dialog>
  );
}
