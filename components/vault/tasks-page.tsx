"use client";

import { useRef, useState } from "react";
import { CalendarDays, ChevronRight, CircleDashed, List, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/vault/dialogs";
import { Message } from "@/components/vault/place-pages";
import { DaySchedule, MonthSchedule } from "@/components/vault/schedule";
import { slideAlong } from "@/components/vault/slide";
import { TaskCategoryMenu } from "@/components/vault/task-category-menu";
import { TaskList } from "@/components/vault/task-list";
import { CategoryLabel, useTaskActions, WhenLabel } from "@/components/vault/task-parts";
import { useSyncState, useVault } from "@/components/vault/vault-provider";
import { useClock } from "@/components/vault/when";
import { WhenPicker } from "@/components/vault/when-picker";
import { cn } from "@/lib/utils";
import { newTask, setWhen, taskCategoryOf, taskGroups, type Task } from "@/lib/vault/tasks";

const GROUPS = [
  ["late", "Late"],
  ["today", "Today"],
  ["next", "Next"],
  ["none", "No date"],
] as const;

const SHOWN_DONE = 30;

export type TasksView = "list" | "schedule";
const VIEW = "vault-tasks-view";

/** List or schedule. Each device remembers its own. */
export function useTasksView() {
  const [view, setView] = useState<TasksView>(() => (localStorage.getItem(VIEW) === "schedule" ? "schedule" : "list"));
  const change = (next: TasksView) => {
    localStorage.setItem(VIEW, next);
    setView(next);
  };
  return [view, change] as const;
}

type Props = {
  view: TasksView;
  onView: (view: TasksView) => void;
  /** Phones: the day that is open in the schedule */
  day: string;
  onDay: (day: string) => void;
  onAdd: (day?: string) => void;
};

export function TasksPage({ view, onView, day, onDay, onAdd }: Props) {
  const views = <ViewSwitch view={view} onView={onView} />;
  if (view === "list") {
    return (
      <>
        <div data-slide className="mb-4 flex">{views}</div>
        <TasksByDay />
      </>
    );
  }
  return (
    <>
      <div className="max-md:hidden">
        <MonthSchedule onAdd={onAdd}>{views}</MonthSchedule>
      </div>
      <div className="md:hidden">
        <div className="mb-4 flex">{views}</div>
        <DaySchedule day={day} onDay={onDay} />
      </div>
    </>
  );
}

const VIEWS = [
  ["list", "List", List],
  ["schedule", "Schedule", CalendarDays],
] as const;

function ViewSwitch({ view, onView }: Pick<Props, "view" | "onView">) {
  return (
    <div role="group" aria-label="Show tasks as" className="flex rounded-lg bg-muted p-1 max-md:flex-1">
      {VIEWS.map(([name, label, Icon]) => (
        <button
          key={name}
          type="button"
          aria-pressed={view === name}
          onClick={() => onView(name)}
          className="flex h-8 items-center justify-center gap-2 rounded-md px-3.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-card aria-pressed:font-medium aria-pressed:text-foreground aria-pressed:shadow-xs aria-pressed:ring-1 aria-pressed:ring-border max-md:flex-1"
        >
          <Icon className="size-4" /> {label}
        </button>
      ))}
    </div>
  );
}

/** What is late, today, next, without a day, and what is done. */
function TasksByDay() {
  const { data } = useVault();
  const sync = useSyncState();
  const { today } = useClock();
  const groups = taskGroups(data, today);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <QuickAdd />
      {data.tasks.length === 0 && (
        <Message>{sync.status === "first" ? "Getting your tasks." : "No tasks yet. Use the plus button to add one."}</Message>
      )}
      {GROUPS.map(
        ([name, label]) =>
          groups[name].length > 0 && (
            <section key={name} aria-labelledby={`tasks-${name}`} className="mb-6">
              <h2 data-slide id={`tasks-${name}`} className={cn("mb-2 flex items-baseline gap-2 px-1 text-sm font-semibold", name === "late" && "text-destructive")}>
                {label} <span className="text-xs font-normal text-muted-foreground tabular-nums">{groups[name].length}</span>
              </h2>
              <TaskList tasks={groups[name]} hideDay={name === "today"} />
            </section>
          ),
      )}
      {groups.done.length > 0 && <DoneTasks tasks={groups.done} />}
    </div>
  );
}

