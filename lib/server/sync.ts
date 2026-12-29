import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { requireSession } from "@/lib/server/auth";
import { PublicError } from "@/lib/server/errors";
import { prisma } from "@/lib/server/prisma";
import { saveReminders } from "@/lib/server/reminders";
import { dropVersions, keepVersions } from "@/lib/server/versions";
import { MAX_VAULT_BYTES, type RequestOf, type SyncReply } from "@/lib/vault/protocol";

const MAX_RECORDS = 30_000;
/** One answer may not get too big for the server to send. */
const PAGE_BYTES = 3_000_000;
const PAGE_RECORDS = 1000;

/**
 * Saves changes and returns what other devices changed since the last time, in one request.
 *
 * Every saved change gets the vault's next revision number. A change says which revision it was
 * made to (`base`); if the server has another one by now, it is refused and the browser first
 * combines the two versions.
 */
export async function sync(request: RequestOf<"sync">): Promise<SyncReply & { email: string }> {
  const { user } = await requireSession();
  return { ...(await exchange(user.id, request)), email: user.email };
}

async function exchange(userId: string, { since, changes }: RequestOf<"sync">): Promise<SyncReply> {
  if (changes.length === 0) return { accepted: [], ...(await changedSince(prisma, userId, since)) };

  return prisma.$transaction(
    async (tx) => {
      // Devices of the same person wait for each other here, so revisions never overlap.
      const [vault] = await tx.$queryRaw<{ revision: number; bytes: number }[]>`
        select revision, bytes from vault where "userId" = ${userId} for update`;
      if (!vault) throw new PublicError(404, "This account has no notes storage.");

      // `space`: v = normal, p = private, null = deleted
      const found = await tx.$queryRaw<{ id: string; revision: number; size: number; space: string | null }[]>`
        select id, revision, size, left(sealed, 1) as space from record
        where "userId" = ${userId} and id = any(${changes.map((change) => change.id)}::text[])`;
      const existing = new Map(found.map((record) => [record.id, record]));
      const saved = changes.filter((change) => {
        const current = existing.get(change.id);
        // Size 0 = deleted. Devices forget what they deleted, so undoing that comes without its revision.
        // Nothing can get lost: there is no other version to combine it with.
        return !current || current.size === 0 || current.revision === change.base;
      });

      const rows = saved.map((change, index) => ({
        id: change.id,
        sealed: change.sealed,
        size: change.sealed?.length ?? 0,
        revision: vault.revision + index + 1,
      }));
      const growth = rows.reduce((sum, row) => sum + row.size - (existing.get(row.id)?.size ?? 0), 0);
      // Deleting must always work, also when it's full.
      if (growth > 0 && vault.bytes + growth > MAX_VAULT_BYTES) throw full();
      const added = rows.filter((row) => !existing.has(row.id)).length;
      if (added > 0 && (await tx.record.count({ where: { userId } })) + added > MAX_RECORDS) throw full();

      if (rows.length > 0) {
        const left = saved.filter(({ id, sealed }) => existing.get(id)?.space && existing.get(id)?.space !== sealed?.[0]);
        await dropVersions(tx, userId, left.map((change) => change.id));
        await keepVersions(tx, userId, saved.filter((change) => !left.includes(change)));
        await tx.$executeRaw`
          insert into record ("userId", id, sealed, size, revision)
          select ${userId}, * from unnest(
            ${rows.map((row) => row.id)}::text[],
            ${rows.map((row) => row.sealed)}::text[],
            ${rows.map((row) => row.size)}::int[],
            ${rows.map((row) => row.revision)}::int[]
          )
          on conflict ("userId", id) do update
          set sealed = excluded.sealed, size = excluded.size, revision = excluded.revision`;
        await tx.vault.update({
          where: { userId },
          data: { revision: vault.revision + rows.length, bytes: vault.bytes + growth },
        });
        await saveReminders(tx, userId, saved);
      }

      const accepted = rows.map(({ id, revision }) => ({ id, revision }));
      const reply = await changedSince(tx, userId, since);
      const own = new Set(accepted.map((record) => record.id));
      return { accepted, ...reply, records: reply.records.filter((record) => !own.has(record.id)) };
    },
    { timeout: 15_000 },
  );
}

const full = () => new PublicError(413, "Your storage is full. Delete some notes for good to make space.");

/** One query, so the records and the revision always belong to the same moment. */
async function changedSince(db: Prisma.TransactionClient, userId: string, since: number) {
  const rows = await db.$queryRaw<{ latest: number; id: string | null; sealed: string | null; revision: number }[]>`
    select v.revision as latest, r.id, r.sealed, r.revision
    from vault v
    left join (
      select id, sealed, revision,
        sum(size) over (order by revision) - size as before,
        row_number() over (order by revision) as place
      from record
      -- A higher number than ours means the database was put back to an earlier day: send everything.
      where "userId" = ${userId}
        and revision > (select case when ${since}::int > revision then 0 else ${since}::int end from vault where "userId" = ${userId})
    ) r on r.before < ${PAGE_BYTES}::int and r.place <= ${PAGE_RECORDS}::int
    where v."userId" = ${userId}
    order by r.revision`;
  if (rows.length === 0) throw new PublicError(404, "This account has no notes storage.");

  const { latest } = rows[0];
  const records = rows.flatMap(({ id, sealed, revision }) => (id ? [{ id, sealed, revision }] : []));
  const cursor = records.at(-1)?.revision ?? latest;
  return { records, cursor, more: cursor < latest };
}
