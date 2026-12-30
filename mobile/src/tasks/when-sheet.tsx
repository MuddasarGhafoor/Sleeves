import { useState } from "react";
import { Pressable, View } from "react-native";
import type { Note, PlaceColor } from "@/lib/vault/model";
import { BEFORE, MORNING, noteReminder, taskReminder } from "@/lib/vault/reminders";
import { addDays, addMinutes, addMonths, dateOf, lengthOf, setTime, type Repeat, type When } from "@/lib/vault/tasks";
import { turnOnReminders, useReminderStatus } from "~/reminders/use-reminders";
import { Button, IconButton, Line } from "~/ui/button";
import { Segments } from "~/ui/form";
import { Icon } from "~/ui/icon";
import { Bell, BellOff, ChevronLeft, ChevronRight, Clock, Repeat2, type LucideIcon } from "~/ui/icons";
import { present, Sheet, useLayer, useMenuPages } from "~/ui/layers";
import { Text } from "~/ui/text";
import { useTheme } from "~/ui/theme";
import { fullDay, monthDays, monthLabel, REPEATS, timeLabel, useClock, usesHalfDays, weekdays } from "~/vault/when";

/** The next full hour today, or 9 in the morning */
const firstTime = (day: string, today: string, time: string) =>
  day === today && time < "23:00" ? `${String(Number(time.slice(0, 2)) + 1).padStart(2, "0")}:00` : "09:00";

/** The day, time, repeating and reminder of a task. */
export const pickWhen = (value: When, onChange: (when: When) => void) => present(<WhenSheet start={value} onChange={onChange} />);

function WhenSheet({ start, onChange }: { start: When; onChange: (when: When) => void }) {
  const { close } = useLayer();
  const { today, time } = useClock();
  const { page, go, up } = useMenuPages<"day" | "time" | "until" | "repeat" | "remind">("day");
  const [value, setValue] = useState<When>({ date: start.date, time: start.time, endTime: start.endTime, remind: start.remind, repeat: start.repeat });
  const status = useReminderStatus();
  const change = (part: Partial<When>) => {
    const next = { ...value, ...part };
    const kept: When = next.date ? next : { date: null, time: null, repeat: null };
    setValue(kept);
    onChange(kept);
  };
  /** Picks and goes back to the calendar */
  const pick = (part: Partial<When>) => {
    change(part);
    up();
  };

  if (page === "time" && value.time) {
    return (
      <Sheet title="Time">
        <TimePicker value={value.time} onChange={(next) => change(setTime(value, next))} onDone={up} />
      </Sheet>
    );
  }
  if (page === "until" && value.time) {
    return (
      <Sheet title="Until">
        <Choice label="No end" checked={!value.endTime} onPress={() => pick({ endTime: null })} />
        {ends(value.time).map(([end, label]) => (
          <Choice key={end} label={label} checked={value.endTime === end} onPress={() => pick({ endTime: end })} />
        ))}
      </Sheet>
    );
  }
  if (page === "repeat") {
    return (
      <Sheet title="Repeat">
        <Choice label="Never" checked={!value.repeat} onPress={() => pick({ repeat: null })} />
        {Object.entries(REPEATS).map(([repeat, label]) => (
          <Choice key={repeat} label={label} checked={value.repeat === repeat} onPress={() => pick({ date: value.date ?? today, repeat: repeat as Repeat })} />
        ))}
      </Sheet>
    );
  }
  if (page === "remind") {
    return (
      <Sheet title="Remind me">
        <Choice label="Don't remind me" checked={typeof value.remind !== "number"} onPress={() => pick({ remind: null })} />
        {BEFORE.filter((before) => value.time || before % 1440 === 0).map((before) => (
          <Choice
            key={before}
            label={beforeLabel(before, value.time)}
            checked={value.remind === before}
            onPress={() => {
              pick({ date: value.date ?? today, remind: before });
              if (status === "ask") void turnOnReminders();
            }}
          />
        ))}
      </Sheet>
    );
  }
  return (
    <Sheet>
      <View style={{ paddingHorizontal: 16 }}>
        <QuickDays value={value.date} today={today} onPick={(date) => change({ date })} />
        <Calendar value={value.date} today={today} onPick={(date) => change({ date })} />
        <Line style={{ marginTop: 10, marginBottom: 4 }} />
        <Row
          icon={Clock}
          label="Time"
          value={value.time ? timeLabel(value.time) : "Add a time"}
          onPress={() => {
            const date = value.date ?? today;
            if (!value.time) change({ date, time: firstTime(date, today, time) });
            go("time");
          }}
          onRemove={value.time ? () => change(setTime(value, null)) : undefined}
        />
        {value.date && value.time && <Row label="Until" value={value.endTime ? timeLabel(value.endTime) : "No end"} onPress={() => go("until")} />}
        <Row icon={Repeat2} label="Repeat" value={value.repeat ? REPEATS[value.repeat] : "Never"} onPress={() => go("repeat")} />
        <Row icon={Bell} label="Remind me" value={typeof value.remind === "number" ? beforeLabel(value.remind, value.time) : "Don't remind me"} onPress={() => go("remind")} />
        <ReminderHint at={taskReminder(value)} />
        <Line style={{ marginTop: 6, marginBottom: 12 }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Button look="quiet" disabled={!value.date} onPress={() => change({ date: null })} style={{ marginLeft: -8 }}>
            Remove date
          </Button>
          <Button onPress={close}>Done</Button>
        </View>
      </View>
    </Sheet>
  );
}

/** For notes: only the day and time of a reminder. */
type NoteReminder = NonNullable<Note["reminder"]>;
export const pickReminder = (value: NoteReminder | null, onChange: (reminder: NoteReminder | null) => void) => present(<ReminderSheet start={value} onChange={onChange} />);

function ReminderSheet({ start, onChange }: { start: NoteReminder | null; onChange: (reminder: NoteReminder | null) => void }) {
  const { close } = useLayer();
  const { today, time } = useClock();
  const status = useReminderStatus();
  const { page, go, up } = useMenuPages<"day" | "time">("day");
  const [value, setValue] = useState(start);
  const change = (next: NoteReminder | null) => {
    setValue(next);
    onChange(next);
  };
  const pick = (date: string) => {
    change({ date, time: value?.time ?? firstTime(date, today, time) });
    if (status === "ask") void turnOnReminders();
  };

  if (page === "time" && value) {
    return (
      <Sheet title="Time">
        <TimePicker value={value.time} onChange={(next) => change({ ...value, time: next })} onDone={up} />
      </Sheet>
    );
  }
  return (
    <Sheet>
      <View style={{ paddingHorizontal: 16 }}>
        <QuickDays value={value?.date ?? null} today={today} onPick={pick} />
        <Calendar value={value?.date ?? null} today={today} onPick={pick} />
        <Line style={{ marginTop: 10, marginBottom: 4 }} />
        <Row icon={Clock} label="Time" value={value ? timeLabel(value.time) : "Pick a day first"} disabled={!value} onPress={() => go("time")} />
        <ReminderHint at={noteReminder({ reminder: value })} />
        <Line style={{ marginTop: 6, marginBottom: 12 }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Button
            look="quiet"
            icon={BellOff}
            disabled={!value}
            onPress={() => {
              close();
              onChange(null);
            }}
            style={{ marginLeft: -8 }}
          >
            Remove the reminder
          </Button>
          <Button onPress={close}>Done</Button>
        </View>
      </View>
    </Sheet>
  );
}

const Choice = ({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) => {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, backgroundColor: pressed ? colors.accent : "transparent" })}
    >
      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: checked ? 6 : 1.5, borderColor: checked ? colors.brand : colors.mutedText }} />
      <Text size="base">{label}</Text>
    </Pressable>
  );
};

