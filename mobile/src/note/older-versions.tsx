import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View, type TextStyle } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { noteText, type Note } from "@/lib/vault/model";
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
import { Button, IconButton, Line } from "~/ui/button";
import { FormMessage, useWork } from "~/ui/form";
import { Spinner } from "~/ui/icon";
import { ArrowLeft, Copy, Undo2 } from "~/ui/icons";
import { present, Screen, useLayer, useLayerBack } from "~/ui/layers";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { toast } from "~/ui/toast";
import { useVaultActions } from "~/vault/vault-provider";
import { momentLabel, useClock } from "~/vault/when";

/** What a note said before: the list, and then the version that was picked, compared with the note now. */
export const openVersions = (note: Note, onRestore: (note: Note) => void) =>
  present(
    <Screen>
      <OlderVersions note={note} onRestore={onRestore} />
    </Screen>,
  );

function OlderVersions({ note, onRestore }: { note: Note; onRestore: (note: Note) => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { close } = useLayer();
  const { olderVersions } = useVaultActions();
  const { today } = useClock();
  const [all, setAll] = useState<NoteVersion[] | null>(null);
  /** null = the list */
  const [picked, setPicked] = useState<number | "now" | null>(null);
  const { error, run } = useWork();
  useLayerBack(() => {
    if (picked === null) return false;
    setPicked(null);
    return true;
  });

  const load = useRef(() => run(async () => setAll(await olderVersions(note.id))));
  useEffect(() => void load.current(), []);

  const versions = useMemo(
    () => differentVersions(note, all ?? []).map((version) => ({ ...version, changes: describeChanges(version.note, note) })),
    [all, note],
  );
  const shown = versions.find((version) => version.revision === picked) ?? null;

  const copy = () => {
    const from = shown?.note ?? note;
    return Clipboard.setStringAsync(noteText(from).trim() || from.title).then(
      () => toast.success("Copied"),
      () => toast.error("Couldn't copy."),
    );
  };
  const restore = () => {
    if (!shown) return;
    close();
    onRestore(withTextOf(note, shown.note));
    toast.success("Restored. The text from before is now an older version.");
  };

  const row = (id: number | "now", title: string, text: string) => (
    <Pressable
      key={id}
      accessibilityRole="button"
      onPress={() => setPicked(id)}
      style={({ pressed }) => ({ minHeight: 64, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.accent : "transparent" })}
    >
      <Text size="base" weight="medium">
        {title}
      </Text>
      <Text color="mutedText">{text}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ height: 56, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8 }}>
        <IconButton icon={ArrowLeft} label="Back" iconSize={22} onPress={() => (picked === null ? close() : setPicked(null))} />
        <Text size="base" weight="semibold" accessibilityRole="header">
          Older versions
        </Text>
      </View>
      <Line />
      {versions.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 }}>
          {error ? (
            <FormMessage error={error} center />
          ) : all ? (
            <Text color="mutedText" center>
              {`No older versions yet. When you change this note, what it said before is kept here: the last ${VERSIONS_PER_NOTE} versions, for ${VERSION_DAYS} days.`}
            </Text>
          ) : (
            <Spinner size={22} color="mutedText" />
          )}
        </View>
      ) : picked === null ? (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
          {row("now", "Now", "The note as it is")}
          {versions.map((version) => row(version.revision, momentLabel(version.note.updatedAt, today), version.changes))}
        </ScrollView>
      ) : (
        <>
          <ScrollView key={picked} style={{ flex: 1 }} contentContainerStyle={{ padding: 20 }}>
            <Text color="mutedText" style={{ marginBottom: 12 }}>
              {shown ? momentLabel(shown.note.updatedAt, today) : "Now"}
            </Text>
            <Compared older={shown?.note ?? note} now={note} />
            {shown && (
              <View style={{ marginTop: 24, paddingTop: 12, borderTopWidth: 1, borderColor: colors.border, gap: 4 }}>
                <Text size="small" color="mutedText">
                  <Text size="small" style={MARKS.old}>
                    Red
                  </Text>{" "}
                  was only in this version
                </Text>
                <Text size="small" color="mutedText">
                  <Text size="small" style={MARKS.new}>
                    Green
                  </Text>{" "}
                  came later
                </Text>
              </View>
            )}
          </ScrollView>
          <View style={{ flexDirection: "row", gap: 8, padding: 12, paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderColor: colors.border }}>
            <Button look="outline" height="large" icon={Copy} onPress={copy} style={{ flex: 1 }}>
              Copy
            </Button>
            <Button look="brand" height="large" icon={Undo2} onPress={restore} disabled={!shown} style={{ flex: 1 }}>
              Restore
            </Button>
          </View>
        </>
      )}
    </View>
  );
}

const MARKS: Record<"old" | "new", TextStyle> = {
  old: { backgroundColor: "rgba(239,68,68,0.22)", textDecorationLine: "line-through" },
  new: { backgroundColor: "rgba(34,197,94,0.22)" },
};

function Compared({ older, now }: { older: Note; now: Note }) {
  const title = useMemo(() => compareText(older.title, now.title), [older, now]);
  const content = useMemo(() => compareText(contentOf(older), contentOf(now)), [older, now]);
  return (
    <>
      {title.length > 0 && (
        <Text size="large" weight="medium" selectable style={{ marginBottom: 12 }}>
          <Marked parts={title} />
        </Text>
      )}
      <Text size="base" selectable>
        <Marked parts={content} />
      </Text>
    </>
  );
}

const Marked = ({ parts }: { parts: Part[] }) =>
  parts.map(({ text, is }, index) => (
    <Fragment key={index}>{is === "same" ? withBoxes(text) : <Text style={[{ fontSize: undefined, lineHeight: undefined, fontFamily: undefined }, MARKS[is]]}>{withBoxes(text)}</Text>}</Fragment>
  ));

/** Icons can't stand in the middle of a text on Android, so the boxes of a checklist become signs. */
const withBoxes = (text: string) => text.replaceAll(OPEN_BOX, "[  ] ").replaceAll(DONE_BOX, "[x] ");
