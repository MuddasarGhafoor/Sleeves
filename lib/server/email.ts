import "server-only";
import { lookup } from "node:dns/promises";
import nodemailer from "nodemailer";
import { PublicError } from "@/lib/server/errors";
import { appName } from "@/lib/site";

/**
 * Emails go out through a Gmail account (GMAIL_USER and a Google "app password"). Without them,
 * development prints the email in the terminal, so everything can still be tried.
 */
async function sendEmail(email: { to: string; subject: string; lines: string[]; code?: string }) {
  const user = process.env.GMAIL_USER;
  // Google shows app passwords in groups of four; the spaces aren't part of them.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  const text = [...(email.code ? [email.code] : []), ...email.lines].join("\n\n");

  if (!user || !pass) {
    if (process.env.NODE_ENV === "development") {
      console.log(`\n[email] Gmail isn't set up, so this was not sent.\nTo: ${email.to}\n${text}\n`);
      return;
    }
    throw new Error("Email isn't set up: GMAIL_USER and GMAIL_APP_PASSWORD are missing.");
  }

  // Inline styles and fixed colors: email apps don't load stylesheets. Nothing here comes from
  // the person, so there is nothing to escape.
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background:#f7f8fa;color:#1d222b;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;line-height:1.6">
    <div style="max-width:440px;margin:0 auto;padding:32px;background:#ffffff;border:1px solid #e3e6eb;border-radius:12px">
      <p style="margin:0 0 20px;font-weight:600;font-size:18px">${appName}</p>
      ${email.code ? `<p style="margin:0 0 20px;font-size:32px;font-weight:600;letter-spacing:6px">${email.code}</p>` : ""}
      ${email.lines.map((line) => `<p style="margin:0 0 12px">${line}</p>`).join("\n      ")}
    </div>
  </body>
</html>`;
  const send = async () =>
    (await gmail(user, pass)).sendMail({ from: { name: appName, address: user }, to: email.to, subject: email.subject, text, html });
  try {
    await send().catch((error) => {
      // One more try, only if there was no connection yet: so nobody gets it twice.
      if (error.command !== "CONN") throw error;
      return send();
    });
  } catch (error) {
    const { code, response, message } = error as { code?: string; response?: string; message: string };
    // Not the whole error: that has the person's address in it.
    if (code === "EAUTH") console.error("[email] Gmail refused the sign-in. Check GMAIL_USER and GMAIL_APP_PASSWORD (an app password, not the normal one).");
    else console.error("[email] Not sent.", code, response ?? message);
    throw new PublicError(503, "The email couldn't be sent. Try again in a few minutes.");
  }
}

const GMAIL = "smtp.gmail.com";

/**
 * Finds Gmail's address with the system's own lookup. Nodemailer's lookup waits for an IPv6 answer
 * that some routers never give, and then gives up.
 */
async function gmail(user: string, pass: string) {
  const { address } = await lookup(GMAIL, { family: 4 });
  return nodemailer.createTransport({
    host: address,
    port: 465,
    secure: true,
    // The certificate still has to be Gmail's.
    tls: { servername: GMAIL },
    auth: { user, pass },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
  });
}

/** `purpose`: "finish making your account" */
export const sendCodeEmail = (to: string, code: string, purpose: string) =>
  sendEmail({
    to,
    code,
    subject: `${code} is your ${appName} code`,
    lines: [`Type this code to ${purpose}. It works for 15 minutes.`, "If this wasn't you, ignore this email."],
  });

export const sendAccountExistsEmail = (to: string) =>
  sendEmail({
    to,
    subject: `You already have an account on ${appName}`,
    lines: [
      `Someone tried to use this email for an account on ${appName}, but it already has one. Sign in instead, or use your recovery key if you forgot your password.`,
      "If this wasn't you, ignore this email. Nothing changed.",
    ],
  });

/** To the old address */
export const sendEmailChangedEmail = (to: string) =>
  sendEmail({
    to,
    subject: `The email of your ${appName} account was changed`,
    lines: [
      `Your ${appName} account has a new email address now. Sign in with that one from now on. Your notes and password are the same.`,
      `If this wasn't you, someone knows your password. Open ${appName} on a device where you're still signed in, change your password there and then change the email back.`,
    ],
  });
