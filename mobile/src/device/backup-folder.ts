import { Directory } from "expo-file-system";

/** A folder the user picked for backups. Android keeps the permission until it's taken back. */
export type BackupFolder = {
  uri: string;
  name: string;
  names: () => { name: string; empty: boolean }[];
  write: (name: string, text: string) => void;
  remove: (name: string) => void;
};

export function openFolder(uri: string): BackupFolder {
  const folder = new Directory(uri);
  const files = () => folder.list().filter((item) => !(item instanceof Directory));
  return {
    uri,
    name: folder.name || "Backups",
    names: () => files().map((file) => ({ name: file.name, empty: !("size" in file) || !file.size })),
    write: (name, text) => {
      const file = folder.createFile(name, "application/json");
      try {
        file.write(text);
      } catch (error) {
        // Half a backup is worse than none.
        file.delete();
        throw error;
      }
    },
    remove: (name) => files().find((file) => file.name === name)?.delete(),
  };
}

/** null = they changed their mind. */
export async function pickFolder(): Promise<BackupFolder | null> {
  try {
    return openFolder((await Directory.pickDirectoryAsync()).uri);
  } catch (error) {
    if (/cancel/i.test(String(error))) return null;
    throw error;
  }
}
