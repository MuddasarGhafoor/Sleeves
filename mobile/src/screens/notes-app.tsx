import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sharedNote } from "@/lib/vault/links";
import { hasFilters, moveNote, newId, newNote, NO_FILTERS, notesIn, searchNotes, type Note, type PageName, type VaultData, type View as Place } from "@/lib/vault/model";
import { newTask, searchTasks, type Task } from "@/lib/vault/tasks";
import { BackupBanner } from "~/account/backups";
import { openAccountMenu } from "~/account/menu";
import { onShared } from "~/device/shared";
import { getSetting, setSetting } from "~/device/storage";
import { NoteCard } from "~/note/note-card";
import { NoteEditor } from "~/note/note-editor";
import { NoteGrid } from "~/note/note-grid";
import { ReminderBanner, useReminders } from "~/reminders/use-reminders";
import { PhoneBar } from "~/screens/phone-bar";
import { CategoriesPage, FoldersPage, PlaceHeader } from "~/screens/places";
import { FilterChips, SearchField } from "~/screens/search";
import { SyncBanner, SyncButton } from "~/screens/sync";
import { TaskEditor } from "~/tasks/task-editor";
import { TaskList } from "~/tasks/task-list";
import { TasksPage, type TasksView } from "~/tasks/tasks-page";
import { Button, IconButton, Line } from "~/ui/button";
import { Icon } from "~/ui/icon";
import { ArrowLeft, CircleUser, Lock } from "~/ui/icons";
import { LogoMark } from "~/ui/logo";
import { Message, Page } from "~/ui/page";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { useBack } from "~/vault/back";
import { askConfirm } from "~/vault/dialogs";
import { usePrivateLock } from "~/vault/door";
import { closeNote, goTo, goUp, noteScroll, openNote, openTask, usePlace, viewKey } from "~/vault/place";
import { addCategory, addFolder } from "~/vault/place-menus";
import { SelectionBar, useSelection } from "~/vault/selection";
import { useSyncState, useVault } from "~/vault/vault-provider";
import { useClock } from "~/vault/when";

/** Pages that show something else than notes */
const NO_NOTES: Place["name"][] = ["folder", "folders", "categories", "tasks"];
const HEADER = 58;

