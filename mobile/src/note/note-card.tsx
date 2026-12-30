import { memo } from "react";
import { Pressable, View } from "react-native";
import { isOnlyLinks } from "@/lib/vault/links";
import { categoryOf, noteLinks, noteText, setLinkTitle, trashDaysLeft, type Note } from "@/lib/vault/model";
import { noteActions } from "~/note/actions";
import { LinkBox } from "~/note/link-box";
import { wasHeld } from "~/note/note-grid";
import { openVersions } from "~/note/older-versions";
import { ReminderLabel } from "~/note/reminder-label";
import { RichText } from "~/note/rich-text";
import { IconButton } from "~/ui/button";
import { Icon, PaintedIcon } from "~/ui/icon";
import {
  Archive,
  ArchiveRestore,
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Copy,
  Ellipsis,
  History,
  Layers,
  Pin,
  PinOff,
  Square,
  SquareCheck,
  Trash2,
  Undo2,
} from "~/ui/icons";
import { MenuItem, MenuLine, present, Sheet } from "~/ui/layers";
import { Text } from "~/ui/text";
import { useTheme } from "~/ui/theme";
import { useMoveSpace } from "~/vault/door";
import { openNote } from "~/vault/place";
import { pickPlace } from "~/vault/place-menus";
import { useVault } from "~/vault/vault-provider";

const SHOWN_ITEMS = 10;
const SHOWN_LINKS = 3;
const LINE = 20;

type Props = {
  note: Note;
  selected: boolean;
  /** Some notes are selected: a tap selects instead of opening */
  selecting: boolean;
  onToggle: (id: string) => void;
  onDeleteForever: (ids: string[]) => void;
  /** Not in lists with a fixed order */
  onMoveToEnd?: (id: string, end: "top" | "bottom") => void;
};

