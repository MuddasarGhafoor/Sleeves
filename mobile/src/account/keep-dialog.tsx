import { useState } from "react";
import { Pressable, View } from "react-native";
import { keepGroups, keepImport, readKeepFiles, sealedSize, type KeepChoice, type KeepExport, type KeepGroup } from "@/lib/vault/keep";
import { allItems, newId, sortedFolders, type Folder } from "@/lib/vault/model";
import { MAX_VAULT_BYTES } from "@/lib/vault/protocol";
import { NotAZipError } from "@/lib/vault/zip";
import { pickKeepFiles } from "~/device/files";
import { openLink } from "~/note/link-box";
import { Button, Line } from "~/ui/button";
import { Checkbox, FormError, FormMessage, useWork } from "~/ui/form";
import { Icon, PaintedIcon } from "~/ui/icon";
import { ChevronDown, CircleDashed, FileUp, Folder as FolderIcon, Layers, Plus } from "~/ui/icons";
import { Dialog, MenuItem, MenuLine, present, Sheet, useLayer } from "~/ui/layers";
import { Text } from "~/ui/text";
import { toast } from "~/ui/toast";
import { askName, Buttons } from "~/vault/dialogs";
import { goTo } from "~/vault/place";
import { useVault } from "~/vault/vault-provider";

const count = (number: number, one: string, many = `${one}s`) => `${number} ${number === 1 ? one : many}`;
type Found = { file: KeepExport; groups: KeepGroup[] };

/** Brings in notes from Google Keep: choose the file, check the labels, import. */
export function KeepDialog() {
  const [found, setFound] = useState<Found | null>(null);
  return found ? <CheckLabels {...found} /> : <ChooseFile onFound={setFound} />;
}

function ChooseFile({ onFound }: { onFound: (found: Found) => void }) {
  const { data } = useVault();
  const { busy, error, run } = useWork();
  const choose = () =>
    run(async () => {
      const files = await pickKeepFiles();
      if (!files) return;
      const file = await readKeepFiles(files, data).catch((reason) => {
        if (reason instanceof NotAZipError) throw new FormError("This file can't be read. Choose the .zip from Google Takeout.");
        throw reason;
      });
      if (file.notes.length === 0) {
        throw new FormError(file.known > 0 ? "All notes in this file are already here." : "There are no Keep notes in this file. Check that Keep was ticked in Google Takeout.");
      }
      onFound({ file, groups: keepGroups(file.notes, data) });
    });
  const step = (number: number, text: string) => (
    <View key={number} style={{ flexDirection: "row", gap: 10 }}>
      <Text color="mutedText">{number}.</Text>
      <Text style={{ flex: 1 }}>{text}</Text>
    </View>
  );
  return (
    <Dialog title="Import from Google Keep" text="The file is read on this phone. Your notes are locked before anything goes online.">
      <View style={{ gap: 8 }}>
        {step(1, "Open Google Takeout, press “Deselect all”, then tick only Keep.")}
        {step(2, "Create the export as a .zip and download it when Google emails you.")}
        {step(3, "Choose the .zip here. You don't need to open it first.")}
      </View>
      <FormMessage error={error} />
      <Button look="outline" onPress={() => openLink("https://takeout.google.com")}>
        Open Google Takeout
      </Button>
      <Button icon={FileUp} busy={busy} onPress={choose}>
        {busy ? "Reading your notes" : "Choose file"}
      </Button>
    </Dialog>
  );
}

