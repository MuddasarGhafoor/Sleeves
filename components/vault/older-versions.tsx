"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy, History, LoaderCircle, Square, SquareCheck, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FormMessage, useWork } from "@/components/vault/form";
import { useVaultActions } from "@/components/vault/vault-provider";
import { dayLabel, timeLabel, useClock } from "@/components/vault/when";
import { cn } from "@/lib/utils";
import { noteText, type Note } from "@/lib/vault/model";
import { dayOf, timeOf } from "@/lib/vault/tasks";
import {
  compareText,
  contentOf,
  describeChanges,
  differentVersions,
  DONE_BOX,
  OPEN_BOX,
  VERSION_DAYS,
  VERSIONS_PER_NOTE,
  withTextOf,
  type NoteVersion,
  type Part,
} from "@/lib/vault/versions";

type Props = { note: Note; onRestore: (note: Note) => void; onClose: () => void };

/**
 * What a note said before. Laptop: the list beside the text. Phone: the list, and then the version
 * that was picked. The marks compare it with the note now.
 */
export function OlderVersions({ note, onRestore, onClose }: Props) {
  const { olderVersions } = useVaultActions();
  const { today } = useClock();
  const [all, setAll] = useState<NoteVersion[] | null>(null);
  /** null = nothing picked yet: the newest one on a laptop, the list on a phone */
  const [picked, setPicked] = useState<number | "now" | null>(null);
  const { error, run } = useWork();

  useEffect(() => {
    void run(async () => setAll(await olderVersions(note.id)));
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const versions = useMemo(
    () => differentVersions(note, all ?? []).map((version) => ({ ...version, changes: describeChanges(version.note, note) })),
    [all, note],
  );
  const shown = picked === "now" ? null : (versions.find((version) => version.revision === picked) ?? versions[0] ?? null);
  const when = ({ updatedAt }: Note) => {
    const date = new Date(updatedAt);
    return `${dayLabel(dayOf(date), today)}, ${timeLabel(timeOf(date))}`;
  };

  const copy = () => {
    const from = shown?.note ?? note;
    return navigator.clipboard.writeText(noteText(from).trim() || from.title).then(
      () => toast.success("Copied"),
      () => toast.error("Couldn't copy. Select the text and copy it yourself."),
    );
  };
  const restore = () => {
    if (!shown) return;
    onRestore(withTextOf(note, shown.note));
    toast.success("Restored. The text from before is now an older version.");
    onClose();
  };

  const row = (id: number | "now", title: string, text: string, isShown: boolean) => (
    <li key={id}>
      <button
        type="button"
        aria-current={isShown || undefined}
        onClick={() => setPicked(id)}
        className={cn(
          "flex min-h-15 w-full flex-col justify-center px-4 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
          isShown && "sm:bg-brand/15 sm:hover:bg-brand/15",
        )}
      >
        <span className="font-medium">{title}</span>
        <span className="text-[13px] text-muted-foreground">{text}</span>
      </button>
    </li>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="flex flex-col gap-0 overflow-hidden p-0 max-sm:inset-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none sm:h-[min(85dvh,36rem)] sm:max-w-4xl"
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-2 sm:px-4">
          <Button variant="ghost" size="icon-lg" onClick={() => (picked === null ? onClose() : setPicked(null))} aria-label="Back" className="sm:hidden">
            <ArrowLeft />
          </Button>
          <History className="size-4.5 text-muted-foreground max-sm:hidden" />
          <DialogTitle className="truncate">Older versions</DialogTitle>
          <div className="ml-auto flex items-center gap-2 max-sm:hidden">
            {versions.length > 0 && (
              <>
                <Button variant="outline" onClick={copy}>
                  <Copy /> Copy
                </Button>
                <Button className={BRAND} onClick={restore} disabled={!shown}>
                  <Undo2 /> Restore this one
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon-lg" onClick={onClose} aria-label="Close">
              <X />
            </Button>
          </div>
        </div>

        {versions.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-8 text-center">
            {error ? (
              <FormMessage error={error} />
            ) : all ? (
              <p className="max-w-sm text-pretty text-muted-foreground">
                No older versions yet. When you change this note, what it said before is kept here: the last {VERSIONS_PER_NOTE} versions, for {VERSION_DAYS} days.
              </p>
            ) : (
              <LoaderCircle aria-label="One moment" className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" />
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className={cn("min-w-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5", picked === null && "max-sm:hidden")}>
              <p className="mb-3 text-[13px] text-muted-foreground sm:hidden">{shown ? when(shown.note) : "Now"}</p>
              <Compared key={shown?.revision ?? "now"} older={shown?.note ?? note} now={note} />
              {shown && (
                <p className="mt-6 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-[13px] text-muted-foreground">
                  <span>
                    <del className={MARKS.old}>Red</del> was only in this version
                  </span>
                  <span>
                    <ins className={MARKS.new}>Green</ins> came later
                  </span>
                </p>
              )}
            </div>
            <ul className={cn("w-full shrink-0 divide-y overflow-y-auto *:last:border-b sm:w-72 sm:border-l", picked !== null && "max-sm:hidden")}>
              {row("now", "Now", "The note as it is", picked === "now")}
              {versions.map((version) => row(version.revision, when(version.note), version.changes, version === shown))}
            </ul>
          </div>
        )}

        {versions.length > 0 && picked !== null && (
          <div className="grid grid-cols-2 gap-2 border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:hidden">
            <Button variant="outline" size="lg" onClick={copy}>
              <Copy /> Copy
            </Button>
            <Button size="lg" className={BRAND} onClick={restore} disabled={!shown}>
              <Undo2 /> Restore
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const BRAND = "bg-brand text-white hover:bg-brand hover:brightness-110";
const MARKS = {
  same: "",
  old: "rounded-sm bg-red-500/20 box-decoration-clone px-0.5 decoration-foreground/50",
  new: "rounded-sm bg-green-500/20 box-decoration-clone px-0.5 no-underline",
};

function Compared({ older, now }: { older: Note; now: Note }) {
  const title = useMemo(() => compareText(older.title, now.title), [older, now]);
  const content = useMemo(() => compareText(contentOf(older), contentOf(now)), [older, now]);
  return (
    <div className="text-base leading-relaxed whitespace-pre-wrap wrap-anywhere">
      {title.length > 0 && (
        <h3 className="mb-3 text-xl font-medium">
          <Marked parts={title} />
        </h3>
      )}
      <Marked parts={content} />
    </div>
  );
}

const Marked = ({ parts }: { parts: Part[] }) =>
  parts.map(({ text, is }, index) => {
    const Tag = is === "old" ? "del" : is === "new" ? "ins" : Fragment;
    return is === "same" ? (
      <Fragment key={index}>{withBoxes(text)}</Fragment>
    ) : (
      <Tag key={index} className={MARKS[is]}>
        {withBoxes(text)}
      </Tag>
    );
  });

/** The boxes of a checklist as icons */
const withBoxes = (text: string) =>
  text.split(BOXES).map((piece, index) => {
    if (piece !== OPEN_BOX && piece !== DONE_BOX) return piece;
    const Icon = piece === DONE_BOX ? SquareCheck : Square;
    return <Icon key={index} role="img" aria-label={piece === DONE_BOX ? "Checked" : "Not checked"} className="mr-1 inline size-4 align-[-0.15em]" />;
  });
const BOXES = new RegExp(`(${OPEN_BOX}|${DONE_BOX})`);
