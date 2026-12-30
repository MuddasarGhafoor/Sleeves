import { View } from "react-native";
import {
  categoriesIn,
  deleteCategory,
  deleteFolder,
  newId,
  sortedFolders,
  type Category,
  type Folder,
  type PlaceColor,
  type View as Place,
} from "@/lib/vault/model";
import { PAGE_COLORS } from "~/ui/icon";
import { CircleDashed, Eye, Folder as FolderIcon, FolderInput, Layers, Palette, Pencil, Pipette, Plus, Trash2 } from "~/ui/icons";
import { MenuItem, MenuLine, present, Sheet, useLayer, useMenuPages } from "~/ui/layers";
import { ColorPicker } from "~/vault/colors";
import { askColor, askConfirm, askName } from "~/vault/dialogs";
import { goTo, listOf, viewKey } from "~/vault/place";
import { useVault } from "~/vault/vault-provider";

type Commit = ReturnType<typeof useVault>["commit"];

const folderOf = (name: string, color: PlaceColor): Folder => ({ type: "folder", id: newId(), name, color, hidden: false, createdAt: Date.now() });
const categoryOf = (name: string, color: PlaceColor, folder: Folder | null): Category => ({
  type: "category",
  id: newId(),
  name,
  color,
  hidden: false,
  folderId: folder?.id ?? null,
  createdAt: Date.now(),
});

export const addFolder = (commit: Commit) =>
  askName({
    title: "New folder",
    placeholder: "Links",
    action: "Create folder",
    onSave: (name, color) => {
      const folder = folderOf(name, color);
      commit({ save: [folder] });
      goTo({ name: "folder", id: folder.id });
    },
  });

/** `stay` = in a folder you often make several, so the page doesn't change. */
export const addCategory = (commit: Commit, folder: Folder | null, stay: boolean) =>
  askName({
    title: folder ? `New category in ${folder.name}` : "New category",
    placeholder: folder ? "Tech" : "Introductions",
    action: "Create category",
    onSave: (name, color) => {
      const category = categoryOf(name, color, folder);
      commit({ save: [category] });
      if (!stay) goTo({ name: "category", id: category.id });
    },
  });

/** Everything that can be done to a folder or category. */
export const openPlaceMenu = (place: Folder | Category, current: Place) => present(<PlaceOptions id={place.id} name={place.name} current={current} />);

function PlaceOptions({ id, name, current }: { id: string; name: string; current: Place }) {
  const { data, commit } = useVault();
  const { close } = useLayer();
  const { page, go } = useMenuPages<"menu" | "color" | "folder">("menu");
  const place = [...data.folders, ...data.categories].find((item) => item.id === id);
  // Gone, on another device or just now: the menu is closing.
  if (!place) return <Sheet title={name}>{null}</Sheet>;

  const folders = sortedFolders(data);
  const parent = place.type === "category" ? folders.find((folder) => folder.id === place.folderId) : undefined;
  const otherFolders = folders.filter((folder) => folder.id !== parent?.id);
  const change = (part: Partial<Omit<Category, "type">>) => commit({ save: [{ ...place, ...part } as Folder | Category] });
  const isHere = viewKey(current) === `${place.type}:${place.id}`;

  const askDelete = () => {
    const leave = () => isHere && goTo(listOf(place.type));
    askConfirm(
      place.type === "folder"
        ? {
            title: `Delete the folder ${place.name}?`,
            text: "Its categories and notes stay. The categories will stand on their own.",
            action: "Delete folder",
            onConfirm: () => {
              commit(deleteFolder(data, place.id));
              leave();
            },
          }
        : {
            title: `Delete the category ${place.name}?`,
            text: "Its notes move to the trash, including archived ones. You can restore them for 30 days.",
            action: "Delete category",
            onConfirm: () => {
              commit(deleteCategory(data, place.id));
              leave();
            },
          },
    );
  };

  if (page === "color") {
    return (
      <Sheet title={`Color of ${place.name}`}>
        <View style={{ paddingHorizontal: 16 }}>
          <ColorPicker
            look="dot"
            value={place.color ?? "none"}
            onChange={(color) => {
              change({ color });
              close();
            }}
          />
        </View>
        <MenuItem icon={Pipette} label="Any color" onPress={() => askColor({ name: place.name, color: place.color ?? "none", onSave: (color) => change({ color }) })} />
      </Sheet>
    );
  }
  if (page === "folder") {
    return (
      <Sheet title="Move to folder">
        {otherFolders.map((folder) => (
          <MenuItem key={folder.id} icon={FolderIcon} paint={folder.color} label={folder.name} onPress={() => change({ folderId: folder.id })} />
        ))}
        {parent && <MenuItem icon={CircleDashed} label="No folder" onPress={() => change({ folderId: null })} />}
      </Sheet>
    );
  }
  return (
    <Sheet title={place.name}>
      {place.type === "folder" && <MenuItem icon={Plus} label="New category" onPress={() => addCategory(commit, place, isHere)} />}
      <MenuItem
        icon={Pencil}
        label="Rename"
        onPress={() =>
          askName({ title: `Rename ${place.type}`, placeholder: place.name, name: place.name, color: place.color, action: "Save", onSave: (next, color) => change({ name: next, color }) })
        }
      />
      <MenuItem icon={Palette} label="Color" more onPress={() => go("color")} />
      {place.type === "category" && folders.length > 0 && <MenuItem icon={FolderInput} label="Move to folder" more onPress={() => go("folder")} />}
      {/* A category in a folder that isn't shown isn't shown either. */}
      <MenuItem
        icon={Eye}
        label="Show in Notes"
        checked={!place.hidden && !parent?.hidden}
        disabled={parent?.hidden}
        detail={parent?.hidden ? `The folder ${parent.name} isn't shown` : undefined}
        onPress={() => change({ hidden: !place.hidden })}
      />
      <MenuLine />
      <MenuItem icon={Trash2} label="Delete" destructive onPress={askDelete} />
    </Sheet>
  );
}

