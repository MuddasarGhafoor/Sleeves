import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, PixelRatio, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { categoryOf, editNote, isEmptyNote, newId, newNote, noteLinks, setLinkTitle, switchKind, type Note } from "@/lib/vault/model";
import type { Command, FromPage, Look, Marks } from "../../editor/messages";
import { noteActions } from "~/note/actions";
import { EditorFrame, type FrameHandle } from "~/note/editor-frame";
import { LinkBox } from "~/note/link-box";
import { openVersions } from "~/note/older-versions";
import { ReminderLabel } from "~/note/reminder-label";
import { pickReminder } from "~/tasks/when-sheet";
import { Button, IconButton } from "~/ui/button";
import { Icon, PaintedIcon } from "~/ui/icon";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Baseline,
  Bell,
  Bold,
  ChevronDown,
  CircleDashed,
  Copy,
  Heading1,
  Heading2,
  History,
  Italic,
  Layers,
  List,
  ListChecks,
  ListOrdered,
  Palette,
  Pin,
  RemoveFormatting,
  Strikethrough,
  TextAlignStart,
  Trash2,
  Underline,
  Undo2,
  type LucideIcon,
} from "~/ui/icons";
import { MAX_SCALE, Text } from "~/ui/text";
import { useTheme } from "~/ui/theme";
import { toast } from "~/ui/toast";
import { markUsed } from "~/vault/auto-lock";
import { useBack } from "~/vault/back";
import { useMoveSpace } from "~/vault/door";
import { closeNote } from "~/vault/place";
import { pickPlace } from "~/vault/place-menus";
import { pickNoteColor } from "~/vault/selection";
import { useDraft } from "~/vault/use-draft";
import { useVault } from "~/vault/vault-provider";

const NOTHING = newNote(null);
/** Until the last note has slid away */
const LEAVE = 200;

/** What the page for writing has to show. Its color and category are up here. */
const wordsOf = ({ id, kind, title, body, rich = null, items }: Note) => ({ id, kind, title, body, rich, items });

/**
 * The open note. It is always there, out of sight while no note is open: starting the page for
 * writing takes a moment, and this way a note opens at once. Changes save by themselves; a note
 * left empty is removed.
 */
