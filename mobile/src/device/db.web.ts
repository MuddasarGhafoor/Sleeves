/** Only for looking at the screens in a browser while building the app: nothing here is safe. */

export type Row = { id: string; dirty: 0 | 1; data: string };
type Change = { info?: Record<string, string | null>; put?: Row[]; drop?: string[]; clear?: boolean };

const NAME = "sleeves-app";
type Saved = { info: Record<string, string>; records: Record<string, Row>; secrets: Record<string, string> };
const read = (): Saved => JSON.parse(localStorage.getItem(NAME) ?? '{"info":{},"records":{},"secrets":{}}');
const save = (saved: Saved) => localStorage.setItem(NAME, JSON.stringify(saved));

export const getInfo = async (key: string): Promise<string | null> => read().info[key] ?? null;
export const allRecords = async () => Object.values(read().records).map((row) => row.data);
export const dirtyRecords = async () => Object.values(read().records).filter((row) => row.dirty).map((row) => row.data);
export const recordsById = async (ids: string[]) => {
  const { records } = read();
  return ids.flatMap((id) => records[id]?.data ?? []);
};
export async function change({ info = {}, put = [], drop = [], clear = false }: Change): Promise<void> {
  const saved = read();
  if (clear) Object.assign(saved, { info: {}, records: {} });
  for (const [key, value] of Object.entries(info)) {
    if (value === null) delete saved.info[key];
    else saved.info[key] = value;
  }
  for (const row of put) saved.records[row.id] = row;
  for (const id of drop) delete saved.records[id];
  save(saved);
}

export type SecretName = "vault-key" | "private-key";
export const canUseFinger = () => localStorage.getItem("sleeves-finger") !== null;
export const getSecret = async (name: SecretName, _finger?: string): Promise<string | null> => read().secrets[name] ?? null;
export const setSecret = async (name: SecretName, value: string, _finger?: string) => {
  const saved = read();
  saved.secrets[name] = value;
  save(saved);
};
export const dropSecret = async (name: SecretName, _finger?: string) => {
  const saved = read();
  delete saved.secrets[name];
  save(saved);
};
