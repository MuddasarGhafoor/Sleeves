import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { requireSession } from "@/lib/server/auth";
import { prisma } from "@/lib/server/prisma";
import type { RequestOf, SealedVersion } from "@/lib/vault/protocol";
import { VERSION_DAYS, VERSIONS_PER_NOTE } from "@/lib/vault/versions";

/**
 * Older versions of notes. The server has the old locked text anyway when a new one comes in, so
 * it only has to set it aside. The device says when that is worth it (lib/vault/versions.ts).
 */

/** Space for one account, next to its notes */
const MAX_BYTES = 2_000_000;

type Keep = { id: string; keep?: "hour" | "now" };

/** Call before the new text is saved. */
export async function keepVersions(tx: Prisma.TransactionClient, userId: string, changes: Keep[]) {
  const wanted = changes.filter((change) => change.keep);
  if (wanted.length === 0) return;
  const added = await tx.$executeRaw`
    insert into record_version ("userId", id, revision, sealed, size)
    select r."userId", r.id, r.revision, r.sealed, r.size
    from record r
    join unnest(${wanted.map((change) => change.id)}::text[], ${wanted.map((change) => change.keep === "now")}::bool[]) as w(id, always) on w.id = r.id
    where r."userId" = ${userId} and r.sealed is not null and (w.always or not exists (
      select 1 from record_version v where v."userId" = r."userId" and v.id = r.id and v.at > now() - interval '1 hour'
    ))
    on conflict do nothing`;
  if (added === 0) return;
  await tx.$executeRaw`
    delete from record_version v
    using (
      select id, revision,
        row_number() over (partition by id order by revision desc) as place,
        sum(size) over (order by at desc, revision desc) as total
      from record_version where "userId" = ${userId}
    ) k
    where v."userId" = ${userId} and v.id = k.id and v.revision = k.revision
      and (k.place > ${VERSIONS_PER_NOTE}::int or k.total > ${MAX_BYTES}::int)`;
}

/** For notes deleted for good, and notes moved in or out of the private ones: those may leave nothing behind. */
export async function dropVersions(tx: Prisma.TransactionClient, userId: string, ids: string[]) {
  if (ids.length > 0) await tx.recordVersion.deleteMany({ where: { userId, id: { in: ids } } });
}

const oldest = () => new Date(Date.now() - VERSION_DAYS * 24 * 60 * 60 * 1000);
/** Runs together with the reminders. */
export const deleteOldVersions = () => prisma.recordVersion.deleteMany({ where: { at: { lt: oldest() } } });

/** Newest first */
export async function versions({ id }: RequestOf<"versions">): Promise<SealedVersion[]> {
  const { user } = await requireSession();
  return prisma.recordVersion.findMany({
    where: { userId: user.id, id, at: { gt: oldest() } },
    select: { revision: true, sealed: true },
    orderBy: { revision: "desc" },
  });
}
