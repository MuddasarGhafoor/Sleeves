import { useEffect, useRef } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, { SlideInRight, SlideOutRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isEmptyTask, setWhen, taskCategoryOf, type Task } from "@/lib/vault/tasks";
import { CategoryLabel, pickTaskCategory, StarButton, useTaskActions, WhenLabel } from "~/tasks/parts";
import { pickWhen } from "~/tasks/when-sheet";
import { Button, IconButton, Line } from "~/ui/button";
import { useFocusSoon, type InputRef } from "~/ui/form";
import { Icon } from "~/ui/icon";
import { ArrowLeft, CalendarDays, Check, ChevronDown, CircleDashed, Trash2, Undo2 } from "~/ui/icons";
import { fontOf, MAX_SCALE, Text } from "~/ui/text";
import { useTheme } from "~/ui/theme";
import { markUsed } from "~/vault/auto-lock";
import { useBack } from "~/vault/back";
import { useMoveSpace } from "~/vault/door";
import { closeTask } from "~/vault/place";
import { useDraft } from "~/vault/use-draft";
import { useVault } from "~/vault/vault-provider";

/** Opens one task. Changes save by themselves; a task left empty is removed. Use `key={task.id}`. */
export function TaskEditor({ task }: { task: Task }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { data, commit } = useVault();
  const { draft, change, flush, forget } = useDraft(task);
  const { finish, reopen, remove } = useTaskActions();
  const moveSpace = useMoveSpace();
  const title = useRef<InputRef>(null);
  useFocusSoon(title, isEmptyTask(task));
  const category = taskCategoryOf(data, draft);
  const isDone = draft.doneAt !== null;
  const empty = isEmptyTask(draft);

  /** The latest, for menus that were opened before the last change */
  const now = useRef(draft);
  useEffect(() => {
    now.current = draft;
  }, [draft]);
  const edit = (part: (task: Task) => Task) => {
    markUsed();
    now.current = part(now.current);
    change(now.current);
  };

  /** For actions that save the task themselves and then close it. */
  const then = (action: () => void) => {
    forget();
    action();
    closeTask();
  };
  const close = () => {
    if (empty) return then(() => commit({ remove: data.tasks.some((saved) => saved.id === draft.id) ? [draft.id] : [] }));
    closeTask();
  };
  useBack(true, close);

  const field = { color: colors.text, padding: 0, outlineWidth: 0 } as const;
  return (
    <Animated.View
      entering={SlideInRight.duration(220)}
      exiting={SlideOutRight.duration(180)}
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.card, paddingTop: insets.top }}
    >
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={{ height: 56, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 8 }}>
          <IconButton icon={ArrowLeft} label="Back" iconSize={22} onPress={close} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Category: ${category?.name ?? "none"}`}
            onPress={() => pickTaskCategory(category?.id ?? null, (categoryId) => edit((current) => ({ ...current, categoryId })))}
            style={({ pressed }) => ({ flexShrink: 1, height: 40, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: pressed ? colors.press : "transparent" })}
          >
            {category ? (
              <CategoryLabel category={category} size="body" />
            ) : (
              <>
                <Icon icon={CircleDashed} size={17} color="mutedText" />
                <Text numberOfLines={1}>No category</Text>
              </>
            )}
            <Icon icon={ChevronDown} size={16} color="mutedText" />
          </Pressable>
          <View style={{ marginLeft: "auto" }}>
            <StarButton size={40} task={draft} onChange={(important) => edit((current) => ({ ...current, important }))} />
          </View>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, gap: 10, paddingHorizontal: 18, paddingVertical: 10 }}>
          <TextInput
            ref={title}
            value={draft.title}
            onChangeText={(text) => edit((current) => ({ ...current, title: text.replace(/\n/g, " ") }))}
            multiline
            submitBehavior="submit"
            returnKeyType="done"
            onSubmitEditing={close}
            maxLength={200}
            placeholder="What do you want to do?"
            placeholderTextColor={colors.mutedText}
            accessibilityLabel="Task"
            selectionColor={colors.brand}
            cursorColor={colors.brand}
            maxFontSizeMultiplier={MAX_SCALE}
            style={[fontOf("large", "medium"), { fontSize: 20, lineHeight: 28 }, field]}
          />
          <TextInput
            value={draft.details}
            onChangeText={(text) => edit((current) => ({ ...current, details: text }))}
            multiline
            maxLength={5000}
            placeholder="Details"
            placeholderTextColor={colors.mutedText}
            accessibilityLabel="Details"
            selectionColor={colors.brand}
            cursorColor={colors.brand}
            maxFontSizeMultiplier={MAX_SCALE}
            scrollEnabled={false}
            style={[fontOf("base"), { flexGrow: 1, minHeight: 120, textAlignVertical: "top" }, field]}
          />
        </ScrollView>
        <Line />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Date, time and repeat"
          onPress={() => pickWhen(now.current, (when) => edit((current) => setWhen(current, when)))}
          style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 18, backgroundColor: pressed ? colors.press : "transparent" })}
        >
          {draft.date ? (
            <WhenLabel task={draft} size="body" />
          ) : (
            <>
              <Icon icon={CalendarDays} size={18} color="mutedText" />
              <Text>Add a date</Text>
            </>
          )}
        </Pressable>
        <Line />
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 6, paddingBottom: insets.bottom + 6 }}>
          <IconButton icon={Trash2} label="Delete" disabled={empty} onPress={() => then(() => remove([draft]))} />
          <IconButton
            icon={moveSpace.icon}
            label={moveSpace.label}
            disabled={empty}
            onPress={() => {
              // Saved here first: the PIN screen can still be closed.
              flush();
              closeTask();
              moveSpace.run([draft]);
            }}
          />
          <Button look="ghost" icon={isDone ? Undo2 : Check} disabled={empty} onPress={() => then(() => (isDone ? reopen(draft) : finish(draft)))} style={{ marginLeft: "auto" }}>
            {isDone ? "Not done yet" : "Mark as done"}
          </Button>
        </View>
      </KeyboardAvoidingView>
    </Animated.View>
  );
}