function DoneTasks({ tasks }: { tasks: Task[] }) {
  const { remove } = useTaskActions();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState(false);
  const shown = all ? tasks : tasks.slice(0, SHOWN_DONE);

  return (
    <section>
      <div data-slide className="mb-2 flex h-8 items-center">
        <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)} className="-ml-1.5 text-muted-foreground aria-expanded:bg-transparent">
          <ChevronRight className={cn("transition-transform motion-reduce:transition-none", open && "rotate-90")} />
          Done <span className="text-xs font-normal tabular-nums">{tasks.length}</span>
        </Button>
        {open && (
          <Button variant="ghost" onClick={() => setAsking(true)} className="ml-auto text-muted-foreground">
            Delete all done
          </Button>
        )}
      </div>
      {open && <TaskList tasks={shown} />}
      {open && shown.length < tasks.length && (
        <Button variant="ghost" onClick={() => setAll(true)} className="mt-2 text-muted-foreground">
          Show {tasks.length - shown.length} more
        </Button>
      )}
      {asking && (
        <ConfirmDialog
          request={{
            title: tasks.length === 1 ? "Delete the done task?" : `Delete ${tasks.length} done tasks?`,
            text: "The tasks you still have to do stay.",
            action: "Delete",
            onConfirm: () => remove(tasks),
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}

/** Laptops: write a task and press Enter. */
function QuickAdd() {
  const { data, commit } = useVault();
  const [task, setTask] = useState(() => newTask());
  const input = useRef<HTMLInputElement>(null);
  const category = taskCategoryOf(data, task);

  const add = () => {
    const title = task.title.trim();
    if (!title) return;
    slideAlong(() => {
      commit({ save: [{ ...task, title, createdAt: Date.now() }] });
      setTask(newTask());
    });
    input.current?.focus();
  };

  return (
    <form
      data-slide
      onSubmit={(event) => {
        // The dialog for a new category is a form too, and React passes its events on to here.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        add();
      }}
      className="mb-6 flex items-center gap-1 rounded-xl border border-dashed border-input pr-2 pl-3.5 focus-within:border-solid focus-within:border-ring focus-within:bg-card max-md:hidden"
    >
      <Plus className="size-5 shrink-0 text-muted-foreground" />
      <input
        ref={input}
        value={task.title}
        onChange={(event) => setTask({ ...task, title: event.target.value })}
        maxLength={200}
        placeholder="Add a task"
        aria-label="Add a task"
        autoComplete="off"
        className="h-12 min-w-0 flex-1 bg-transparent pl-2 text-base outline-none placeholder:text-muted-foreground"
      />
      <TaskCategoryMenu
        align="end"
        current={category?.id ?? null}
        onPick={(categoryId) => setTask((current) => ({ ...current, categoryId }))}
        trigger={<Button type="button" variant="ghost" size="lg" aria-label={`Category: ${category?.name ?? "none"}`} className="max-w-40 font-normal text-muted-foreground" />}
      >
        {category ? <CategoryLabel category={category} /> : <CircleDashed />}
        {!category && "Category"}
      </TaskCategoryMenu>
      <WhenPicker
        align="end"
        value={task}
        onChange={(when) => setTask((current) => setWhen(current, when))}
        trigger={<Button type="button" variant="ghost" size="lg" aria-label="Date and time" className="font-normal text-muted-foreground" />}
      >
        {task.date ? <WhenLabel task={task} /> : <><CalendarDays /> Date</>}
      </WhenPicker>
      {task.title.trim() && <Button type="submit">Add</Button>}
    </form>
  );
}