/** Memoized, because the grid draws often while a card is dragged. */
export const NoteCard = memo(function NoteCard({ note, selected, selecting, onToggle, onDeleteForever, onMoveToEnd }: Props) {
  const { colors, note: noteColor } = useTheme();
  const { data, commit } = useVault();
  const actions = noteActions([note], commit);
  const links = noteLinks(note);
  const inTrash = note.trashedAt !== null;
  const items = note.items.filter((item) => item.text.trim());
  const category = categoryOf(data, note);
  const name = note.title || noteText(note).trim().slice(0, 80) || "empty note";
  // Only links: their boxes say enough.
  const hasText = note.kind === "list" ? items.length > 0 : Boolean(note.rich ?? note.body) && !isOnlyLinks(noteText(note));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={selecting ? `Select ${name}` : `Open ${name}`}
      accessibilityState={selecting ? { selected } : undefined}
      onPress={() => {
        if (wasHeld()) return;
        if (selecting) onToggle(note.id);
        else openNote(note.id);
      }}
      style={{ borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: noteColor(note.color) }}
    >
      <View style={{ padding: 13 }}>
        {(note.title !== "" || note.pinned) && (
          <View style={{ flexDirection: "row", gap: 6, marginBottom: hasText && note.title ? 6 : 0 }}>
            <Text size="base" weight="medium" numberOfLines={3} style={{ flex: 1 }}>
              {note.title}
            </Text>
            {note.pinned && (
              <View accessibilityLabel="Pinned" style={{ marginTop: 3 }}>
                <Icon icon={Pin} size={14} color="mutedText" fill={colors.mutedText} />
              </View>
            )}
          </View>
        )}
        {!hasText ? null : note.kind === "list" ? (
          <View style={{ gap: 4 }}>
            {items.slice(0, SHOWN_ITEMS).map((item) => (
              <View key={item.id} style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ marginTop: 2 }}>
                  <Icon icon={item.done ? SquareCheck : Square} size={16} color={item.done ? "mutedText" : "text"} />
                </View>
                <Text numberOfLines={2} color={item.done ? "mutedText" : "text"} style={[{ flex: 1 }, item.done && { textDecorationLine: "line-through" }]}>
                  {item.text}
                </Text>
              </View>
            ))}
            {items.length > SHOWN_ITEMS && <Text color="mutedText">{items.length - SHOWN_ITEMS} more</Text>}
          </View>
        ) : note.rich ? (
          <View style={{ maxHeight: 12 * LINE, overflow: "hidden" }}>
            <RichText node={note.rich} />
          </View>
        ) : (
          <Text numberOfLines={12}>{note.body}</Text>
        )}
        {note.reminder && !inTrash && (
          <View style={{ marginTop: hasText || note.title ? 10 : 0 }}>
            <ReminderLabel reminder={note.reminder} />
          </View>
        )}
        {links.length > 0 && (
          // The free space below belongs to the note: a tap there opens the note, not a link.
          <View style={{ gap: 6, marginBottom: 26, marginTop: hasText || note.title || note.reminder ? 10 : 0 }}>
            <View pointerEvents={selecting ? "none" : "auto"} style={{ gap: 6 }}>
              {links.slice(0, SHOWN_LINKS).map((link) => (
                <LinkBox key={link.url} link={link} onTitle={inTrash ? undefined : (title) => commit({ save: [setLinkTitle(note, link.url, title)] })} />
              ))}
            </View>
            {links.length > SHOWN_LINKS && <Text color="mutedText">{links.length - SHOWN_LINKS} more</Text>}
          </View>
        )}
      </View>

      <View pointerEvents={selecting ? "none" : "auto"} style={{ flexDirection: "row", alignItems: "center", height: 40, paddingHorizontal: 5, borderTopWidth: 1, borderColor: colors.line }}>
        {inTrash ? (
          <>
            <Text size="small" color="mutedText" numberOfLines={1} style={{ flex: 1, paddingLeft: 7 }}>
              {trashDaysLeft(note)} days left
            </Text>
            <IconButton icon={Undo2} label="Restore" size={32} iconSize={17} color="mutedText" onPress={actions.restore} />
            <IconButton icon={Trash2} label="Delete forever" size={32} iconSize={17} color="mutedText" onPress={() => onDeleteForever([note.id])} />
          </>
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Category: ${category?.name ?? "none"}`}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => pickPlace(category?.id ?? null, (next) => next?.id !== category?.id && actions.moveTo(next))}
              style={({ pressed }) => ({ flex: 1, height: 32, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 7, borderRadius: 8, backgroundColor: pressed ? colors.press : "transparent" })}
            >
              {category && <PaintedIcon icon={Layers} color={category.color} size={14} />}
              <Text size="small" color="mutedText" numberOfLines={1} style={{ flexShrink: 1 }}>
                {category?.name ?? "No category"}
              </Text>
            </Pressable>
            <IconButton icon={Copy} label="Copy text" size={32} iconSize={16} color="mutedText" onPress={actions.copy} />
            <IconButton icon={Ellipsis} label="More" size={32} iconSize={17} color="mutedText" onPress={() => present(<NoteMenu note={note} onMoveToEnd={onMoveToEnd} />)} />
          </>
        )}
      </View>

      {selected && (
        <View pointerEvents="none" style={{ position: "absolute", top: -2, left: -2, right: -2, bottom: -2, borderRadius: 15, borderWidth: 2, borderColor: colors.ring }}>
          <View style={{ position: "absolute", top: -9, left: -9, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.text, alignItems: "center", justifyContent: "center" }}>
            <Icon icon={Check} size={15} color="background" />
          </View>
        </View>
      )}
    </Pressable>
  );
});

function NoteMenu({ note, onMoveToEnd }: Pick<Props, "note" | "onMoveToEnd">) {
  const { commit } = useVault();
  const actions = noteActions([note], commit);
  const moveSpace = useMoveSpace();
  return (
    <Sheet title={note.title || undefined}>
      <MenuItem icon={note.pinned ? PinOff : Pin} label={note.pinned ? "Unpin" : "Pin"} onPress={actions.togglePin} />
      {onMoveToEnd && (
        <>
          <MenuItem icon={ArrowUpToLine} label="Move to the top" onPress={() => onMoveToEnd(note.id, "top")} />
          <MenuItem icon={ArrowDownToLine} label="Move to the bottom" onPress={() => onMoveToEnd(note.id, "bottom")} />
        </>
      )}
      <MenuItem
        icon={note.archived ? ArchiveRestore : Archive}
        label={note.archived ? "Take out of archive" : "Archive"}
        onPress={note.archived ? actions.unarchive : actions.archive}
      />
      <MenuItem icon={moveSpace.icon} label={moveSpace.label} onPress={() => moveSpace.run([note])} />
      <MenuItem icon={History} label="Older versions" onPress={() => openVersions(note, (next) => commit({ save: [next] }, true))} />
      <MenuLine />
      <MenuItem icon={Trash2} label="Move to trash" destructive onPress={actions.trash} />
    </Sheet>
  );
}
