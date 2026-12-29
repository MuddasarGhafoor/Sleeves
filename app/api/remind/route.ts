import { sendDue } from "@/lib/server/reminders";
import { deleteOldVersions } from "@/lib/server/versions";

/** Called every minute. It takes no input, tells nothing, and only does what is due anyway. */
export async function POST() {
  try {
    await Promise.all([sendDue(), deleteOldVersions()]);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[reminders]", error);
    return new Response(null, { status: 500 });
  }
}