/** The app itself, for one space: the normal or the private notes. */
export function NotesApp() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { data, commit, isPrivate } = useVault();
  const lock = usePrivateLock();
  const step = usePlace();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  /** A new note, until its first words are saved */
  const [fresh, setFresh] = useState<Note | null>(null);
  const [freshTask, setFreshTask] = useState<Task | null>(null);
  const [tasksView, setTasksView] = useTasksView();
  const { today } = useClock();
  /** Picked in the schedule */
  const [day, setDay] = useState<string | null>(null);
  useReminders();

  const searching = query.trim() !== "" || hasFilters(filters);
  const stopSearch = () => {
    setQuery("");
    setFilters(NO_FILTERS);
  };
  const view = useMemo(() => existingView(data, step.view), [data, step.view]);
  const inSchedule = !searching && view.name === "tasks" && tasksView === "schedule";
  const place =
    view.name === "folder"
      ? data.folders.find((folder) => folder.id === view.id)
      : view.name === "category"
        ? data.categories.find((category) => category.id === view.id)
        : undefined;
  const folder = !searching && place?.type === "folder" ? place : null;

  const notes = useMemo(
    () => (searching ? searchNotes(data, query, filters) : NO_NOTES.includes(view.name) ? [] : notesIn(data, view)),
    [data, view, searching, query, filters],
  );
  const foundTasks = useMemo(() => (searching ? searchTasks(data, query, filters) : []), [data, searching, query, filters]);
  const selection = useSelection(notes, searching ? "search" : viewKey(view));
  useBack(searching, stopSearch);
  useBack(selection.active, selection.clear);

  const { noteId, taskId } = step;
  const opened = noteId ? (data.notes.find((note) => note.id === noteId) ?? (fresh?.id === noteId ? fresh : null)) : null;
  const openedTask = taskId ? (data.tasks.find((task) => task.id === taskId) ?? (freshTask?.id === taskId ? freshTask : null)) : null;

  // Dragging makes no sense in results, or in the trash, which is sorted by day.
  const hasOwnOrder = !searching && view.name !== "trash";
  const sections = useMemo(
    () => [notes.filter((note) => note.pinned && hasOwnOrder), notes.filter((note) => !note.pinned || !hasOwnOrder)].filter((list) => list.length > 0),
    [notes, hasOwnOrder],
  );
  const moveToEnd = useCallback(
    (id: string, end: "top" | "bottom") => {
      const list = sections.find((section) => section.some((note) => note.id === id)) ?? [];
      commit({ save: moveNote(list, id, end === "top" ? 0 : list.length - 1) });
    },
    [sections, commit],
  );

  const categoryId = view.name === "category" ? view.id : null;
  const addNote = () => {
    const note = newNote(categoryId);
    setFresh(note);
    openNote(note.id);
  };
  const addTask = (date: string | null = null) => {
    const task = newTask({ date });
    setFreshTask(task);
    openTask(task.id);
  };

  /** Shared from another app: saved right away, then opened, to pick a category or write something with it. */
  const addShared = (text: string) => {
    const content = sharedNote({ text });
    if (!content) return;
    const note = { ...newNote(categoryId), ...content };
    commit({ save: [note] });
    openNote(note.id);
  };
  const incoming = useRef(addShared);
  useEffect(() => {
    incoming.current = addShared;
  });
  useEffect(() => onShared((text) => incoming.current(text)), []);

  const add =
    folder || (!searching && view.name === "categories")
      ? { label: "New category", run: () => addCategory(commit, folder, folder !== null) }
      : !searching && view.name === "folders"
        ? { label: "New folder", run: () => addFolder(commit) }
        : !searching && view.name === "tasks"
          ? // In the schedule, a new task is for the day that is open.
            { label: "New task", run: () => addTask(inSchedule ? (day ?? today) : null) }
          : { label: "New note", run: addNote };

  const clearSelection = selection.clear;
  const askDeleteForever = useCallback(
    (ids: string[]) =>
      void askConfirm({
        title: ids.length === 1 ? "Delete this note forever?" : `Delete ${ids.length} notes forever?`,
        text: "This can't be undone.",
        action: "Delete forever",
        onConfirm: () => {
          closeNote();
          commit({ remove: ids });
          clearSelection();
        },
      }),
    [commit, clearSelection],
  );
  const goToPage = (name: PageName) => {
    stopSearch();
    goTo({ name });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        accessibilityElementsHidden={opened !== null || openedTask !== null}
        importantForAccessibility={opened || openedTask ? "no-hide-descendants" : "auto"}
        style={{ flex: 1, paddingTop: insets.top }}
      >
        <View style={{ height: HEADER, flexDirection: "row", alignItems: "center", gap: 2, paddingLeft: 16, paddingRight: 8 }}>
          {selection.active ? (
            <SelectionBar notes={selection.selected} onClear={selection.clear} onDeleteForever={askDeleteForever} />
          ) : (
            <>
              <View style={{ marginRight: 10 }}>
                {isPrivate ? (
                  // Shows where you are, and is the short way back.
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={lock.label}
                    hitSlop={8}
                    onPress={lock.run}
                    style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.brandSoft }}
                  >
                    <Icon icon={Lock} size={17} color="brandText" />
                  </Pressable>
                ) : (
                  <LogoMark size={32} />
                )}
              </View>
              <SearchField value={query} onChange={setQuery} filters={filters} onFilters={setFilters} />
              <SyncButton />
              <IconButton icon={CircleUser} label="Account" onPress={() => openAccountMenu(goToPage)} />
            </>
          )}
        </View>
        <Line />
        <SyncBanner />
        {!isPrivate && <ReminderBanner />}
        {!isPrivate && <BackupBanner />}

        <Page key={searching ? "search" : step.id} start={searching ? 0 : step.scroll} onScroll={searching ? undefined : (y) => noteScroll(step.id, y)}>
          <FilterChips filters={filters} onFilters={setFilters} />
          {!searching && place && <PlaceHeader place={place} />}
          {!searching && (view.name === "archive" || view.name === "trash") && (
            // Not in the bottom bar, so they say where you are.
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: -10, marginTop: -6, marginBottom: 12 }}>
              <IconButton icon={ArrowLeft} label="Back" iconSize={21} onPress={() => goUp({ name: "all" })} />
              <Text size="base" weight="medium" accessibilityRole="header" style={{ flex: 1 }}>
                {view.name === "archive" ? "Archive" : "Trash"}
              </Text>
              {view.name === "trash" && notes.length > 0 && (
                <Button look="outline" onPress={() => askDeleteForever(notes.map((note) => note.id))}>
                  Empty trash
                </Button>
              )}
            </View>
          )}

          {foundTasks.length > 0 && (
            <View style={{ marginBottom: notes.length > 0 ? 24 : 0 }}>
              <TaskList tasks={foundTasks} />
            </View>
          )}

          {!searching && view.name === "tasks" ? (
            <TasksPage view={tasksView} onView={setTasksView} day={day ?? today} onDay={setDay} />
          ) : !searching && view.name === "folders" ? (
            <FoldersPage />
          ) : folder || (!searching && view.name === "categories") ? (
            <CategoriesPage folder={folder} />
          ) : notes.length === 0 && foundTasks.length > 0 ? null : notes.length === 0 ? (
            <EmptyMessage view={view} searching={searching} />
          ) : (
            sections.flatMap((list, index) => {
              const name = list[0].pinned && hasOwnOrder ? "pinned" : "others";
              return [
                index > 0 && <Line key="line" style={{ marginVertical: 22 }} />,
                <NoteGrid key={name} notes={list} canDrag={hasOwnOrder && !selection.active} onMove={(id, to) => commit({ save: moveNote(list, id, to) })} onHold={selection.toggle}>
                  {(note) => (
                    <NoteCard
                      note={note}
                      selected={selection.ids.has(note.id)}
                      selecting={selection.active}
                      onToggle={selection.toggle}
                      onDeleteForever={askDeleteForever}
                      onMoveToEnd={hasOwnOrder ? moveToEnd : undefined}
                    />
                  )}
                </NoteGrid>,
              ];
            })
          )}
        </Page>
        <PhoneBar view={view} add={add} onGo={stopSearch} />
      </View>

      <NoteEditor note={opened} onDeleteForever={(id) => askDeleteForever([id])} />
      {openedTask && <TaskEditor key={openedTask.id} task={openedTask} />}
    </View>
  );
}

