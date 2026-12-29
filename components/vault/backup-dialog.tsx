"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAutoLock } from "@/components/vault/auto-lock";
import { useBackups } from "@/components/vault/backup";
import { FormError, FormMessage, PasswordField, readText, SubmitButton, useForm, useWork } from "@/components/vault/form";
import { useVaultActions, useVaultState } from "@/components/vault/vault-provider";
import { dayLabel, fullDay, useClock } from "@/components/vault/when";
import { NotABackupError, readBackup, type Backup } from "@/lib/vault/backup";
import { dayOf } from "@/lib/vault/tasks";

/** Twice what an account can hold. */
const MAX_FILE = 40_000_000;

/** Save a backup, save one every day, or bring one back. */
export function BackupDialog({ onClose }: { onClose: () => void }) {
  const [backup, setBackup] = useState<Backup | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        {backup ? <Restore backup={backup} onClose={onClose} /> : <Start onFile={setBackup} />}
      </DialogContent>
    </Dialog>
  );
}

function Start({ onFile }: { onFile: (backup: Backup) => void }) {
  const state = useVaultState();
  const { today } = useClock();
  const { canBeAutomatic, auto, chooseFolder, allowFolder, stopAuto, save } = useBackups();
  const { untilSynced } = useVaultActions();
  const { busy, error, run } = useWork();
  const [doing, setDoing] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const savedAt = state.status === "open" ? state.data.backup?.savedAt : null;

  const start = (name: string, work: () => Promise<void>) => {
    setDoing(name);
    void run(work);
  };
  const button = (label: string, work: () => Promise<void>) => (
    <Button variant="outline" size="lg" disabled={busy} onClick={() => start(label, work)} className="shrink-0">
      {busy && doing === label && <LoaderCircle className="animate-spin" />}
      {label}
    </Button>
  );

  const onChoose = (file: File) =>
    start("file", async () => {
      const backup = await (file.size > MAX_FILE ? Promise.reject(new NotABackupError()) : file.text().then(readBackup)).catch((reason) => {
        if (reason instanceof NotABackupError) throw new FormError("This isn't a backup from here. Choose a file that you saved with “Save”.");
        throw reason;
      });
      // Otherwise it isn't known yet what is missing.
      if (!(await untilSynced())) throw new FormError("Restoring needs internet. Try again when you're online.");
      onFile(backup);
    });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Backups</DialogTitle>
        <DialogDescription>{savedAt ? `Last backup: ${dayLabel(dayOf(new Date(savedAt)), today).toLowerCase()}` : "You don't have a backup yet."}</DialogDescription>
      </DialogHeader>
      <div className="divide-y border-y">
        <Row title="Save a backup" text="One locked file with everything in it, private notes too. Safe to keep in Google Drive.">
          {button("Save", save)}
        </Row>
        {canBeAutomatic && (
          <Row
            title="Automatic backups"
            text={
              {
                off: "Saves one each day you use the app, in a folder you pick.",
                on: `One each day you use the app, in “${auto.folder}”.`,
                asking: `Paused: your browser needs your permission for “${auto.folder}”.`,
                problem: `Can't be saved in “${auto.folder}” anymore. Was it moved or deleted?`,
              }[auto.status]
            }
          >
            {auto.status === "on" ? button("Stop", stopAuto) : auto.status === "asking" ? button("Allow", allowFolder) : button("Choose folder", chooseFolder)}
          </Row>
        )}
        <Row title="Restore a backup" text="Adds what's missing. What you already have stays as it is.">
          <Button variant="outline" size="lg" disabled={busy} onClick={() => input.current?.click()} className="shrink-0">
            {busy && doing === "file" && <LoaderCircle className="animate-spin" />}
            Choose file
          </Button>
        </Row>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // So the same file can be chosen again.
          event.target.value = "";
          if (file) onChoose(file);
        }}
      />
      <FormMessage error={error} />
      <p className="text-xs text-pretty text-muted-foreground">
        A backup opens with the password you have when you save it, or with your recovery key. Don&apos;t keep that key next to the backup.
      </p>
    </>
  );
}

const Row = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-4 py-3">
    <div className="min-w-0 flex-1">
      <p className="font-medium">{title}</p>
      <p className="text-pretty text-muted-foreground">{text}</p>
    </div>
    {children}
  </div>
);

function Restore({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const { restoreBackup } = useVaultActions();
  /** What opened the file, while this account's own password is still needed */
  const [typed, setTyped] = useState<string | null>(null);
  const day = fullDay(dayOf(new Date(backup.savedAt)));

  const { busy, error, onSubmit } = useForm(
    async (form) => {
      const secret = readText(form, "password");
      const result = await (typed === null ? restoreBackup(backup, secret) : restoreBackup(backup, typed, secret));
      if (result.status === "password") return setTyped(secret);
      if (result.status === "full") throw new FormError("This backup needs more space than your account has left.");
      if (result.status !== "done") {
        throw new FormError("This backup has private notes. Open “Private notes” in the account menu once, then try again.");
      }
      const { count, unreadable, undo } = result;
      const broken = unreadable > 0 ? `${unreadable} couldn't be read.` : undefined;
      if (count === 0) throw new FormError(broken ?? "Everything in this backup is already here.");
      onClose();
      toast.success(`${count.toLocaleString("en")} ${count === 1 ? "item" : "items"} restored`, {
        description: broken,
        duration: 10_000,
        action: { label: "Undo", onClick: undo },
      });
    },
    typed === null ? "That doesn't open this backup. Use the password you had on that day, or your recovery key." : undefined,
  );
  // With a password typed, nobody else may go on.
  useAutoLock(true, onClose);

  return (
    <>
      <DialogHeader>
        <DialogTitle>Restore a backup</DialogTitle>
        <DialogDescription>
          {typed === null ? `Saved on ${day}.` : "This backup has private notes too. Enter the password of this account to lock them again."}
        </DialogDescription>
      </DialogHeader>
      <form key={String(typed === null)} onSubmit={onSubmit} className="grid gap-4">
        <PasswordField label={typed === null ? "Password from that day, or recovery key" : "Your password"} autoFocus />
        <FormMessage error={error} />
        <SubmitButton busy={busy}>Restore</SubmitButton>
      </form>
    </>
  );
}
