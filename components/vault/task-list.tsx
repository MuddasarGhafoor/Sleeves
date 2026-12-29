"use client";

import { useEffect, useRef, useState } from "react";
import { Repeat2, TextAlignStart } from "lucide-react";
import { slideAlong } from "@/components/vault/slide";
import { CategoryLabel, DoneBox, StarButton, useTaskActions, WhenLabel } from "@/components/vault/task-parts";
import { openTask } from "@/components/vault/use-place";
import { useVault } from "@/components/vault/vault-provider";
import { dayLabel, useClock } from "@/components/vault/when";
import { cn } from "@/lib/utils";
import { dayOf, taskCategoryOf, taskTitle, type Task } from "@/lib/vault/tasks";

/** Long enough to see the check, short enough to not wait for it */
const FINISH_DELAY = 350;

/**
 * Rows with straight columns. Each draws its own part of the frame, so it can slide on its own.
 * `again` = tasks shown on a later day than their own: they can be opened, not checked off.
 */
export function TaskList({ tasks, hideDay = false, again }: { tasks: Task[]; hideDay?: boolean; again?: ReadonlySet<string> }) {
  return (
    <ul className="@container">
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} hideDay={hideDay} again={again?.has(task.id)} />
      ))}
    </ul>
  );
}

const columns = "@2xl:grid-cols-[minmax(0,1fr)_9rem_12rem]";

function TaskRow({ task, hideDay, again = false }: { task: Task; hideDay: boolean; again?: boolean }) {
  const { data, commit } = useVault();
  const { today } = useClock();
  const { finish, reopen } = useTaskActions();
  const [finishing, setFinishing] = useState(false);
  /** What still has to be saved after the check was shown */
  const waiting = useRef<{ run: () => void; timer: ReturnType<typeof setTimeout> } | null>(null);

  // Leaving the page or putting the tab away doesn't wait.
  useEffect(() => {
    const now = () => {
      if (!waiting.current) return;
      clearTimeout(waiting.current.timer);
      const { run } = waiting.current;
      waiting.current = null;
      run();
    };
    const onHide = () => document.visibilityState === "hidden" && now();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      now();
    };
  }, []);

  const done = task.doneAt !== null || finishing;
  const category = taskCategoryOf(data, task);
  const name = taskTitle(task);

  const onCheck = (checked: boolean) => {
    if (task.doneAt !== null) return slideAlong(() => reopen(task));
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = null;
    setFinishing(checked);
    if (!checked) return;
    const timer = setTimeout(() => {
      waiting.current = null;
      slideAlong(() => {
        finish(task);
        // A repeating task can stay in the same list.
        setFinishing(false);
      });
    }, FINISH_DELAY);
    waiting.current = { run: () => finish(task), timer };
  };

  const when =
    task.doneAt !== null ? <span className="truncate">{dayLabel(dayOf(new Date(task.doneAt)), today)}</span> : <WhenLabel task={task} short={hideDay} />;
  const hasWhen = task.doneAt !== null || (task.date !== null && (!hideDay || task.time !== null || task.repeat !== null || typeof task.remind === "number"));

  return (
    <li data-slide className="relative flex items-start gap-3 border-x border-b bg-card py-2.5 pr-2 pl-3.5 first:rounded-t-xl first:border-t last:rounded-b-xl">
      {/* Covers the row, so a click anywhere opens the task. The buttons sit above it. */}
      <button
        type="button"
        onClick={() => openTask(task.id)}
        aria-label={`Open ${name}`}
        className="absolute inset-0 rounded-[inherit] outline-none hover:bg-foreground/[0.025] focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {again ? (
        <Repeat2 aria-label="Comes again" className="mt-1 size-5 shrink-0 p-0.5 text-muted-foreground" />
      ) : (
        <DoneBox checked={done} onCheckedChange={onCheck} aria-label={`Done: ${name}`} className="z-[1] mt-1" />
      )}
      <div className={cn("pointer-events-none grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-0.5 self-center @2xl:items-center", columns)}>
        <p className={cn("col-span-2 flex min-w-0 items-center gap-2 py-0.5 @2xl:col-span-1", done && "text-muted-foreground line-through")}>
          <span className="line-clamp-3 min-w-0 wrap-anywhere">{name}</span>
          {task.details.trim() && task.title.trim() && <TextAlignStart aria-label="Has details" className="size-3.5 shrink-0 text-muted-foreground" />}
        </p>
        {(category || hasWhen) && (
          <>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground @2xl:text-sm">{category && <CategoryLabel category={category} />}</p>
            <div className="flex min-w-0 text-xs text-muted-foreground @2xl:text-sm">{when}</div>
          </>
        )}
      </div>
      {again ? (
        // Keeps the columns straight.
        <span className="size-7 shrink-0" />
      ) : (
        <StarButton task={task} onChange={(important) => slideAlong(() => commit({ save: [{ ...task, important }] }))} className="z-[1]" />
      )}
    </li>
  );
}
