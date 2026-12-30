import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { dayOf, taskCategoryOf, taskTitle, type Task } from "@/lib/vault/tasks";
import { CategoryLabel, DoneBox, StarButton, useTaskActions, WhenLabel } from "~/tasks/parts";
import { Icon } from "~/ui/icon";
import { Repeat2, TextAlignStart } from "~/ui/icons";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { openTask } from "~/vault/place";
import { useVault } from "~/vault/vault-provider";
import { dayLabel, useClock } from "~/vault/when";

/** Long enough to see the check, short enough to not wait for it */
const FINISH_DELAY = 350;

/** `again` = tasks shown on a later day than their own: they can be opened, not checked off. */
export function TaskList({ tasks, hideDay = false, again }: { tasks: Task[]; hideDay?: boolean; again?: ReadonlySet<string> }) {
  return (
    <View>
      {tasks.map((task, index) => (
        <Animated.View key={task.id} layout={LinearTransition.duration(200)} entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}>
          <TaskRow task={task} hideDay={hideDay} again={again?.has(task.id) ?? false} first={index === 0} last={index === tasks.length - 1} />
        </Animated.View>
      ))}
    </View>
  );
}

function TaskRow({ task, hideDay, again, first, last }: { task: Task; hideDay: boolean; again: boolean; first: boolean; last: boolean }) {
  const colors = useColors();
  const { data, commit } = useVault();
  const { today } = useClock();
  const { finish, reopen } = useTaskActions();
  const [finishing, setFinishing] = useState(false);
  /** What still has to be saved after the check was shown */
  const waiting = useRef<{ run: () => void; timer: ReturnType<typeof setTimeout> } | null>(null);

  // Leaving the page or putting the app away doesn't wait.
  useEffect(() => {
    const now = () => {
      if (!waiting.current) return;
      clearTimeout(waiting.current.timer);
      const { run } = waiting.current;
      waiting.current = null;
      run();
    };
    const app = AppState.addEventListener("change", (state) => state !== "active" && now());
    return () => {
      app.remove();
      now();
    };
  }, []);

  const done = task.doneAt !== null || finishing;
  const category = taskCategoryOf(data, task);
  const name = taskTitle(task);

  const onCheck = (checked: boolean) => {
    if (task.doneAt !== null) return reopen(task);
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = null;
    setFinishing(checked);
    if (!checked) return;
    const timer = setTimeout(() => {
      waiting.current = null;
      finish(task);
      // A repeating task can stay in the same list.
      setFinishing(false);
    }, FINISH_DELAY);
    waiting.current = { run: () => finish(task), timer };
  };
  const hasWhen = task.doneAt !== null || (task.date !== null && (!hideDay || task.time !== null || task.repeat !== null || typeof task.remind === "number"));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${name}`}
      onPress={() => openTask(task.id)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 12,
        paddingVertical: 11,
        paddingLeft: 14,
        paddingRight: 6,
        borderColor: colors.border,
        borderWidth: 1,
        borderTopWidth: first ? 1 : 0,
        borderTopLeftRadius: first ? 14 : 0,
        borderTopRightRadius: first ? 14 : 0,
        borderBottomLeftRadius: last ? 14 : 0,
        borderBottomRightRadius: last ? 14 : 0,
        backgroundColor: pressed ? colors.accent : colors.card,
      })}
    >
      <View style={{ marginTop: 5 }}>
        {again ? (
          <View accessibilityLabel="Comes again" style={{ width: 22, alignItems: "center" }}>
            <Icon icon={Repeat2} size={17} color="mutedText" />
          </View>
        ) : (
          <DoneBox checked={done} onChange={onCheck} label={`Done: ${name}`} />
        )}
      </View>
      <View style={{ flex: 1, minHeight: 32, justifyContent: "center", gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Text size="base" numberOfLines={3} color={done ? "mutedText" : "text"} style={[{ flexShrink: 1 }, done && { textDecorationLine: "line-through" }]}>
            {name}
          </Text>
          {task.details.trim() !== "" && task.title.trim() !== "" && (
            <View accessibilityLabel="Has details">
              <Icon icon={TextAlignStart} size={14} color="mutedText" />
            </View>
          )}
        </View>
        {(category || hasWhen) && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 2 }}>
            {category && <CategoryLabel category={category} />}
            {task.doneAt !== null ? (
              <Text size="small" color="mutedText">
                {dayLabel(dayOf(new Date(task.doneAt)), today)}
              </Text>
            ) : (
              <WhenLabel task={task} short={hideDay} />
            )}
          </View>
        )}
      </View>
      {!again && <StarButton task={task} onChange={(important) => commit({ save: [{ ...task, important }] })} />}
    </Pressable>
  );
}
