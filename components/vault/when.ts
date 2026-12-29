"use client";

import { useMemo, useSyncExternalStore } from "react";
import { addDays, addMonths, dateOf, dayOf, timeOf, type Repeat } from "@/lib/vault/tasks";

/** The words of the app are English; the order of a date and the clock follow the device. */
const locale = () => (navigator.language.startsWith("en") ? navigator.language : "en");
const format = (options: Intl.DateTimeFormatOptions, date: Date) => new Intl.DateTimeFormat(locale(), options).format(date);

const now = () => {
  const date = new Date();
  return `${dayOf(date)} ${timeOf(date)}`;
};
function everyMinute(onChange: () => void) {
  const timer = setInterval(onChange, 5000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** Today and the time on this device, also when the app stays open past midnight. */
export function useClock() {
  const moment = useSyncExternalStore(everyMinute, now, now);
  return useMemo(() => {
    const [today, time] = moment.split(" ");
    return { today, time };
  }, [moment]);
}

/** "Tomorrow", "Mon, 28 Dec", "2 Jan", and with the year if it's far away. */
export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  const near = day > today && day < addDays(today, 7);
  const far = day > addDays(today, 300) || day < addDays(today, -300);
  return format({ day: "numeric", month: "short", weekday: near ? "short" : undefined, year: far ? "numeric" : undefined }, dateOf(day));
}
export const fullDay = (day: string) => format({ dateStyle: "full" }, dateOf(day));
export const monthLabel = (day: string) => format({ month: "long", year: "numeric" }, dateOf(day));
export const timeLabel = (time: string) => format({ timeStyle: "short" }, dateOf("2026-01-01", time));
/** "3:00 – 4:00 PM", or only the start */
export const timesLabel = (time: string, endTime?: string | null) =>
  endTime
    ? new Intl.DateTimeFormat(locale(), { timeStyle: "short" }).formatRange(dateOf("2026-01-01", time), dateOf("2026-01-01", endTime))
    : timeLabel(time);
/** The days a calendar shows for the month of `day`, in whole weeks */
export function monthDays(day: string, weeks?: number): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const before = (dateOf(first).getDay() - firstWeekday() + 7) % 7;
  const length = Number(addDays(addMonths(first, 1), -1).slice(8));
  return Array.from({ length: (weeks ?? Math.ceil((before + length) / 7)) * 7 }, (_, index) => addDays(first, index - before));
}
export const REPEATS: Record<Repeat, string> = { day: "Every day", week: "Every week", month: "Every month" };

/** AM and PM, or 24 hours */
export const usesHalfDays = () => new Intl.DateTimeFormat(locale(), { timeStyle: "short" }).resolvedOptions().hour12 ?? false;

/** 0 = Sunday, 1 = Monday */
export function firstWeekday(): number {
  type WeekInfo = { firstDay: number };
  const place = new Intl.Locale(locale()) as Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo };
  return ((place.getWeekInfo?.() ?? place.weekInfo)?.firstDay ?? 1) % 7;
}
/** From the first day of the week, for above a calendar */
export const weekdays = () =>
  // 4 January 2026 was a Sunday.
  Array.from({ length: 7 }, (_, index) => {
    const date = dateOf(addDays("2026-01-04", firstWeekday() + index));
    return { short: format({ weekday: "short" }, date).slice(0, 2), long: format({ weekday: "long" }, date) };
  });
