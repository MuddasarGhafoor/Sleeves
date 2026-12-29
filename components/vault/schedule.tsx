"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Tooltip } from "@base-ui/react/tooltip";
import { Bell, ChevronLeft, ChevronRight, Plus, Repeat2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { dotProps, PaintedIcon } from "@/components/vault/colors";
import { TaskList } from "@/components/vault/task-list";
import { CategoryLabel } from "@/components/vault/task-parts";
import { openTask } from "@/components/vault/use-place";
import { useVault } from "@/components/vault/vault-provider";
import { dayLabel, fullDay, monthDays, monthLabel, REPEATS, timeLabel, timesLabel, useClock, weekdays } from "@/components/vault/when";
import { Calendar } from "@/components/vault/when-picker";
import { cn } from "@/lib/utils";
import type { PlaceColor, VaultData } from "@/lib/vault/model";
import { addMonths, isLate, taskCategoryOf, tasksOn, taskTitle, type DayTask, type Task } from "@/lib/vault/tasks";

/** Laptops: the whole month with the tasks in it. A click on a day adds a task there. */
export function MonthSchedule({ children, onAdd }: { children: React.ReactNode; onAdd: (day?: string) => void }) {
  const { data } = useVault();
  const { today } = useClock();
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = `${month}-01`;
  const days = useMemo(() => monthDays(first), [first]);
  const byDay = useMemo(() => days.map((day) => ({ day, tasks: tasksOn(data, day) })), [data, days]);
  const [grid, slots] = useSlots(days.length / 7);
  const step = (months: number) => setMonth(addMonths(first, months).slice(0, 7));

  return (
    <Tooltip.Provider delay={200}>
      <div className="mb-4 flex items-center justify-between">
        <div data-slide>{children}</div>
        <div data-slide className="flex items-center gap-1">
          <Button variant="outline" onClick={() => setMonth(today.slice(0, 7))} disabled={month === today.slice(0, 7)} className="mr-2">
            Today
          </Button>
          <Button variant="ghost" size="icon" onClick={() => step(-1)} aria-label="Month before" title="Month before">
            <ChevronLeft />
          </Button>
          {/* As wide as the longest month, so the arrows stay under the mouse. */}
          <h2 aria-live="polite" className="w-40 text-center text-base font-semibold">
            {monthLabel(first)}
          </h2>
          <Button variant="ghost" size="icon" onClick={() => step(1)} aria-label="Next month" title="Next month">
            <ChevronRight />
          </Button>
          {/* Up here, because the round one in the corner would cover the last Saturday. */}
          <Button size="icon" onClick={() => onAdd()} aria-label="New task" title="New task" className="ml-3 bg-brand text-white hover:bg-brand hover:brightness-110">
            <Plus />
          </Button>
        </div>
      </div>

      <div data-slide="wide" className="flex h-[max(36rem,calc(100dvh-10.5rem))] flex-col overflow-hidden rounded-xl border bg-card">
        <div aria-hidden className="grid grid-cols-7 border-b text-xs text-muted-foreground">
          {weekdays().map((weekday) => (
            <span key={weekday.long} className="px-3 py-2">
              {weekday.long}
            </span>
          ))}
        </div>
        <ol ref={grid} className="grid min-h-0 flex-1 auto-rows-fr grid-cols-7">
          {byDay.map(({ day, tasks }, index) => {
            const shown = tasks.length > slots ? tasks.slice(0, slots - 1) : tasks;
            return (
              <li
                key={day}
                aria-label={fullDay(day)}
                className={cn("relative flex min-h-0 min-w-0 flex-col gap-0.5 p-1.5", index % 7 < 6 && "border-r", index < days.length - 7 && "border-b")}
              >
                {/* The plus button does the same for the keyboard. */}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => onAdd(day)}
                  aria-label={`Add a task on ${fullDay(day)}`}
                  className="absolute inset-0 outline-none hover:bg-foreground/[0.025]"
                />
                <span
                  className={cn(
                    "pointer-events-none relative flex size-6 shrink-0 items-center justify-center rounded-full text-[13px] tabular-nums",
                    !day.startsWith(month) && "text-muted-foreground/60",
                    day === today && "bg-brand font-medium text-white",
                  )}
                >
                  {Number(day.slice(8))}
                </span>
                {shown.map((item) => (
                  <Chip key={item.task.id} item={item} day={day} />
                ))}
                {shown.length < tasks.length && <More day={day} tasks={tasks} count={tasks.length - shown.length} />}
              </li>
            );
          })}
        </ol>
      </div>
    </Tooltip.Provider>
  );
}

/** How many tasks fit under the number of a day */
function useSlots(weeks: number) {
  const ref = useRef<HTMLOListElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  // 12 and 24 pixels for the edges and the number, 22 and 2 for each task
  return [ref, Math.max(1, Math.floor((height / weeks - 37) / 24))] as const;
}