let lastView: TasksView | null = null;
/** List or schedule. The phone remembers it. */
function useTasksView() {
  const [view, setView] = useState<TasksView>(lastView ?? "list");
  useEffect(() => {
    if (lastView) return;
    getSetting("tasks-view").then(
      (saved) => {
        lastView = saved === "schedule" ? "schedule" : "list";
        setView(lastView);
      },
      () => {},
    );
  }, []);
  const change = (next: TasksView) => {
    lastView = next;
    setView(next);
    void setSetting("tasks-view", next);
  };
  return [view, change] as const;
}

/** A folder or category can be deleted on another device while it is open: show the notes then. */
function existingView(data: VaultData, view: Place): Place {
  if (view.name === "category" && !data.categories.some((category) => category.id === view.id)) return { name: "all" };
  if (view.name === "folder" && !data.folders.some((folder) => folder.id === view.id)) return { name: "all" };
  return view;
}

function EmptyMessage({ view, searching }: { view: Place; searching: boolean }) {
  const sync = useSyncState();
  if (sync.status === "first") return <Message>Getting your notes.</Message>;
  if (searching) return <Message>Nothing matches. Try other words or fewer filters.</Message>;
  if (view.name === "archive") return <Message>Archived notes appear here.</Message>;
  if (view.name === "trash") return <Message>The trash is empty.</Message>;
  return <Message>No notes yet. Use the plus button to write one.</Message>;
}
