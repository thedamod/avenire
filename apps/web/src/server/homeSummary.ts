import * as DateTime from "effect/DateTime";
import {
  CloudRunId,
  CloudTaskId,
  FolderId,
  ThreadId,
  type HomeSummary,
  type UserId,
} from "@avenire/contracts";
import type { Database } from "@avenire/database/client";
import {
  asset,
  cloudRun,
  cloudTask,
  file,
  ruthMessage,
  ruthThread,
} from "@avenire/database/schema";
import { and, between, desc, eq, exists, inArray, ne, or, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";

/** Fetch enough of each stream to merge five rows, plus the report banner and its chat. */
export const homeSummary = Effect.fn("Library.home")(function* (
  database: Database["Service"],
  userId: UserId,
) {
  const now = DateTime.toDateUtc(yield* DateTime.now);
  const yesterday = new Date(now.getTime() - 86_400_000);
  return yield* database.use(async (db): Promise<HomeSummary> => {
    const lastMessage = sql<Date | null>`(select max(${ruthMessage.createdAt}) from ${ruthMessage}
      where ${ruthMessage.threadId} = ${ruthThread.id} and ${ruthMessage.userId} = ${userId})`.mapWith(
      ruthMessage.createdAt,
    );
    const threads = (kind: "chat" | "ruth-cloud") =>
      db
        .select({ thread: ruthThread, lastMessage })
        .from(ruthThread)
        .where(and(eq(ruthThread.userId, userId), eq(ruthThread.kind, kind)))
        .orderBy(desc(sql`coalesce(${lastMessage},${ruthThread.updatedAt})`), desc(ruthThread.id))
        .limit(kind === "chat" ? 5 : 1);
    const runs = (banner: boolean) =>
      db
        .select({
          id: cloudRun.id,
          taskId: cloudRun.taskId,
          taskTitle: cloudTask.title,
          folderId: cloudRun.folderId,
          rules: cloudTask.preHydration,
          status: cloudRun.status,
          scheduledFor: cloudRun.scheduledFor,
          startedAt: cloudRun.startedAt,
          finishedAt: cloudRun.finishedAt,
          summary: sql<string | null>`left(${cloudRun.summary}, 280)`,
          error: sql<string | null>`left(${cloudRun.error}, 280)`,
        })
        .from(cloudRun)
        .innerJoin(cloudTask, and(eq(cloudTask.id, cloudRun.taskId), eq(cloudTask.userId, userId)))
        .where(
          and(
            eq(cloudRun.userId, userId),
            banner
              ? and(
                  between(cloudRun.finishedAt, yesterday, now),
                  or(
                    eq(cloudRun.status, "failed"),
                    and(
                      eq(cloudRun.status, "succeeded"),
                      exists(
                        db
                          .select({ id: asset.id })
                          .from(asset)
                          .where(and(eq(asset.userId, userId), eq(asset.runId, cloudRun.id))),
                      ),
                    ),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(
          desc(
            sql`coalesce(${cloudRun.finishedAt}, ${cloudRun.startedAt}, ${cloudRun.scheduledFor})`,
          ),
          desc(cloudRun.id),
        )
        .limit(banner ? 1 : 5);
    const [[counts], chats, cloud, recent, banner, active] = await Promise.all([
      db
        .select({
          noteCount: sql<number>`count(*) filter (where ${file.kind} = 'note')::int`,
          sourceCount: sql<number>`count(*) filter (where ${file.kind} <> 'note')::int`,
        })
        .from(file)
        .where(and(eq(file.userId, userId), ne(file.placement, "archived"))),
      threads("chat"),
      threads("ruth-cloud"),
      runs(false),
      runs(true),
      db
        .select({ id: cloudRun.id })
        .from(cloudRun)
        .where(
          and(
            eq(cloudRun.userId, userId),
            inArray(cloudRun.status, ["scheduled", "provisioning", "running"]),
          ),
        )
        .limit(1),
    ]);
    const rows = new Map([...recent, ...banner].map((row) => [row.id, row]));
    const titles = rows.size
      ? await db
          .select({ runId: asset.runId, title: asset.title })
          .from(asset)
          .where(and(eq(asset.userId, userId), inArray(asset.runId, [...rows.keys()])))
          .orderBy(desc(asset.createdAt), desc(asset.id))
      : [];
    return {
      noteCount: counts!.noteCount,
      sourceCount: counts!.sourceCount,
      active: active.length > 0,
      threads: [...chats, ...cloud].map(({ thread, lastMessage }) => ({
        id: ThreadId.make(thread.id),
        kind: thread.kind,
        title: thread.title,
        fullAccess: thread.fullAccess,
        folderId: thread.folderId ? FolderId.make(thread.folderId) : null,
        preview: null,
        lastMessageAt: lastMessage?.toISOString() ?? null,
        createdAt: thread.createdAt.toISOString(),
        updatedAt: thread.updatedAt.toISOString(),
      })),
      runs: [...rows.values()].map((row) => {
        const folderId =
          row.folderId ??
          row.rules.flatMap(({ selector }) => [
            ...(selector.explicit?.folderIds ?? []),
            ...(selector.filters?.folderIds ?? []),
          ])[0];
        return {
          id: CloudRunId.make(row.id),
          taskId: CloudTaskId.make(row.taskId),
          taskTitle: row.taskTitle,
          status: row.status,
          folderId: folderId ? FolderId.make(folderId) : null,
          scheduledFor: row.scheduledFor.toISOString(),
          startedAt: row.startedAt?.toISOString() ?? null,
          finishedAt: row.finishedAt?.toISOString() ?? null,
          summary: row.summary,
          error: row.error,
          assets: titles.filter((a) => a.runId === row.id).map(({ title }) => ({ title })),
        };
      }),
    };
  });
});
