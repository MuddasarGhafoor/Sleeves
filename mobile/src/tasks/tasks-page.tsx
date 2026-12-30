import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import type { VaultData } from "@/lib/vault/model";
import { taskCategoryOf, taskGroups, tasksOn, type Task } from "@/lib/vault/tasks";
import { useTaskActions } from "~/tasks/parts";
import { TaskList } from "~/tasks/task-list";
import { Calendar } from "~/tasks/when-sheet";
import { Button, Line } from "~/ui/button";
import { Icon } from "~/ui/icon";
import { CalendarDays, ChevronDown, ChevronRight, List } from "~/ui/icons";
import { Message } from "~/ui/page";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { askConfirm } from "~/vault/dialogs";
import { useSyncState, useVault } from "~/vault/vault-provider";
import { dayLabel, fullDay, useClock } from "~/vault/when";

export type TasksView = "list" | "schedule";
type Props = { view: TasksView; onView: (view: TasksView) => void; day: string; onDay: (day: string) => void };

const VIEWS = [
  ["list", "List", List],
  ["schedule", "Schedule", CalendarDays],
] as const;

export function TasksPage({ view, onView, day, onDay }: Props) {
  const colors = useColors();
  return (
    <>
      <View accessibilityLabel="Show tasks as" style={{ flexDirection: "row", padding: 4, marginBottom: 16, borderRadius: 11, backgroundColor: colors.muted }}>
        {VIEWS.map(([name, label, icon]) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityState={{ selected: view === name }}
            onPress={() => onView(name)}
            style={{ flex: 1, height: 36, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 8, borderWidth: 1, borderColor: view === name ? colors.border : "transparent", backgroundColor: view === name ? colors.card : "transparent" }}
          >
            <Icon icon={icon} size={16} color={view === name ? "text" : "mutedText"} />
            <Text weight={view === name ? "medium" : "regular"} color={view === name ? "text" : "mutedText"}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      {view === "list" ? <TasksByDay /> : <DaySchedule day={day} onDay={onDay} />}
    </>
  );
}

const GROUPS = [
  ["late", "Late"],
  ["today", "Today"],
  ["next", "Next"],
  ["none", "No date"],
] as const;
const SHOWN_DONE = 30;
/** The days of next tasks can go on for years: the first ones are drawn right away. */
const SHOWN = 60;

/** What is late, today, next, without a day, and what is done. */
function TasksByDay() {
  const { data } = useVault();
  const sync = useSyncState();
  const { today } = useClock();
  const groups = useMemo(() => taskGroups(data, today), [data, today]);
  if (data.tasks.length === 0) return <Message>{sync.status === "first" ? "Getting your tasks." : "No tasks yet. Use the plus button to add one."}</Message>;
  return (
    <>
      {GROUPS.map(([name, label]) => groups[name].length > 0 && <Group key={name} label={label} tasks={groups[name]} late={name === "late"} hideDay={name === "today"} />)}
      {groups.done.length > 0 && <DoneTasks tasks={groups.done} />}
    </>
  );
}

function Group({ label, tasks, late, hideDay }: { label: string; tasks: Task[]; late: boolean; hideDay: boolean }) {
  const [all, setAll] = useState(false);
  return (
    <View style={{ marginBottom: 24 }}>
      <View accessible accessibilityRole="header" style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 4, marginBottom: 8 }}>
        <Text weight="semibold" color={late ? "destructive" : "text"}>
          {label}
        </Text>
        <Text size="small" color="mutedText">
          {tasks.length}
        </Text>
      </View>
      <TaskList tasks={all ? tasks : tasks.slice(0, SHOWN)} hideDay={hideDay} />
      {!all && tasks.length > SHOWN && (
        <Button look="quiet" onPress={() => setAll(true)}>
          {`Show ${tasks.length - SHOWN} more`}
        </Button>
      )}
    </View>
  );
}

function DoneTasks({ tasks }: { tasks: Task[] }) {
  const { remove } = useTaskActions();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, SHOWN_DONE);
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", height: 40, marginBottom: 6 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={6} onPress={() => setOpen(!open)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon icon={open ? ChevronDown : ChevronRight} size={17} color="mutedText" />
          <Text weight="medium" color="mutedText">
            Done
          </Text>
          <Text size="small" color="mutedText">
            {tasks.length}
          </Text>
        </Pressable>
        {open && (
          <Button
            look="quiet"
            onPress={() =>
              askConfirm({
                title: tasks.length === 1 ? "Delete the done task?" : `Delete ${tasks.length} done tasks?`,
                text: "The tasks you still have to do stay.",
                action: "Delete",
                onConfirm: () => remove(tasks),
              })
            }
            style={{ paddingHorizontal: 6 }}
          >
            Delete all done
          </Button>
        )}
      </View>
      {open && <TaskList tasks={shown} />}
      {open && shown.length < tasks.length && (
        <Button look="quiet" onPress={() => setAll(true)}>
          {`Show ${tasks.length - shown.length} more`}
        </Button>
      )}
    </View>
  );
}

const colorOf = (data: VaultData, task: Task) => taskCategoryOf(data, task)?.color ?? "none";

/** A small month with dots, and below it the tasks of the day that was tapped. */
function DaySchedule({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const { data } = useVault();
  const { today } = useClock();
  const tasks = tasksOn(data, day);
  const label = dayLabel(day, today);
  return (
    <>
      <Calendar value={day} today={today} onPick={onDay} dots={(date) => tasksOn(data, date).map(({ task }) => colorOf(data, task))} />
      <Line style={{ marginTop: 14, marginBottom: 18 }} />
      <Text weight="semibold" accessibilityRole="header" style={{ paddingHorizontal: 4, marginBottom: 8 }}>
        {["Today", "Tomorrow", "Yesterday"].includes(label) ? label : fullDay(day)}
      </Text>
      {tasks.length === 0 ? (
        <Text color="mutedText" style={{ paddingHorizontal: 4 }}>
          Nothing on this day.
        </Text>
      ) : (
        <TaskList
          key={day}
          hideDay
          tasks={tasks.map(({ task, again }) => (again ? { ...task, date: day } : task))}
          again={new Set(tasks.flatMap(({ task, again }) => (again ? [task.id] : [])))}
        />
      )}
    </>
  );
}
