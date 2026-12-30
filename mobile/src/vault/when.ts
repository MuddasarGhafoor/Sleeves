import { useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { getCalendars, getLocales } from "expo-localization";
import { addDays, addMonths, dateOf, dayOf, timeOf, type Repeat } from "@/lib/vault/tasks";

/**
 * Days and times in words, like components/vault/when.ts on the website. Written out here, because
 * phones know only part of what browsers can do with dates.
 */

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Places that write the month before the day */
const MONTH_FIRST = ["US", "PH", "CA", "FM", "MH", "PW"];

const monthFirst = () => MONTH_FIRST.includes(getLocales()[0]?.regionCode ?? "");
/** AM and PM, or 24 hours: as set on the phone */
export const usesHalfDays = () => !(getCalendars()[0]?.uses24hourClock ?? false);
/** 0 = Sunday, 1 = Monday */
export const firstWeekday = () => (getCalendars()[0]?.firstWeekday ?? 2) - 1;

const now = () => {
  const date = new Date();
  return `${dayOf(date)} ${timeOf(date)}`;
};
function everyMinute(onChange: () => void) {
  const timer = setInterval(onChange, 5000);
  const app = AppState.addEventListener("change", onChange);
  return () => {
    clearInterval(timer);
    app.remove();
  };
}

/** Today and the time on this phone, also when the app stays open past midnight. */
export function useClock() {
  const moment = useSyncExternalStore(everyMinute, now, now);
  return useMemo(() => {
    const [today, time] = moment.split(" ");
    return { today, time };
  }, [moment]);
}

const shortDay = (day: string, withYear: boolean) => {
  const date = dateOf(day);
  const [month, number] = [MONTHS[date.getMonth()].slice(0, 3), date.getDate()];
  return (monthFirst() ? `${month} ${number}` : `${number} ${month}`) + (withYear ? `${monthFirst() ? "," : ""} ${date.getFullYear()}` : "");
};

/** "Tomorrow", "Mon, 28 Dec", "2 Jan", and with the year if it's far away. */
export function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === addDays(today, 1)) return "Tomorrow";
  if (day === addDays(today, -1)) return "Yesterday";
  const near = day > today && day < addDays(today, 7);
  const far = day > addDays(today, 300) || day < addDays(today, -300);
  return (near ? `${DAYS[dateOf(day).getDay()].slice(0, 3)}, ` : "") + shortDay(day, far);
}
export function fullDay(day: string): string {
  const date = dateOf(day);
  const [month, number] = [MONTHS[date.getMonth()], date.getDate()];
  return monthFirst() ? `${DAYS[date.getDay()]}, ${month} ${number}, ${date.getFullYear()}` : `${DAYS[date.getDay()]}, ${number} ${month} ${date.getFullYear()}`;
}
export const monthLabel = (day: string) => `${MONTHS[dateOf(day).getMonth()]} ${day.slice(0, 4)}`;

export function timeLabel(time: string): string {
  if (!usesHalfDays()) return time;
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}${time.slice(2)} ${hour < 12 ? "AM" : "PM"}`;
}
/** "3:00 – 4:00 PM", or only the start */
export function timesLabel(time: string, endTime?: string | null): string {
  if (!endTime) return timeLabel(time);
  const [start, end] = [timeLabel(time), timeLabel(endTime)];
  return `${usesHalfDays() && start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start} – ${end}`;
}
/** When something was changed: "Today, 5:30 PM" */
export const momentLabel = (at: number, today: string) => `${dayLabel(dayOf(new Date(at)), today)}, ${timeLabel(timeOf(new Date(at)))}`;

/** The days a calendar shows for the month of `day`, in whole weeks */
export function monthDays(day: string, weeks?: number): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const before = (dateOf(first).getDay() - firstWeekday() + 7) % 7;
  const length = Number(addDays(addMonths(first, 1), -1).slice(8));
  return Array.from({ length: (weeks ?? Math.ceil((before + length) / 7)) * 7 }, (_, index) => addDays(first, index - before));
}
export const REPEATS: Record<Repeat, string> = { day: "Every day", week: "Every week", month: "Every month" };
/** From the first day of the week, for above a calendar */
export const weekdays = () => Array.from({ length: 7 }, (_, index) => DAYS[(firstWeekday() + index) % 7]).map((long) => ({ short: long.slice(0, 2), long }));
