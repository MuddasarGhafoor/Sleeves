import { useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { categoriesIn, hasFilters, NO_FILTERS, sortedFolders, type Category, type Folder, type SearchFilters, type VaultData } from "@/lib/vault/model";
import { Button, IconButton } from "~/ui/button";
import { Field, type InputRef } from "~/ui/form";
import { Icon, PaintedIcon } from "~/ui/icon";
import { Bell, CircleCheck, CircleDashed, Folder as FolderIcon, Layers, Link2, ListChecks, NotebookText, Search, SlidersHorizontal, X, type LucideIcon } from "~/ui/icons";
import { present, Sheet, useLayer } from "~/ui/layers";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { ColorPicker, colorName, Swatch } from "~/vault/colors";
import { useVault } from "~/vault/vault-provider";

const KINDS = [
  ["text", "Notes", NotebookText],
  ["list", "Checklists", ListChecks],
  ["task", "Tasks", CircleCheck],
] as const;
const PARTS = [
  ["link", "A link", Link2],
  ["reminder", "A reminder", Bell],
] as const;

type FilterProps = { filters: SearchFilters; onFilters: (filters: SearchFilters) => void };

export function SearchField({ value, onChange, filters, onFilters }: FilterProps & { value: string; onChange: (value: string) => void }) {
  const colors = useColors();
  const input = useRef<InputRef>(null);
  const active = hasFilters(filters);
  return (
    <View style={{ flex: 1 }}>
      <Field
        ref={input}
        value={value}
        onChangeText={onChange}
        placeholder="Search"
        accessibilityLabel="Search notes and tasks"
        autoCorrect={false}
        autoComplete="off"
        importantForAutofill="no"
        returnKeyType="search"
        style={{ minHeight: 42, paddingLeft: 38, paddingRight: value ? 78 : 44 }}
      />
      <View pointerEvents="none" style={{ position: "absolute", left: 12, top: 0, bottom: 0, justifyContent: "center" }}>
        <Icon icon={Search} size={17} color="mutedText" />
      </View>
      <View style={{ position: "absolute", right: 4, top: 0, bottom: 0, flexDirection: "row", alignItems: "center", gap: 2 }}>
        {value !== "" && (
          <IconButton
            icon={X}
            label="Clear the search"
            size={34}
            iconSize={17}
            color="mutedText"
            onPress={() => {
              onChange("");
              input.current?.blur();
            }}
          />
        )}
        <IconButton
          icon={SlidersHorizontal}
          label={active ? "Filters, some are on" : "Filters"}
          size={34}
          iconSize={17}
          color={active ? "brandText" : "mutedText"}
          onPress={() => {
            input.current?.blur();
            present(<FilterSheet start={filters} onFilters={onFilters} />);
          }}
          style={active && { backgroundColor: colors.brandSoft }}
        />
      </View>
    </View>
  );
}

function FilterSheet({ start, onFilters }: { start: SearchFilters; onFilters: (filters: SearchFilters) => void }) {
  const { data } = useVault();
  const { close } = useLayer();
  const [filters, setFilters] = useState(start);
  const set = (part: Partial<SearchFilters>) => {
    const next = { ...filters, ...part };
    setFilters(next);
    onFilters(next);
  };
  const places = [...sortedFolders(data).flatMap((folder) => [folder, ...categoriesIn(data, folder.id)]), ...categoriesIn(data, null)];
  return (
    <Sheet title="Filters">
      <View style={{ gap: 18, paddingHorizontal: 20, paddingTop: 4 }}>
        <Group label="Show">
          {KINDS.map(([kind, label, icon]) => (
            <Toggle key={kind} icon={<Icon icon={icon} size={15} />} on={filters.kind === kind} onPress={() => set({ kind: filters.kind === kind ? null : kind })}>
              {label}
            </Toggle>
          ))}
        </Group>
        <Group label="With">
          {PARTS.map(([part, label, icon]) => (
            <Toggle key={part} icon={<Icon icon={icon} size={15} />} on={filters[part]} onPress={() => set({ [part]: !filters[part] })}>
              {label}
            </Toggle>
          ))}
        </Group>
        {/* Tasks have no color and other categories. */}
        {filters.kind !== "task" && (
          <>
            <View style={{ gap: 6 }}>
              <Text size="small" color="mutedText">
                Color
              </Text>
              <ColorPicker value={filters.color} onChange={(color) => set({ color: filters.color === color ? null : color })} />
            </View>
            {places.length > 0 && (
              <Group label="Folder or category">
                {places.map((place) => (
                  <Toggle key={place.id} icon={<PlaceIcon place={place} />} on={filters.place === place.id} onPress={() => set({ place: filters.place === place.id ? null : place.id })}>
                    {place.name}
                  </Toggle>
                ))}
              </Group>
            )}
          </>
        )}
        <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
          <Button look="outline" disabled={!hasFilters(filters)} onPress={() => set(NO_FILTERS)} style={{ flex: 1 }}>
            Clear
          </Button>
          <Button onPress={close} style={{ flex: 1 }}>
            Done
          </Button>
        </View>
      </View>
    </Sheet>
  );
}

const placeOf = (data: VaultData, id: string | null) => (id ? [...data.folders, ...data.categories].find((place) => place.id === id) : undefined);
const PlaceIcon = ({ place }: { place: Folder | Category }) => <PaintedIcon icon={place.type === "folder" ? FolderIcon : Layers} color={place.color} size={15} />;

const Group = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View style={{ gap: 8 }}>
    <Text size="small" color="mutedText">
      {label}
    </Text>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>
  </View>
);

function Toggle({ icon, on, onPress, children }: { icon: React.ReactNode; on: boolean; onPress: () => void; children: string }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="togglebutton"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={{ height: 36, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 13, borderRadius: 18, borderWidth: 1, borderColor: on ? colors.brand : colors.input, backgroundColor: on ? colors.brandSoft : "transparent" }}
    >
      {icon}
      <Text numberOfLines={1} style={{ flexShrink: 1 }}>
        {children}
      </Text>
    </Pressable>
  );
}

/** What is filtered on, above the results. A tap takes one away. */
export function FilterChips({ filters, onFilters }: FilterProps) {
  const colors = useColors();
  const { data } = useVault();
  if (!hasFilters(filters)) return null;
  const kind = KINDS.find(([name]) => name === filters.kind);
  const place = placeOf(data, filters.place);
  const chip = (label: string, icon: React.ReactNode, off: Partial<SearchFilters>) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={`Remove the filter ${label}`}
      onPress={() => onFilters({ ...filters, ...off })}
      style={{ height: 34, maxWidth: 220, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 12, paddingRight: 9, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}
    >
      {icon}
      <Text numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Icon icon={X} size={14} color="mutedText" />
    </Pressable>
  );
  const icon = (shape: LucideIcon) => <Icon icon={shape} size={15} color="mutedText" />;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -16, marginBottom: 16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, alignItems: "center" }}>
      {kind && chip(kind[1], icon(kind[2]), { kind: null })}
      {PARTS.map(([part, label, shape]) => filters[part] && chip(label, icon(shape), { [part]: false }))}
      {filters.color && chip(colorName(filters.color), filters.color === "none" ? icon(CircleDashed) : <Swatch color={filters.color} look="dot" size={12} />, { color: null })}
      {place && chip(place.name, <PlaceIcon place={place} />, { place: null })}
      <Button look="quiet" height="small" onPress={() => onFilters(NO_FILTERS)}>
        Clear
      </Button>
    </ScrollView>
  );
}
