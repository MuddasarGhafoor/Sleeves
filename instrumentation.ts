/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "development") return;
  // Online, the database asks for the reminders every minute. In development nobody does.
  const store = globalThis as unknown as { reminderTimer?: ReturnType<typeof setInterval> };
  clearInterval(store.reminderTimer);
  const { sendDue } = await import("@/lib/server/reminders");
  store.reminderTimer = setInterval(() => sendDue().catch((error) => console.error("[reminders]", error.message)), 20_000);
}
