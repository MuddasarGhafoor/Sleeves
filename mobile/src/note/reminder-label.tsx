import { View } from "react-native";
import type { Note } from "@/lib/vault/model";
import { Icon } from "~/ui/icon";
import { Bell } from "~/ui/icons";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { dayLabel, timeLabel, useClock } from "~/vault/when";

/** Day and time of a note's reminder. Gray once it has been. */
export function ReminderLabel({ reminder }: { reminder: NonNullable<Note["reminder"]> }) {
  const colors = useColors();
  const { today, time } = useClock();
  const isOver = reminder.date < today || (reminder.date === today && reminder.time <= time);
  const color = isOver ? "mutedText" : "brandText";
  const [day, moment] = [dayLabel(reminder.date, today), timeLabel(reminder.time)];
  return (
    <View
      accessible
      accessibilityLabel={`${isOver ? "Reminded" : "Reminder"}: ${day}, ${moment}`}
      style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 28, maxWidth: "100%", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: colors.press }}
    >
      <Icon icon={Bell} size={14} color={color} />
      {/* On a narrow card the time goes to the next line, never cut off. */}
      <View style={{ flexShrink: 1, flexDirection: "row", flexWrap: "wrap", columnGap: 4 }}>
        <Text size="small" weight="medium" color={color}>
          {day},
        </Text>
        <Text size="small" weight="medium" color={color}>
          {moment}
        </Text>
      </View>
    </View>
  );
}
