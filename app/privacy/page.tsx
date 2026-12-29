import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { appName, contactEmail } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy", description: `What ${appName} stores, what it can't read, and how to delete everything.` };

/** Keep this true: a change in what is stored or sent needs a change here. */
export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pb-20 sm:px-6">
      <div className="-mx-2 flex items-center justify-between py-3">
        <Link href="/" aria-label={`${appName} home page`} title="Back" className={buttonVariants({ variant: "ghost", size: "icon-lg" })}>
          <ArrowLeft />
        </Link>
        <ThemeToggle />
      </div>
      <main className="pt-6 sm:pt-10">
        <h1 className="text-3xl font-semibold tracking-tight">Privacy</h1>
        <p className="mt-3 text-pretty text-muted-foreground sm:text-lg">
          Your notes are locked on your device before they are sent. {appName} stores them, but can&apos;t read them.
        </p>

        <div className="mt-8 divide-y border-t text-[15px] leading-relaxed">
          <Section title="What nobody but you can read">
            <Points
              items={[
                "Your notes, checklists, tasks, folders and categories, with their names, colors and dates.",
                "What a note said before a change: the last 5 versions, for 30 days.",
                "Your private notes, which also need your PIN or password on your own device.",
                "Your password, recovery key and PIN. They never leave your device.",
              ]}
            />
            <p>That also means nobody can help if you lose both your password and your recovery key.</p>
          </Section>

          <Section title="What is stored and can be read">
            <Points
              items={[
                "Your email address, to sign in and to send you codes.",
                "How many locked items you have, how big they are, and in which order they were last changed.",
                "When a reminder is due, so it can be sent on time. Its words are locked.",
                "The devices you're signed in on: the kind of browser and system, and when it was last used.",
                "For devices with reminders on, the address their browser gives for notifications.",
                "How often someone tried to sign in or asked for a code. The email and internet address in it are scrambled.",
              ]}
            />
          </Section>

          <Section title="Titles of links">
            <p>
              Nothing happens with the links in your notes until you press “Get title” on one. Then that one link is sent to our server, which opens the page to
              read its title. The link isn&apos;t kept there.
            </p>
          </Section>

          <Section title="Who helps run it">
            <Points
              items={[
                "Supabase keeps the database, in Tokyo.",
                "Vercel runs the website. It sees internet addresses, as every web host does.",
                "Google (Gmail) sends the emails with codes.",
                "The maker of your browser, such as Google, Apple or Mozilla, delivers the notifications. Their words are locked too.",
              ]}
            />
            <p>There are no ads, no analytics and no trackers. Nothing is sold or shared with anyone else.</p>
          </Section>

          <Section title="On your device">
            <p>
              One cookie keeps you signed in. A locked copy of your notes stays on your device, so the app works without internet. Signing out removes both.
            </p>
          </Section>

          <Section title="Leaving">
            <p>
              Notes in the trash are deleted after 30 days, or right away if you empty it. Their older versions go with them. To delete everything, open the account menu, choose “Account and
              security” and then “Delete account”. All your notes and your email address are removed from the database at once. Backup files that you saved
              yourself stay with you.
            </p>
          </Section>

          {contactEmail && (
            <Section title="Questions">
              <p>
                Write to{" "}
                <a href={`mailto:${contactEmail}`} className="underline underline-offset-4">
                  {contactEmail}
                </a>
                .
              </p>
            </Section>
          )}
        </div>
        <p className="border-t pt-6 text-sm text-muted-foreground">Last changed on December 30, 2026</p>
      </main>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3 py-6 text-pretty">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    {children}
  </section>
);

const Points = ({ items }: { items: string[] }) => (
  <ul className="list-disc space-y-1.5 pl-5 marker:text-muted-foreground">
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
);
