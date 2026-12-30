import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import type { Note } from "@/lib/vault/model";
import { noteActions } from "~/note/actions";
import { Button, IconButton } from "~/ui/button";
import { Archive, ArchiveRestore, FolderInput, Palette, Pin, PinOff, Trash2, Undo2, X } from "~/ui/icons";
import { present, Sheet, useLayer } from "~/ui/layers";
import { Text } from "~/ui/text";
import { ColorPicker } from "~/vault/colors";
import { useMoveSpace } from "~/vault/door";
import { pickPlace } from "~/vault/place-menus";
import { useVault } from "~/vault/vault-provider";
import type { NoteColor } from "@/lib/vault/model";

const NONE: ReadonlySet<string> = new Set();

/** The selected notes of the list on screen. Going to another `page` clears them. */
export function useSelection(notes: Note[], page: string) {
  const [state, setState] = useState({ page, ids: NONE });
  const ids = state.page === page ? state.ids : NONE;
  const selected = useMemo(() => notes.filter((note) => ids.has(note.id)), [notes, ids]);
  const clear = useCallback(() => setState({ page, ids: NONE }), [page]);
  const toggle = useCallback(
    (id: string) =>
      setState((before) => {
        const after = new Set(before.page === page ? before.ids : NONE);
        if (!after.delete(id)) after.add(id);
        return { page, ids: after };
      }),
    [page],
  );
  return { ids, selected, active: selected.length > 0, toggle, clear };
}

/** Takes the place of the top bar while notes are selected. */
export function SelectionBar({ notes, onClear, onDeleteForever }: { notes: Note[]; onClear: () => void; onDeleteForever: (ids: string[]) => void }) {
  const { commit } = useVault();
  const actions = noteActions(notes, commit);
  const moveSpace = useMoveSpace();
  const then = (action: () => void) => () => {
    action();
    onClear();
  };
  const same = <T,>(values: T[]) => (values.every((value) => value === values[0]) ? values[0] : undefined);
  const inTrash = notes.every((note) => note.trashedAt !== null);
  const archived = notes.every((note) => note.archived);

  return (
    <View accessibilityRole="toolbar" accessibilityLabel="Selected notes" style={{ flex: 1, flexDirection: "row", alignItems: "center", marginHorizontal: -8 }}>
      <IconButton icon={X} label="Select nothing" onPress={onClear} />
      <Text size="base" weight="medium" accessibilityLabel={`${notes.length} selected`} accessibilityLiveRegion="polite" style={{ flex: 1, paddingLeft: 4 }}>
        {notes.length}
      </Text>
      {inTrash ? (
        <>
          <Button look="ghost" icon={Undo2} onPress={then(actions.restore)}>
            Restore
          </Button>
          <Button look="ghost" icon={Trash2} onPress={() => onDeleteForever(notes.map((note) => note.id))}>
            Delete
          </Button>
        </>
      ) : (
        <>
          <IconButton icon={actions.allPinned ? PinOff : Pin} label={actions.allPinned ? "Unpin" : "Pin"} onPress={then(actions.togglePin)} />
          <IconButton icon={Palette} label="Color" onPress={() => pickNoteColor(same(notes.map((note) => note.color)) ?? null, (color) => then(() => actions.setColor(color))())} />
          <IconButton icon={FolderInput} label="Move to a category" onPress={() => pickPlace(same(notes.map((note) => note.categoryId)), (category) => then(() => actions.moveTo(category))())} />
          <IconButton icon={archived ? ArchiveRestore : Archive} label={archived ? "Take out of archive" : "Archive"} onPress={then(archived ? actions.unarchive : actions.archive)} />
          <IconButton icon={moveSpace.icon} label={moveSpace.label} onPress={then(() => moveSpace.run(notes))} />
          <IconButton icon={Trash2} label="Move to trash" onPress={then(actions.trash)} />
        </>
      )}
    </View>
  );
}

export const pickNoteColor = (value: NoteColor | null, onPick: (color: NoteColor) => void) => present(<ColorSheet value={value} onPick={onPick} />);
function ColorSheet({ value, onPick }: { value: NoteColor | null; onPick: (color: NoteColor) => void }) {
  const { close } = useLayer();
  return (
    <Sheet title="Color">
      <View style={{ paddingHorizontal: 16 }}>
        <ColorPicker
          value={value}
          onChange={(color) => {
            close();
            onPick(color);
          }}
        />
      </View>
    </Sheet>
  );
}
