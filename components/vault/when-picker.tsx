"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, ChevronLeft, ChevronRight, Clock, Repeat2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { dotProps } from "@/components/vault/colors";
import { useReminderDevice } from "@/components/vault/reminders";
import { fullDay, monthDays, monthLabel, REPEATS, timeLabel, useClock, usesHalfDays, weekdays } from "@/components/vault/when";
import { cn } from "@/lib/utils";
import type { Note, PlaceColor } from "@/lib/vault/model";
import { BEFORE, MORNING, noteReminder, taskReminder } from "@/lib/vault/reminders";
import { addDays, addMinutes, addMonths, dateOf, lengthOf, setTime, type Repeat, type When } from "@/lib/vault/tasks";

/** The next full hour today, or 9 in the morning */
const firstTime = (day: string, today: string, time: string) =>
  day === today && time < "23:00" ? `${String(Number(time.slice(0, 2)) + 1).padStart(2, "0")}:00` : "09:00";

/** A button that opens the day, time, repeating and reminder of a task. `children` is what the button shows. */
export function WhenPicker({
  value,
  onChange,
  align = "start",
  trigger,
  children,
}: {
  value: When;
  onChange: (when: When) => void;
  align?: "start" | "end";
  trigger: React.ReactElement;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { today, time } = useClock();
  const change = (part: Partial<When>) => {
    const next = { ...value, ...part };
    onChange(next.date ? next : { date: null, time: null, repeat: null });
  };
  const device = useReminderDevice();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent align={align} className="max-h-(--available-height) w-76 gap-0 overflow-y-auto p-3">
        <QuickDays value={value.date} today={today} onPick={(date) => change({ date })} />
        <Calendar value={value.date} today={today} onPick={(date) => change({ date })} />

        <div className="mt-3 grid gap-2 border-t pt-3">
          <div className="flex h-8 items-center gap-2">
            <Clock className="size-4 text-muted-foreground" />
            <span className="mr-auto">Time</span>
            {value.date && value.time ? (
              <>
                <TimeSelects value={value.time} onChange={(next) => change(setTime(value, next))} />
                <Button variant="ghost" size="icon-sm" onClick={() => change(setTime(value, null))} aria-label="Remove the time" title="Remove the time" className="-mr-1 text-muted-foreground">
                  <X />
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  const date = value.date ?? today;
                  change({ date, time: firstTime(date, today, time) });
                }}
              >
                Add a time
              </Button>
            )}
          </div>
          {value.date && value.time && (
            <div className="flex h-8 items-center gap-2">
              <span className="mr-auto pl-6">Until</span>
              <Pick
                label="Until"
                value={value.endTime ?? "none"}
                options={[["none", "No end"], ...ends(value.time)]}
                onPick={(next) => change({ endTime: next === "none" ? null : next })}
              />
            </div>
          )}
          <div className="flex h-8 items-center gap-2">
            <Repeat2 className="size-4 text-muted-foreground" />
            <span className="mr-auto">Repeat</span>
            <Pick
              label="Repeat"
              value={value.repeat ?? "never"}
              options={[["never", "Never"], ...Object.entries(REPEATS)]}
              onPick={(next) => change({ date: value.date ?? today, repeat: next === "never" ? null : (next as Repeat) })}
            />
          </div>
          <div className="flex h-8 items-center gap-2">
            <Bell className="size-4 text-muted-foreground" />
            <span className="mr-auto">Remind me</span>
            <Pick
              label="Remind me"
              value={String(value.remind ?? "never")}
              options={[["never", "Don't remind me"], ...BEFORE.filter((before) => value.time || before % 1440 === 0).map((before) => [String(before), beforeLabel(before, value.time)] as const)]}
              onPick={(next) => {
                change({ date: value.date ?? today, remind: next === "never" ? null : Number(next) });
                // Browsers only let us ask right after a click.
                if (next !== "never" && device.status === "ask") void device.turnOn();
              }}
            />
          </div>
          <ReminderHint at={taskReminder(value)} />
        </div>

        <div className="mt-3 flex justify-between border-t pt-3">
          <Button variant="ghost" disabled={!value.date} onClick={() => change({ date: null })} className="-ml-1 text-muted-foreground">
            Remove date
          </Button>
          <Button onClick={() => setOpen(false)}>Done</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

