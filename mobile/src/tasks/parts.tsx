import { Pressable, View } from "react-native";
import * as Haptics from "expo-haptics";
import { newId } from "@/lib/vault/model";
import { deleteTaskCategory, finishTask, isLate, sortedTaskCategories, taskCategoryOf, type Task, type TaskCategory } from "@/lib/vault/tasks";
import { IconButton } from "~/ui/button";
import { Icon, PaintedIcon } from "~/ui/icon";
import { Bell, CalendarDays, Check, CircleDashed, Pencil, Plus, Repeat2, Star, Tag } from "~/ui/icons";
import { MenuItem, MenuLine, present, Sheet, useMenuPages } from "~/ui/layers";
import { Text, type Size } from "~/ui/text";
import { faded, useTheme } from "~/ui/theme";
import { toast } from "~/ui/toast";
import { askName } from "~/vault/dialogs";
import { useVault } from "~/vault/vault-provider";
import { dayLabel, REPEATS, timesLabel, useClock } from "~/vault/when";

/** Deleted tasks don't go to the trash, so there is more time to change your mind. */
const LONG_UNDO = 10_000;

/** What you can do to a task. The big things can be undone. */
export function useTaskActions() {
  const { commit } = useVault();
  const { today } = useClock();
  return {
    finish: (task: Task) => {
      const [saved, ...done] = finishTask(task, today);
      commit({ save: [saved, ...done] });
      toast(saved.date && saved.doneAt === null ? `Done. Next: ${dayLabel(saved.date, today)}` : "Done", {
        action: { label: "Undo", onClick: () => commit({ save: [task], remove: done.map((copy) => copy.id) }) },
      });
    },
    reopen: (task: Task) => commit({ save: [{ ...task, doneAt: null }] }),
    remove: (tasks: Task[]) => {
      commit({ remove: tasks.map((task) => task.id) });
      toast(tasks.length === 1 ? "Task deleted" : `${tasks.length} tasks deleted`, {
        duration: LONG_UNDO,
        action: { label: "Undo", onClick: () => commit({ save: tasks }) },
      });
    },
  };
}

/** The round box of a task */
export function DoneBox({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      hitSlop={12}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => {});
        onChange(!checked);
      }}
      style={{ width: 22, height: 22, borderRadius: 11, borderWidth: checked ? 0 : 1.5, borderColor: colors.mutedText, backgroundColor: checked ? colors.brand : "transparent", alignItems: "center", justifyContent: "center" }}
    >
      {checked && <Icon icon={Check} size={14} color="#ffffff" />}
    </Pressable>
  );
}

export function StarButton({ task, onChange, size = 34 }: { task: Task; onChange: (important: boolean) => void; size?: number }) {
  const { dot, colors } = useTheme();
  const yellow = dot("yellow")!;
  return (
    <IconButton
      icon={Star}
      label="Important"
      active={false}
      size={size}
      iconSize={size > 36 ? 20 : 17}
      color={task.important ? yellow : faded(colors.mutedText, 0.6)}
      fill={task.important ? faded(yellow, 0.25) : undefined}
      onPress={() => onChange(!task.important)}
    />
  );
}

export const CategoryLabel = ({ category, size = "small" }: { category: TaskCategory; size?: Size }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
    <PaintedIcon icon={Tag} color={category.color} size={size === "small" ? 14 : 17} />
    <Text size={size} color={size === "small" ? "mutedText" : "text"} numberOfLines={1} style={{ flexShrink: 1 }}>
      {category.name}
    </Text>
  </View>
);

/** Day, time and repeating in words. `short` leaves "Today" out, for a list with that name. */
export function WhenLabel({ task, short = false, size = "small" }: { task: Task; short?: boolean; size?: Size }) {
  const { today, time } = useClock();
  if (!task.date) return null;
  const words = [short ? null : dayLabel(task.date, today), task.time && timesLabel(task.time, task.endTime)].filter(Boolean).join(", ");
  const reminds = typeof task.remind === "number" && task.doneAt === null;
  if (!words && !task.repeat && !reminds) return null;
  const color = isLate(task, today, time) ? "destructive" : size === "small" ? "mutedText" : "text";
  const icon = size === "small" ? 14 : 17;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
      {words !== "" && <Icon icon={CalendarDays} size={icon} color={color} />}
      {Boolean(words || task.repeat) && (
        <Text size={size} color={color} numberOfLines={1} style={{ flexShrink: 1 }}>
          {words || REPEATS[task.repeat!]}
        </Text>
      )}
      {task.repeat && <Icon icon={Repeat2} size={icon} color={color} />}
      {reminds && <Icon icon={Bell} size={icon} color={color} />}
    </View>
  );
}

/** Tasks have their own categories, apart from the notes. They are made and changed here. */
export const pickTaskCategory = (current: string | null, onPick: (id: string | null) => void) => present(<TaskCategories current={current} onPick={onPick} />);

function TaskCategories({ current, onPick }: { current: string | null; onPick: (id: string | null) => void }) {
  const { data, commit } = useVault();
  const { page, go } = useMenuPages<"pick" | "edit">("pick");
  const categories = sortedTaskCategories(data);

  const add = () =>
    askName({
      title: "New task category",
      placeholder: "Home",
      action: "Create",
      onSave: (name, color) => {
        const category: TaskCategory = { type: "task-category", id: newId(), name, color, createdAt: Date.now() };
        commit({ save: [category] });
        onPick(category.id);
      },
    });
  const edit = (category: TaskCategory) =>
    askName({
      title: "Edit category",
      placeholder: "Home",
      action: "Save",
      name: category.name,
      color: category.color,
      onSave: (name, color) => commit({ save: [{ ...category, name, color }] }),
      onDelete: () => {
        const tasks = data.tasks.filter((task) => task.categoryId === category.id);
        commit(deleteTaskCategory(data, category.id));
        toast(`${category.name} deleted. Its tasks are still here.`, { duration: LONG_UNDO, action: { label: "Undo", onClick: () => commit({ save: [category, ...tasks] }) } });
      },
    });

  if (page === "edit") {
    return (
      <Sheet title="Edit category">
        {categories.map((category) => (
          <MenuItem key={category.id} icon={Tag} paint={category.color} label={category.name} onPress={() => edit(category)} />
        ))}
      </Sheet>
    );
  }
  return (
    <Sheet title="Category">
      <MenuItem icon={CircleDashed} label="No category" checked={current === null} onPress={() => onPick(null)} />
      {categories.map((category) => (
        <MenuItem key={category.id} icon={Tag} paint={category.color} label={category.name} checked={category.id === current} onPress={() => onPick(category.id)} />
      ))}
      <MenuLine />
      <MenuItem icon={Plus} label="New category" onPress={add} />
      {categories.length > 0 && <MenuItem icon={Pencil} label="Edit category" more onPress={() => go("edit")} />}
    </Sheet>
  );
}
export { taskCategoryOf };