/**
 * The places a note can go: none, a category without a folder, or a folder and one of its
 * categories. New ones can be made on the way.
 */
export const pickPlace = (current: string | null | undefined, onPick: (category: Category | null) => void) => present(<PlacePicker current={current} onPick={onPick} />);

function PlacePicker({ current, onPick }: { current: string | null | undefined; onPick: (category: Category | null) => void }) {
  const { data, commit } = useVault();
  const { page, go } = useMenuPages<string>("");
  const folders = sortedFolders(data);
  const currentFolder = data.categories.find((category) => category.id === current)?.folderId ?? null;

  const newCategory = (folder: Folder | null) =>
    askName({
      title: folder ? `New category in ${folder.name}` : "New category",
      placeholder: folder ? "Tech" : "Introductions",
      action: "Create and move",
      onSave: (name, color) => {
        const category = categoryOf(name, color, folder);
        commit({ save: [category] });
        onPick(category);
      },
    });
  const newFolder = () =>
    askName({
      title: "New folder",
      placeholder: "Links",
      action: "Next",
      onSave: (name, color) => {
        const folder = folderOf(name, color);
        commit({ save: [folder] });
        // Notes are kept in categories, so the new folder needs one.
        newCategory(folder);
      },
    });
  const list = (folder: Folder | null) => (
    <>
      {categoriesIn(data, folder?.id ?? null).map((category) => (
        <MenuItem key={category.id} icon={Layers} paint={category.color} label={category.name} checked={category.id === current} onPress={() => onPick(category)} />
      ))}
      <MenuItem icon={Plus} label="New category" onPress={() => newCategory(folder)} />
    </>
  );

  const folder = folders.find((item) => item.id === page);
  if (folder) return <Sheet title={folder.name}>{list(folder)}</Sheet>;
  return (
    <Sheet title="Move to">
      <MenuItem icon={CircleDashed} label="No category" checked={current === null} onPress={() => onPick(null)} />
      {list(null)}
      <MenuLine />
      {folders.map((item) => (
        <MenuItem key={item.id} icon={FolderIcon} paint={item.color} label={item.name} checked={item.id === currentFolder} more onPress={() => go(item.id)} />
      ))}
      <MenuItem icon={FolderIcon} paint={PAGE_COLORS.folders} label="New folder" onPress={newFolder} />
    </Sheet>
  );
}