const beforeLabel = (before: number, time: string | null) => {
  if (!time) return before === 0 ? `That day, ${timeLabel(MORNING)}` : `The day before, ${timeLabel(MORNING)}`;
  return before === 0 ? "At the time" : before < 60 ? `${before} minutes before` : before === 60 ? "1 hour before" : "1 day before";
};

/** Every end that is still the same day: by the quarter in the first hour, then by the half. */
function ends(time: string): [string, string][] {
  const list: [string, string][] = [];
  for (let length = 15; ; length += length < 60 ? 15 : 30) {
    const end = addMinutes(time, length);
    if (!end) return list;
    const hours = lengthOf(time, end) / 60;
    list.push([end, `${timeLabel(end)} (${hours < 1 ? `${length} min` : hours === 1 ? "1 hour" : `${hours} hours`})`]);
  }
}

/** What stands in the way of a reminder, if anything */
function ReminderHint({ at }: { at: number | null }) {
  const device = useReminderDevice();
  useClock();
  if (at === null) return null;
  const text =
    // eslint-disable-next-line react-hooks/purity -- useClock draws this again when time passes.
    at <= Date.now()
      ? "That moment has already passed, so no reminder comes."
      : device.status === "blocked"
        ? "This browser blocks our notifications. Allow them in its settings for this site."
        : device.status === "install"
          ? "On an iPhone, first add the app to your home screen and open it from there."
          : device.status === "none"
            ? "This browser can't show notifications. Your other devices still can."
            : null;
  if (text) return <p className="text-xs text-muted-foreground">{text}</p>;
  if (device.status !== "ask") return null;
  return (
    <Button variant="outline" onClick={device.turnOn} className="w-full">
      Turn on for this device
    </Button>
  );
}

function QuickDays({ value, today, onPick }: { value: string | null; today: string; onPick: (day: string) => void }) {
  const quick = [
    ["Today", today],
    ["Tomorrow", addDays(today, 1)],
    ["Next week", addDays(today, (8 - dateOf(today).getDay()) % 7 || 7)],
  ];
  return (
    <div className="mb-3 grid grid-cols-3 gap-1.5">
      {quick.map(([label, day]) => (
        <Button key={label} variant={value === day ? "secondary" : "outline"} aria-pressed={value === day} onClick={() => onPick(day)} className="px-1">
          {label}
        </Button>
      ))}
    </div>
  );
}