export function NoteEditor({ note, onDeleteForever }: { note: Note | null; onDeleteForever: (id: string) => void }) {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { data, commit } = useVault();
  const isOpen = note !== null;
  /** The last one, while it slides away */
  const [shown, setShown] = useState<Note>(NOTHING);
  if (note && note.id !== shown.id) setShown(note);
  const { draft, change, flush, forget } = useDraft(note ?? shown, isOpen);

  /** As it was when it was opened */
  const [opened, setOpened] = useState(shown);
  const [formatting, setFormatting] = useState(false);
  const [marks, setMarks] = useState<Marks | null>(null);
  if (opened.id !== shown.id) {
    setOpened(shown);
    setFormatting(false);
  }
  const [ready, setReady] = useState(0);
  const typing = useKeyboardOpen();
  const frame = useRef<FrameHandle>(null);
  /** What the page has, to notice changes that come from outside */
  const onPage = useRef("");

  /** Always the latest, also between two drawings */
  const now = useRef(draft);
  useEffect(() => {
    now.current = draft;
  }, [draft]);
  const update = (next: Note) => {
    markUsed();
    now.current = next;
    change(next);
  };
  const inTrash = draft.trashedAt !== null;

  const look = useMemo<Look>(
    () => ({
      text: colors.text,
      muted: colors.mutedText,
      brand: colors.brand,
      selected: "rgba(114,104,214,0.35)",
      // The phone's own size of letters, as far as the rest of the app goes along.
      scale: Math.min(fontScale || PixelRatio.getFontScale(), MAX_SCALE),
    }),
    [colors, fontScale],
  );
  const lookNow = useRef(look);
  useEffect(() => {
    lookNow.current = look;
    frame.current?.send({ type: "look", look });
  }, [look]);

  // Gives the page the note, and again when it was changed from outside.
  const words = JSON.stringify(wordsOf(draft));
  const id = note?.id ?? null;
  useEffect(() => {
    if (!id || ready === 0 || words === onPage.current) return;
    const isNew = !onPage.current.startsWith(`{"id":"${id}"`);
    onPage.current = words;
    const content = JSON.parse(words) as ReturnType<typeof wordsOf>;
    const isBlank = !content.title && !content.body && !content.rich && content.items.every((item) => !item.text);
    const focus = isBlank && isNew && !inTrash;
    if (focus) frame.current?.focus();
    frame.current?.send({ type: "show", note: content, editable: !inTrash, focus, look: lookNow.current });
  }, [id, ready, words, inTrash]);

  const place = useSharedValue(0);
  useEffect(() => {
    place.value = withTiming(isOpen ? 1 : 0, { duration: isOpen ? 230 : LEAVE, easing: isOpen ? Easing.out(Easing.cubic) : Easing.in(Easing.quad) });
    if (isOpen) return;
    Keyboard.dismiss();
    const timer = setTimeout(() => {
      // Nothing of a closed note stays behind.
      onPage.current = "";
      frame.current?.send({ type: "clear" });
      setShown(NOTHING);
    }, LEAVE);
    return () => clearTimeout(timer);
  }, [isOpen, place]);
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - place.value) * width }] }));

  const onMessage = useCallback(
    (message: FromPage) => {
      if (message.type === "ready") {
        onPage.current = "";
        return setReady((count) => count + 1);
      }
      if (message.type === "used") return markUsed();
      if (message.type === "marks") return setMarks(message.marks);
      if (message.type !== "change" || message.id !== now.current.id) return;
      const { title, body, rich, items } = message;
      const next = editNote(now.current, { title, body, rich, items });
      onPage.current = JSON.stringify(wordsOf(next));
      markUsed();
      now.current = next;
      change(next);
    },
    [change],
  );

  /** For actions that save the note themselves and then close it. */
  const finish = (action: () => void) => {
    forget();
    action();
    closeNote();
  };
  const close = () => {
    if (!inTrash && isEmptyNote(draft)) {
      const isSaved = data.notes.some((saved) => saved.id === draft.id);
      return finish(() => {
        commit({ remove: isSaved ? [draft.id] : [] });
        // Emptied, maybe by accident.
        if (isSaved && !isEmptyNote(opened)) toast("Empty note deleted", { action: { label: "Undo", onClick: () => commit({ save: [opened] }) } });
      });
    }
    closeNote();
  };
  useBack(isOpen, close);

  const actions = noteActions([draft], commit);
  const moveSpace = useMoveSpace();
  const links = noteLinks(draft);
  const category = categoryOf(data, draft);
  const folder = category && data.folders.find((item) => item.id === category.folderId);
  const empty = isEmptyNote(draft);
  const line = { borderTopWidth: 1, borderColor: colors.line };

  const askReminder = () => pickReminder(draft.reminder ?? null, (reminder) => update({ ...now.current, reminder }));
  const turnAround = () => {
    const next = switchKind(now.current);
    if (next.kind === "list" && next.items.length === 0) next.items = [{ id: newId(), text: "", done: false }];
    setFormatting(false);
    frame.current?.focus();
    update(editNote(now.current, next));
  };

  return (
    <Animated.View
      pointerEvents={isOpen ? "auto" : "none"}
      accessibilityElementsHidden={!isOpen}
      importantForAccessibility={isOpen ? "auto" : "no-hide-descendants"}
      style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, paddingTop: insets.top, backgroundColor: theme.note(draft.color) }, moving]}
    >
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 8 }}>
          <IconButton icon={ArrowLeft} label="Back" iconSize={22} onPress={close} />
          {inTrash ? (
            <Text color="mutedText" style={{ paddingHorizontal: 8 }}>
              In the trash
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Category: ${category?.name ?? "none"}`}
              onPress={() => pickPlace(category?.id ?? null, (next) => update({ ...now.current, categoryId: next?.id ?? null }))}
              style={({ pressed }) => ({ flexShrink: 1, height: 40, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 9, borderRadius: 10, backgroundColor: pressed ? colors.press : "transparent" })}
            >
              <PaintedIcon icon={category ? Layers : CircleDashed} color={category?.color} size={17} />
              <Text numberOfLines={1} style={{ flexShrink: 1 }}>
                {folder && <Text color="mutedText">{folder.name} / </Text>}
                {category?.name ?? "No category"}
              </Text>
              <Icon icon={ChevronDown} size={16} color="mutedText" />
            </Pressable>
          )}
          {!inTrash && (
            <View style={{ marginLeft: "auto", flexDirection: "row" }}>
              <IconButton icon={Bell} label="Reminder" fill={draft.reminder ? colors.text : undefined} onPress={askReminder} />
              <IconButton
                icon={History}
                label="Older versions"
                onPress={() => {
                  flush();
                  Keyboard.dismiss();
                  openVersions(now.current, (next) => {
                    update(next);
                    flush(true);
                  });
                }}
              />
              <IconButton
                icon={Pin}
                label={draft.pinned ? "Unpin" : "Pin"}
                fill={draft.pinned ? colors.text : undefined}
                onPress={() => update({ ...now.current, pinned: !draft.pinned, archived: false })}
              />
            </View>
          )}
        </View>

        <View style={{ flex: 1 }}>
          <EditorFrame ref={frame} onMessage={onMessage} />
        </View>

        {draft.reminder && !inTrash && !typing && (
          <Pressable accessibilityRole="button" accessibilityHint="Changes the reminder" onPress={askReminder} style={{ alignSelf: "flex-start", paddingHorizontal: 18, paddingBottom: 10 }}>
            <ReminderLabel reminder={draft.reminder} />
          </Pressable>
        )}
        {links.length > 0 && !typing && (
          // About three rows, then it scrolls: the text keeps most of the room.
          <ScrollView style={{ flexGrow: 0, maxHeight: 190, marginBottom: 10 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 18 }}>
            {links.map((link) => (
              <LinkBox key={link.url} wide link={link} onTitle={inTrash ? undefined : (title) => update(setLinkTitle(now.current, link.url, title))} />
            ))}
          </ScrollView>
        )}
        {formatting && draft.kind === "text" && !inTrash && <FormatBar marks={marks} onRun={(command) => frame.current?.send({ type: "run", command })} />}
        <View style={[line, { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 5, paddingBottom: (typing ? 0 : insets.bottom) + 5 }]}>
          {inTrash ? (
            <>
              <Button look="ghost" icon={Undo2} onPress={() => finish(actions.restore)}>
                Restore
              </Button>
              <Button look="destructive" icon={Trash2} onPress={() => onDeleteForever(draft.id)}>
                Delete forever
              </Button>
            </>
          ) : (
            <>
              {draft.kind === "text" && <IconButton icon={Baseline} label="Formatting" active={formatting} onPress={() => setFormatting(!formatting)} />}
              <IconButton icon={Palette} label="Color" onPress={() => pickNoteColor(draft.color, (color) => update({ ...now.current, color }))} />
              <IconButton icon={draft.kind === "text" ? ListChecks : TextAlignStart} label={draft.kind === "text" ? "Turn into a checklist" : "Turn into text"} onPress={turnAround} />
              <IconButton
                icon={draft.archived ? ArchiveRestore : Archive}
                label={draft.archived ? "Take out of archive" : "Archive"}
                disabled={empty}
                onPress={() => finish(draft.archived ? actions.unarchive : actions.archive)}
              />
              <IconButton icon={Trash2} label="Move to trash" disabled={empty} onPress={() => finish(actions.trash)} />
              <IconButton
                icon={moveSpace.icon}
                label={moveSpace.label}
                disabled={empty}
                onPress={() => {
                  // Saved here first: the PIN screen can still be closed.
                  flush();
                  closeNote();
                  moveSpace.run([draft]);
                }}
              />
              <Button look="ghost" icon={Copy} disabled={empty} onPress={actions.copy} style={{ marginLeft: "auto", paddingHorizontal: 10 }}>
                Copy
              </Button>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Animated.View>
  );
}

const GROUPS: [Command, string, LucideIcon][][] = [
  [
    ["h1", "Big heading", Heading1],
    ["h2", "Small heading", Heading2],
  ],
  [
    ["bold", "Bold", Bold],
    ["italic", "Italic", Italic],
    ["underline", "Underline", Underline],
    ["strike", "Strikethrough", Strikethrough],
  ],
  [
    ["bullets", "Bullet list", List],
    ["numbers", "Numbered list", ListOrdered],
  ],
  [["clear", "Clear formatting", RemoveFormatting]],
];

/** Headings, bold and so on, for the selected text. */
function FormatBar({ marks, onRun }: { marks: Marks | null; onRun: (command: Command) => void }) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderTopWidth: 1, borderColor: colors.line }} contentContainerStyle={{ alignItems: "center", paddingHorizontal: 8, paddingVertical: 5 }}>
      {GROUPS.map((tools, index) => (
        <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          {index > 0 && <View style={{ width: 1, height: 20, marginHorizontal: 5, backgroundColor: colors.line }} />}
          {tools.map(([command, label, icon]) => (
            <IconButton key={command} round={false} icon={icon} label={label} active={command !== "clear" && marks?.[command]} onPress={() => onRun(command)} />
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const events = [Keyboard.addListener("keyboardDidShow", () => setOpen(true)), Keyboard.addListener("keyboardDidHide", () => setOpen(false))];
    return () => events.forEach((event) => event.remove());
  }, []);
  return open;
}
