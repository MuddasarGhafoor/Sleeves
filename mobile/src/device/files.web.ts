import type { KeepFile } from "@/lib/vault/keep";

/** Only for looking at the app in a browser while building it. */
export async function shareText(name: string, text: string, type: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
}

const pick = (multiple: boolean) =>
  new Promise<File[]>((resolve) => {
    const input = Object.assign(document.createElement("input"), { type: "file", multiple, onchange: () => resolve([...(input.files ?? [])]), oncancel: () => resolve([]) });
    input.click();
  });
export const pickText = async (): Promise<string | null> => (await pick(false))[0]?.text() ?? null;
export const pickKeepFiles = async (): Promise<KeepFile[] | null> => {
  const files = await pick(true);
  return files.length > 0 ? files : null;
};
