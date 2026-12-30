/** Browsers have their own reminders on the website. Here only so the screens can be looked at. */
export type About = { id: string; private: boolean; date: string | null };
let state: "on" | "ask" = "ask";
export const prepareReminders = async () => {};
export const allowed = async (): Promise<"on" | "ask" | "blocked"> => state;
export const askToRemind = async () => ((state = "on"), true);
export const keepPrivateReminders = async (_items: unknown) => {};
export const updateReminders = async (_data: unknown, _secret: unknown) => {};
export const dropReminders = async () => {};
