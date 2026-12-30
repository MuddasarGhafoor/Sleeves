import { Pressable, useWindowDimensions, View } from "react-native";
import { categoriesIn, notesIn, sortedFolders, type Category, type Folder } from "@/lib/vault/model";
import { IconButton } from "~/ui/button";
import { Icon, PaintedIcon } from "~/ui/icon";
import { ArrowLeft, Ellipsis, EyeOff, Folder as FolderIcon, Layers } from "~/ui/icons";
import { Message } from "~/ui/page";
import { Text } from "~/ui/text";
import { useColors } from "~/ui/theme";
import { goTo, goUp, listOf } from "~/vault/place";
import { openPlaceMenu } from "~/vault/place-menus";
import { useVault } from "~/vault/vault-provider";

const count = (number: number, one: string, many: string) => `${number} ${number === 1 ? one : many}`;

/** Folder and category pages: the way back, and where you are. */
export function PlaceHeader({ place }: { place: Folder | Category }) {
  const { data } = useVault();
  const parent = place.type === "category" ? data.folders.find((folder) => folder.id === place.folderId) : undefined;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: -10, marginTop: -6, marginBottom: 12 }}>
      <IconButton icon={ArrowLeft} label="Back" iconSize={21} onPress={() => goUp(parent ? { name: "folder", id: parent.id } : listOf(place.type))} />
      <PaintedIcon icon={place.type === "folder" ? FolderIcon : Layers} color={place.color} size={18} />
      <Text size="base" weight="medium" numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1, marginLeft: 4 }}>
        {place.name}
      </Text>
      <IconButton icon={Ellipsis} label={`Options for ${place.name}`} size={36} iconSize={18} color="mutedText" onPress={() => openPlaceMenu(place, { name: place.type, id: place.id })} />
    </View>
  );
}

export function FoldersPage() {
  const { data } = useVault();
  return <PlaceCards list={sortedFolders(data)} empty="No folders yet. Use the plus button to add one, such as Links." />;
}

/** The categories of one folder, or the ones without a folder. */
export function CategoriesPage({ folder }: { folder: Folder | null }) {
  const { data } = useVault();
  return (
    <PlaceCards
      list={categoriesIn(data, folder?.id ?? null)}
      empty={folder ? "No categories yet. Use the plus button to add one." : "No categories yet. Use the plus button to add one, such as Introductions."}
    />
  );
}

function PlaceCards({ list, empty }: { list: (Folder | Category)[]; empty: string }) {
  const colors = useColors();
  const { data } = useVault();
  const { width } = useWindowDimensions();
  if (list.length === 0) return <Message>{empty}</Message>;
  const columns = width < 340 ? 1 : Math.max(2, Math.floor(width / 240));
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -6, rowGap: 12 }}>
      {list.map((place) => (
        <View key={place.id} style={{ width: `${100 / columns}%`, paddingHorizontal: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${place.name}`}
            onPress={() => goTo({ name: place.type, id: place.id })}
            onLongPress={() => openPlaceMenu(place, { name: place.type === "folder" ? "folders" : "categories" })}
            style={({ pressed }) => ({ minHeight: 72, flexDirection: "row", alignItems: "center", gap: 11, paddingLeft: 14, paddingRight: 4, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.accent : colors.card })}
          >
            <PaintedIcon icon={place.type === "folder" ? FolderIcon : Layers} color={place.color} size={21} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                <Text weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {place.name}
                </Text>
                {place.hidden && (
                  <View accessibilityLabel="Not shown in Notes">
                    <Icon icon={EyeOff} size={14} color="mutedText" />
                  </View>
                )}
              </View>
              <Text size="small" color="mutedText" numberOfLines={1}>
                {place.type === "folder"
                  ? count(categoriesIn(data, place.id).length, "category", "categories")
                  : count(notesIn(data, { name: "category", id: place.id }).length, "note", "notes")}
              </Text>
            </View>
            <IconButton icon={Ellipsis} label={`Options for ${place.name}`} size={34} iconSize={17} color="mutedText" onPress={() => openPlaceMenu(place, { name: place.type === "folder" ? "folders" : "categories" })} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