/** Gray without a category, or when that has no color */
const colorOf = (data: VaultData, task: Task): PlaceColor => {
  const color = taskCategoryOf(data, task)?.color;
  return color && color !== "none" ? color : "gray";
};
/** That color behind the words */
function chipProps(color: PlaceColor) {
  const { style, ...dot } = dotProps(color);
  return { ...dot, style: { ...style, backgroundColor: "color-mix(in oklab, var(--dot) 20%, transparent)" } };
}
const chipStyle = (item: DayTask) => cn(item.again && "opacity-65", item.task.doneAt !== null && "text-muted-foreground line-through");

/** One task in a day. The words are often cut off, so a box shows all of it. */
function Chip({ item, day }: { item: DayTask; day: string }) {
  const { data } = useVault();
  const { task } = item;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        onClick={() => openTask(task.id)}
        {...chipProps(colorOf(data, task))}
        className={cn(
          "relative h-[22px] w-full shrink-0 truncate rounded-md px-1.5 text-left text-xs outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring dark:hover:brightness-125",
          chipStyle(item),
        )}
      >
        {taskTitle(task)}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side="bottom" align="start" sideOffset={6} className="isolate z-50">
          <Tooltip.Popup className="w-max max-w-72 origin-(--transform-origin) rounded-xl bg-popover p-3 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 transition-[opacity,scale] duration-100 data-ending-style:opacity-0 data-instant:transition-none data-starting-style:scale-98 data-starting-style:opacity-0 motion-reduce:transition-none">
            <Whole item={item} day={day} />
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Everything about a task, with all its words */
function Whole({ item: { task }, day }: { item: DayTask; day: string }) {
  const { data } = useVault();
  const { today, time } = useClock();
  const category = taskCategoryOf(data, task);
  const isDone = task.doneAt !== null;
  return (
    <div className="grid gap-1.5">
      <p className={cn("flex items-start gap-1.5 font-medium", isDone && "text-muted-foreground line-through")}>
        <span className="min-w-0 wrap-anywhere">{taskTitle(task)}</span>
        {task.important && <PaintedIcon icon={Star} color="yellow" className="mt-0.5 size-4" />}
      </p>
      <p className={cn("text-xs text-muted-foreground", isLate({ ...task, date: day }, today, time) && "text-destructive")}>
        {dayLabel(day, today)}
        {task.time && `, ${timesLabel(task.time, task.endTime)}`}
        {isDone && ", done"}
      </p>
      {category && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CategoryLabel category={category} />
        </p>
      )}
      {(task.repeat || (typeof task.remind === "number" && !isDone)) && (
        <p className="flex items-center gap-3 text-xs text-muted-foreground *:flex *:items-center *:gap-1.5">
          {task.repeat && (
            <span>
              <Repeat2 className="size-3.5" /> {REPEATS[task.repeat]}
            </span>
          )}
          {typeof task.remind === "number" && !isDone && (
            <span>
              <Bell className="size-3.5" /> Reminder on
            </span>
          )}
        </p>
      )}
      {task.title.trim() && task.details.trim() && (
        <p className="mt-0.5 line-clamp-4 border-t pt-2 text-xs whitespace-pre-wrap wrap-anywhere">{task.details.trim()}</p>
      )}
    </div>
  );
}

/** The tasks that didn't fit: the whole day in a box, with all the words. */
function More({ day, tasks, count }: { day: string; tasks: DayTask[]; count: number }) {
  const { data } = useVault();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="relative h-[22px] shrink-0 truncate rounded-md px-1.5 text-left text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-muted">
        {count} more
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-(--available-height) w-72 gap-1 overflow-y-auto p-2">
        <p className="px-1.5 pt-1 pb-1.5 font-medium">{fullDay(day)}</p>
        {tasks.map((item) => (
          <button
            key={item.task.id}
            type="button"
            onClick={() => {
              setOpen(false);
              openTask(item.task.id);
            }}
            {...chipProps(colorOf(data, item.task))}
            className={cn("flex items-baseline gap-3 rounded-md px-2 py-1.5 text-left outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring dark:hover:brightness-125", chipStyle(item))}
          >
            <span className="min-w-0 flex-1 wrap-anywhere">{taskTitle(item.task)}</span>
            {item.task.time && <span className="shrink-0 text-xs text-muted-foreground">{timeLabel(item.task.time)}</span>}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** Phones: a small month with dots, and below it the tasks of the day that was tapped. */
export function DaySchedule({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const { data } = useVault();
  const { today } = useClock();
  const tasks = tasksOn(data, day);
  const label = dayLabel(day, today);
  return (
    <>
      <div className="mb-5 border-b pb-4">
        <Calendar value={day} today={today} onPick={onDay} dots={(date) => tasksOn(data, date).map(({ task }) => colorOf(data, task))} />
      </div>
      <h2 className="mb-2 px-1 text-sm font-semibold">{["Today", "Tomorrow", "Yesterday"].includes(label) ? label : fullDay(day)}</h2>
      {tasks.length === 0 ? (
        <p className="px-1 text-muted-foreground">Nothing on this day.</p>
      ) : (
        <TaskList
          hideDay
          tasks={tasks.map(({ task, again }) => (again ? { ...task, date: day } : task))}
          again={new Set(tasks.flatMap(({ task, again }) => (again ? [task.id] : [])))}
        />
      )}
    </>
  );
}
