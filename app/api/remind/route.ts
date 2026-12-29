import { sendDue } from "@/lib/server/reminders";

/** Called every minute. It takes no input, tells nothing, and only sends what is due anyway. */
export async function POST() {
  try {
    await sendDue();
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[reminders]", error);
    return new Response(null, { status: 500 });
  }
}
