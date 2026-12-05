import type { DatabaseTransaction } from "@avenire/database/client";
import { botRun, cloudRun, user } from "@avenire/database/schema";
import { and, eq, lt, sql } from "drizzle-orm";

// Chat and Cloud must take this lock before claiming a bot's work.
export const lockUser = (tx: DatabaseTransaction, userId: string) =>
  tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("no key update");

export const cloudOwnsWorkspace = sql`(${cloudRun.status} in ('provisioning', 'running')
  or (${cloudRun.leasedBy} is not null and coalesce(${cloudRun.usage}->>'cleanupComplete', 'false') <> 'true'))`;

export const botHasChat = async (tx: DatabaseTransaction, userId: string, botId: string) => {
  const [run] = await tx
    .select({ id: botRun.id })
    .from(botRun)
    .where(and(eq(botRun.userId, userId), eq(botRun.botId, botId), eq(botRun.status, "running")))
    .limit(1);
  return run !== undefined;
};

export const chatQueuedBefore = async (
  tx: DatabaseTransaction,
  userId: string,
  botId: string,
  queuedAt: Date,
) => {
  const [run] = await tx
    .select({ id: botRun.id })
    .from(botRun)
    .where(
      and(
        eq(botRun.userId, userId),
        eq(botRun.botId, botId),
        eq(botRun.status, "queued"),
        lt(botRun.queuedAt, queuedAt),
      ),
    )
    .limit(1);
  return run !== undefined;
};
