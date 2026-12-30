import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import type { KeepFile } from "@/lib/vault/keep";

/** Gives a file to Android's share window, where someone picks where it goes: Drive, Files, WhatsApp. */
export async function shareText(name: string, text: string, mimeType: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
  // Not removed right away: the other app can still be reading it.
}

/** Someone picks a file. null = they changed their mind. */
export async function pickText(): Promise<string | null> {
  const { canceled, result } = await File.pickFileAsync({ mimeTypes: ["application/json", "application/octet-stream", "text/plain"] });
  return canceled ? null : await result.text();
}

/** Files for the import from Google Keep, read piece by piece: a zip with pictures can be huge. */
export async function pickKeepFiles(): Promise<KeepFile[] | null> {
  const { canceled, result } = await File.pickFileAsync({ multipleFiles: true, mimeTypes: ["application/zip", "application/x-zip-compressed", "application/json", "application/octet-stream"] });
  if (canceled) return null;
  return result.map((file) => {
    const read = async (from: number, to: number) => {
      const handle = file.open();
      try {
        handle.offset = from;
        return await handle.readBytes(Math.max(0, to - from));
      } finally {
        handle.close();
      }
    };
    return {
      name: file.name,
      size: file.size ?? 0,
      text: () => file.text(),
      slice: (from, to) => ({
        arrayBuffer: async () => (await read(from, to)).slice().buffer as ArrayBuffer,
        text: async () => new TextDecoder().decode(await read(from, to)),
      }),
    };
  });
}