function Row({ icon, label, value, disabled, onPress, onRemove }: { icon?: LucideIcon; label: string; value: string; disabled?: boolean; onPress: () => void; onRemove?: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 46 }}>
      <View style={{ width: 28 }}>{icon && <Icon icon={icon} size={18} color="mutedText" />}</View>
      <Text size="base" style={{ flex: 1 }}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        disabled={disabled}
        hitSlop={5}
        onPress={onPress}
        style={({ pressed }) => ({ height: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: colors.input, backgroundColor: pressed ? colors.accent : "transparent", opacity: disabled ? 0.5 : 1 })}
      >
        <Text>{value}</Text>
      </Pressable>
      {onRemove && (
        <Button look="quiet" height="small" onPress={onRemove} style={{ marginLeft: 4, marginRight: -8 }}>
          Remove
        </Button>
      )}
    </View>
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
  const status = useReminderStatus();
  const { today, time } = useClock();
  if (at === null) return null;
  if (at < dateOf(today, time).getTime() + 60_000) {
    return (
      <Text size="small" color="mutedText" style={{ paddingVertical: 6 }}>
        That moment has already passed, so no reminder comes.
      </Text>
    );
  }
  if (status === "on" || status === null) return null;
  return (
    <View style={{ gap: 8, paddingVertical: 6 }}>
      {status === "blocked" && (
        <Text size="small" color="mutedText">
          Notifications of this app are turned off on your phone.
        </Text>
      )}
      <Button look="outline" onPress={turnOnReminders}>
        {status === "blocked" ? "Open the settings" : "Turn on for this phone"}
      </Button>
    </View>
  );
}

function QuickDays({ value, today, onPick }: { value: string | null; today: string; onPick: (day: string) => void }) {
  const { colors } = useTheme();
  const quick = [
    ["Today", today],
    ["Tomorrow", addDays(today, 1)],
    ["Next week", addDays(today, (8 - dateOf(today).getDay()) % 7 || 7)],
  ];
  return (
    <View style={{ flexDirection: "row", gap: 6, marginTop: 6, marginBottom: 10 }}>
      {quick.map(([label, day]) => (
        <Button key={label} look="outline" onPress={() => onPick(day)} style={{ flex: 1, paddingHorizontal: 4, ...(value === day && { backgroundColor: colors.brandSoft, borderColor: colors.brand }) }}>
          {label}
        </Button>
      ))}
    </View>
  );
}