/** For notes: only the day and time of a reminder. */
export function ReminderPicker({
  value,
  onChange,
  align = "end",
  trigger,
  children,
}: {
  value: NonNullable<Note["reminder"]> | null;
  onChange: (reminder: NonNullable<Note["reminder"]> | null) => void;
  align?: "start" | "end";
  trigger: React.ReactElement;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { today, time } = useClock();
  const device = useReminderDevice();
  const pick = (date: string) => {
    onChange({ date, time: value?.time ?? firstTime(date, today, time) });
    if (device.status === "ask") void device.turnOn();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverContent align={align} className="max-h-(--available-height) w-76 gap-0 overflow-y-auto p-3">
        <QuickDays value={value?.date ?? null} today={today} onPick={pick} />
        <Calendar value={value?.date ?? null} today={today} onPick={pick} />
        {value && (
          <div className="mt-3 grid gap-2 border-t pt-3">
            <div className="flex h-8 items-center gap-2">
              <Clock className="size-4 text-muted-foreground" />
              <span className="mr-auto">Time</span>
              <TimeSelects value={value.time} onChange={(next) => onChange({ ...value, time: next })} />
            </div>
            <ReminderHint at={noteReminder({ reminder: value })} />
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false);
                onChange(null);
              }}
              className="justify-self-start text-muted-foreground"
            >
              <BellOff /> Remove the reminder
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** One month. Arrow keys move by day and week, Page Up and Page Down by month. */
export function Calendar({
  value,
  today,
  onPick,
  dots,
}: {
  value: string | null;
  today: string;
  onPick: (day: string) => void;
  /** The colors of what happens on a day. Also makes the days bigger. */
  dots?: (day: string) => PlaceColor[];
}) {
  /** The day the keyboard is on; its month is shown */
  const [current, setCurrent] = useState(value ?? today);
  const [shownFor, setShownFor] = useState(value);
  const grid = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  // Picked with one of the buttons above: show that month.
  if (shownFor !== value) {
    setShownFor(value);
    if (value) setCurrent(value);
  }
  useEffect(() => {
    if (moveFocus.current) grid.current?.querySelector<HTMLElement>(`[data-day="${current}"]`)?.focus();
    moveFocus.current = false;
  }, [current]);

  const month = current.slice(0, 7);
  const first = `${month}-01`;
  // Always six weeks, so nothing below moves.
  const days = monthDays(first, 6);
  const toMonth = (step: number) => setCurrent(addMonths(first, step));

  const onKeyDown = (event: React.KeyboardEvent) => {
    const steps: Record<string, () => string> = {
      ArrowLeft: () => addDays(current, -1),
      ArrowRight: () => addDays(current, 1),
      ArrowUp: () => addDays(current, -7),
      ArrowDown: () => addDays(current, 7),
      PageUp: () => addMonths(current, -1),
      PageDown: () => addMonths(current, 1),
    };
    const next = steps[event.key]?.();
    if (!next) return;
    event.preventDefault();
    moveFocus.current = true;
    setCurrent(next);
  };

  return (
    <div>
      <div className="mb-1 flex items-center">
        <p aria-live="polite" className="mr-auto pl-2 font-medium">
          {monthLabel(first)}
        </p>
        <Button variant="ghost" size="icon" onClick={() => toMonth(-1)} aria-label="Month before">
          <ChevronLeft />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => toMonth(1)} aria-label="Next month">
          <ChevronRight />
        </Button>
      </div>
      <div aria-hidden className="grid grid-cols-7 text-center text-xs text-muted-foreground">
        {weekdays().map((weekday) => (
          <span key={weekday.long} className="py-1">
            {weekday.short}
          </span>
        ))}
      </div>
      <div ref={grid} onKeyDown={onKeyDown} className="grid grid-cols-7 justify-items-center">
        {days.map((day) => (
          <button
            key={day}
            type="button"
            data-day={day}
            tabIndex={day === current ? 0 : -1}
            aria-label={fullDay(day)}
            aria-pressed={day === value}
            aria-current={day === today ? "date" : undefined}
            onClick={() => onPick(day)}
            className={cn(
              "relative flex size-9 items-center justify-center rounded-full tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
              dots && "size-11 pb-1 text-base",
              !day.startsWith(month) && "text-muted-foreground/60",
              day === today && "font-semibold text-brand dark:text-[#b9b2ff]",
              day === value && "bg-brand font-medium text-white hover:bg-brand dark:text-white",
            )}
          >
            {Number(day.slice(8))}
            {dots && (
              <span className="absolute inset-x-0 bottom-1 flex justify-center gap-0.5">
                {dots(day).slice(0, 3).map((color, index) => (
                  <span key={index} {...dotProps(color)} className={cn("size-1 rounded-full", day === value ? "bg-white" : "bg-dot")} />
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function TimeSelects({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const [hour, minute] = value.split(":").map(Number);
  const halves = usesHalfDays();
  const two = (part: number) => String(part).padStart(2, "0");
  const set = (nextHour: number, nextMinute = minute) => onChange(`${two(nextHour)}:${two(nextMinute)}`);
  const afternoon = hour >= 12;
  const hours = halves
    ? Array.from({ length: 12 }, (_, index) => [index + (afternoon ? 12 : 0), String(index || 12)] as const)
    : Array.from({ length: 24 }, (_, index) => [index, two(index)] as const);

  return (
    <span className="flex items-center gap-1">
      <Pick label="Hour" value={String(hour)} options={hours.map(([number, label]) => [String(number), label])} onPick={(next) => set(Number(next))} />
      :
      <Pick
        label="Minutes"
        value={String(minute)}
        options={Array.from({ length: 12 }, (_, index) => [String(index * 5), two(index * 5)])}
        onPick={(next) => set(hour, Number(next))}
      />
      {halves && (
        <Button variant="outline" onClick={() => set((hour + 12) % 24)} aria-label={afternoon ? "Afternoon. Change to morning" : "Morning. Change to afternoon"} className="w-10 px-0">
          {afternoon ? "PM" : "AM"}
        </Button>
      )}
    </span>
  );
}

function Pick({ label, value, options, onPick }: { label: string; value: string; options: (readonly [string, string])[]; onPick: (value: string) => void }) {
  return (
    <Select value={value} onValueChange={(next) => next !== null && onPick(next)}>
      <SelectTrigger aria-label={label} className="tabular-nums">
        {options.find(([option]) => option === value)?.[1] ?? value}
      </SelectTrigger>
      <SelectContent align="end" className="max-h-60 w-max min-w-(--anchor-width) p-1">
        {options.map(([option, text]) => (
          <SelectItem key={option} value={option} className="tabular-nums">
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
