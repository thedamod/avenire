import type { ChatScope, FileKind, UserId } from "@avenire/contracts";
import { Database } from "@avenire/database/client";
import { chunk, file, fileFolder } from "@avenire/database/schema";
import { and, asc, eq, exists, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";

export interface ResolvedAnswerSource {
  chunkId: string;
  fileId: string;
  title: string;
  page?: number;
  startSec?: number;
  kind?: FileKind;
}

export type ResourceKind = "Source" | "Image" | "Audio";

export type ResolveAnswerSource = (
  query: string,
  signal: AbortSignal,
  kind?: ResourceKind,
) => Promise<ResolvedAnswerSource | undefined>;

/** Search the same active owned chunks as the lexical retrieval lane. */
export const lookupAnswerSource = Effect.fn("AnswerUI.lookupSource")(function* (
  userId: UserId,
  scope: ChatScope | undefined,
  text: string,
  signal: AbortSignal,
  kind: ResourceKind = "Source",
) {
  const database = yield* Database;
  const query = sql`plainto_tsquery('english', ${text})`;
  const rows = yield* database.useTransaction(async (tx) => {
    if (signal.aborted) return [];
    await tx.execute(sql`set local statement_timeout = '1800ms'`);
    if (signal.aborted) return [];
    return tx
      .select({
        chunkId: chunk.id,
        fileId: file.id,
        title: file.title,
        location: chunk.location,
        kind: file.kind,
      })
      .from(chunk)
      .innerJoin(file, and(eq(chunk.fileId, file.id), eq(chunk.userId, file.userId)))
      .where(
        and(
          eq(chunk.userId, userId),
          eq(file.userId, userId),
          ne(file.placement, "archived"),
          isNull(file.archivedAt),
          isNull(file.purgeStartedAt),
          ...(scope?.fileIds?.length ? [inArray(file.id, scope.fileIds)] : []),
          ...(scope?.folderIds?.length
            ? [
                exists(
                  tx
                    .select({ fileId: fileFolder.fileId })
                    .from(fileFolder)
                    .where(
                      and(
                        eq(fileFolder.fileId, file.id),
                        eq(fileFolder.userId, userId),
                        inArray(fileFolder.folderId, scope.folderIds),
                      ),
                    ),
                ),
              ]
            : []),
          kind === "Image"
            ? and(
                isNotNull(file.storageKey),
                or(
                  eq(file.kind, "image"),
                  and(eq(file.kind, "pdf"), sql`${chunk.location}->>'page' is not null`),
                ),
              )
            : kind === "Audio"
              ? and(isNotNull(file.storageKey), eq(file.kind, "audio"))
              : undefined,
          kind === "Source"
            ? sql`${chunk.search} @@ ${query}`
            : or(
                sql`${chunk.search} @@ ${query}`,
                sql`to_tsvector('english', ${file.title}) @@ ${query}`,
              ),
        ),
      )
      .orderBy(
        sql`ts_rank_cd(${chunk.search}, ${query}) desc`,
        ...(kind === "Image" ? [sql`(${chunk.kind} = 'figure') desc`] : []),
        asc(chunk.id),
      )
      .limit(1);
  });
  const row = rows[0];
  if (!row) return undefined;
  const page = row.location?.page;
  const start = row.location?.startSec;
  if (kind === "Image" && row.kind === "pdf" && (!page || !Number.isSafeInteger(page) || page < 1))
    return undefined;
  return {
    chunkId: row.chunkId,
    fileId: row.fileId,
    kind: row.kind,
    ...(start !== undefined && Number.isFinite(start) && start >= 0 ? { startSec: start } : {}),
    title: row.title.slice(0, 256),
    ...(page !== undefined && Number.isSafeInteger(page) && page >= 0 ? { page } : {}),
  } satisfies ResolvedAnswerSource;
});
