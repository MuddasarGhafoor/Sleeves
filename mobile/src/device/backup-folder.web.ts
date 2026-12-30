export type BackupFolder = { uri: string; name: string; names: () => { name: string; empty: boolean }[]; write: (name: string, text: string) => void; remove: (name: string) => void };
const files = new Map<string, string>();
/** Only in memory, for looking at the screens. */
export const openFolder = (uri: string): BackupFolder => ({
  uri,
  name: "Backups",
  names: () => [...files].map(([name, text]) => ({ name, empty: text === "" })),
  write: (name, text) => void files.set(name, text),
  remove: (name) => void files.delete(name),
});
export const pickFolder = async (): Promise<BackupFolder | null> => openFolder("web");