function CheckLabels({ file, groups }: Found) {
  const { close } = useLayer();
  const { data, commit } = useVault();
  const [choices, setChoices] = useState(() => new Map<string | null, KeepChoice>(groups.map(({ label }) => [label, { on: true, folderId: null }])));
  const [error, setError] = useState<string | null>(null);
  const allOn = groups.every(({ label }) => choices.get(label)?.on);
  const total = keepImport(file.notes, groups, choices).notes;
  const choose = (labels: (string | null)[], part: Partial<KeepChoice>) => {
    setError(null);
    setChoices((current) => new Map([...current].map(([label, choice]) => [label, labels.includes(label) ? { ...choice, ...part } : choice])));
  };

  const onImport = () => {
    const change = keepImport(file.notes, groups, choices);
    const size = [...allItems(data), ...change.save].reduce((sum, item) => sum + sealedSize(item), 0);
    if (size > MAX_VAULT_BYTES) return setError("These notes need more space than your account has. Untick some labels.");
    commit({ save: change.save });
    close();
    goTo({ name: "all" });
    toast.success(`${count(change.notes, "note")} imported`, { duration: 10_000, action: { label: "Undo", onClick: () => commit({ remove: change.save.map((item) => item.id) }) } });
  };

  const remarks = [
    file.withPictures > 0 && `Pictures and recordings stay in Keep (${count(file.withPictures, "note")}).`,
    file.onlyPicture > 0 && `${count(file.onlyPicture, "note")} with only a picture left out.`,
    file.trashed > 0 && `${count(file.trashed, "note")} in Keep's trash left out.`,
    file.known > 0 && `${count(file.known, "note")} already here left out.`,
    file.tooLong > 0 && `${count(file.tooLong, "note")} too long to import.`,
    file.notes.some(({ labels }) => labels.length > 1) && "A note with several labels goes to the first one that's ticked.",
  ].filter(Boolean);

  return (
    <Dialog fixed title="Check your labels" text="Each label becomes a category. Untick what you don't want, and pick a folder if you like.">
      <View>
        {groups.length > 1 && (
          <>
            <View style={{ minHeight: 44, justifyContent: "center" }}>
              <Checkbox checked={allOn} onChange={(on) => choose(groups.map(({ label }) => label), { on })}>
                All
              </Checkbox>
            </View>
            <Line />
          </>
        )}
        {groups.map(({ label, count: number, category }) => {
          const choice = choices.get(label)!;
          const folder = data.folders.find((item) => item.id === (category ? category.folderId : choice.folderId));
          return (
            <View key={label ?? ""} style={{ minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Checkbox checked={choice.on} onChange={(on) => choose([label], { on })} label={label ?? "No label"}>
                  <PaintedIcon icon={label === null ? CircleDashed : Layers} color={category?.color} size={17} />
                  <Text numberOfLines={1} style={{ flexShrink: 1 }}>
                    {label ?? "No label"}
                  </Text>
                  <Text color="mutedText">{number}</Text>
                </Checkbox>
              </View>
              {label !== null && category && (
                <Text size="small" color="mutedText" numberOfLines={1} style={{ maxWidth: "45%" }}>
                  {folder ? `Already in ${folder.name}` : "Already here"}
                </Text>
              )}
              {label !== null && !category && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Folder for ${label}`}
                  disabled={!choice.on}
                  hitSlop={6}
                  onPress={() => present(<FolderSheet current={folder?.id ?? null} onPick={(folderId) => choose([label], { folderId })} />)}
                  style={{ maxWidth: "45%", flexDirection: "row", alignItems: "center", gap: 5, opacity: choice.on ? 1 : 0.5 }}
                >
                  {folder && <PaintedIcon icon={FolderIcon} color={folder.color} size={14} />}
                  <Text size="small" color="mutedText" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {folder?.name ?? "No folder"}
                  </Text>
                  <Icon icon={ChevronDown} size={13} color="mutedText" />
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
      {remarks.length > 0 && (
        <Text size="small" color="mutedText">
          {remarks.join(" ")}
        </Text>
      )}
      <FormMessage error={error} />
      <Buttons>
        <Button look="outline" onPress={close}>
          Cancel
        </Button>
        <Button onPress={onImport} disabled={total === 0}>
          {total > 0 ? `Import ${count(total, "note")}` : "Nothing ticked"}
        </Button>
      </Buttons>
    </Dialog>
  );
}

function FolderSheet({ current, onPick }: { current: string | null; onPick: (id: string | null) => void }) {
  const { data, commit } = useVault();
  const add = () =>
    askName({
      title: "New folder",
      placeholder: "Links",
      action: "Create",
      onSave: (name, color) => {
        const folder: Folder = { type: "folder", id: newId(), name, color, hidden: false, createdAt: Date.now() };
        commit({ save: [folder] });
        onPick(folder.id);
      },
    });
  return (
    <Sheet title="Folder">
      <MenuItem icon={CircleDashed} label="No folder" checked={current === null} onPress={() => onPick(null)} />
      {sortedFolders(data).map((folder) => (
        <MenuItem key={folder.id} icon={FolderIcon} paint={folder.color} label={folder.name} checked={folder.id === current} onPress={() => onPick(folder.id)} />
      ))}
      <MenuLine />
      <MenuItem icon={Plus} label="New folder" onPress={add} />
    </Sheet>
  );
}