/** One month. With `dots`, the colors of what happens on a day. */
export function Calendar({ value, today, onPick, dots }: { value: string | null; today: string; onPick: (day: string) => void; dots?: (day: string) => PlaceColor[] }) {
  const { colors, dot } = useTheme();
  const [month, setMonth] = useState((value ?? today).slice(0, 7));
  const [shownFor, setShownFor] = useState(value);
  // Picked with one of the buttons above: show that month.
  if (shownFor !== value) {
    setShownFor(value);
    if (value) setMonth(value.slice(0, 7));
  }
  const first = `${month}-01`;
  const size = dots ? 44 : 38;
  const toMonth = (step: number) => setMonth(addMonths(first, step).slice(0, 7));

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 2 }}>
        <Text size="base" weight="medium" accessibilityLiveRegion="polite" style={{ flex: 1, paddingLeft: 10 }}>
          {monthLabel(first)}
        </Text>
        <IconButton icon={ChevronLeft} label="Month before" onPress={() => toMonth(-1)} />
        <IconButton icon={ChevronRight} label="Next month" onPress={() => toMonth(1)} />
      </View>
      <View importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row" }}>
        {weekdays().map(({ short, long }) => (
          <Text key={long} size="small" color="mutedText" center style={{ width: `${100 / 7}%`, paddingVertical: 4 }}>
            {short}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {/* Always six weeks, so nothing below moves. */}
        {monthDays(first, 6).map((day) => {
          const isPicked = day === value;
          return (
            <View key={day} style={{ width: `${100 / 7}%`, alignItems: "center" }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={fullDay(day)}
                accessibilityState={{ selected: isPicked }}
                onPress={() => onPick(day)}
                style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", paddingBottom: dots ? 4 : 0, backgroundColor: isPicked ? colors.brand : pressed ? colors.muted : "transparent" })}
              >
                <Text
                  size={dots ? "base" : "body"}
                  weight={day === today ? "semibold" : "regular"}
                  color={isPicked ? "#ffffff" : day === today ? "brandText" : day.startsWith(month) ? "text" : "mutedText"}
                  maxFontSizeMultiplier={1.15}
                  style={!day.startsWith(month) && !isPicked && { opacity: 0.6 }}
                >
                  {Number(day.slice(8))}
                </Text>
                {dots && (
                  <View style={{ position: "absolute", bottom: 6, flexDirection: "row", gap: 2 }}>
                    {dots(day)
                      .slice(0, 3)
                      .map((color, index) => (
                        <View key={index} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: isPicked ? "#ffffff" : (dot(color) ?? colors.mutedText) }} />
                      ))}
                  </View>
                )}
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Hours and minutes to tap, by five minutes */
function TimePicker({ value, onChange, onDone }: { value: string; onChange: (time: string) => void; onDone: () => void }) {
  const { colors } = useTheme();
  const [hour, minute] = value.split(":").map(Number);
  const halves = usesHalfDays();
  const two = (part: number) => String(part).padStart(2, "0");
  const set = (nextHour: number, nextMinute = minute) => onChange(`${two(nextHour)}:${two(nextMinute)}`);
  const afternoon = hour >= 12;
  const hours = halves
    ? Array.from({ length: 12 }, (_, index) => [index + (afternoon ? 12 : 0), String(index || 12)] as const)
    : Array.from({ length: 24 }, (_, index) => [index, two(index)] as const);
  const minutes = Array.from({ length: 12 }, (_, index) => [index * 5, two(index * 5)] as const);

  const grid = (label: string, options: (readonly [number, string])[], current: number, onPick: (value: number) => void) => (
    <View style={{ gap: 4 }}>
      <Text size="small" color="mutedText">
        {label}
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {options.map(([option, text]) => (
          <View key={option} style={{ width: `${100 / 6}%`, padding: 3 }}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: option === current }}
              onPress={() => onPick(option)}
              style={({ pressed }) => ({ height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: option === current ? colors.brand : pressed ? colors.accent : colors.muted })}
            >
              <Text size="base" weight={option === current ? "medium" : "regular"} color={option === current ? "#ffffff" : "text"}>
                {text}
              </Text>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <View style={{ gap: 14, paddingHorizontal: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text size="title" weight="semibold" accessibilityLiveRegion="polite">
          {timeLabel(value)}
        </Text>
        {halves && (
          <View style={{ width: 150 }}>
            <Segments
              label="Half of the day"
              value={afternoon ? "PM" : "AM"}
              options={[
                { value: "AM", label: "AM" },
                { value: "PM", label: "PM" },
              ]}
              onChange={(half) => (half === "PM") !== afternoon && set((hour + 12) % 24)}
            />
          </View>
        )}
      </View>
      {grid("Hour", hours, hour, (next) => set(next))}
      {grid("Minutes", minutes, minute, (next) => set(hour, next))}
      <Button onPress={onDone}>Done</Button>
    </View>
  );
}
