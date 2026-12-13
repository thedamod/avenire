import type { DatabaseTransaction } from "@avenire/database/client";
import { botRun, cloudRun, user } from "@avenire/database/schema";
import { and, eq, lt, or, sql } from "drizzle-orm";

// Chat and Cloud must take this lock before claiming a bot's work.
export const lockUser = (tx: DatabaseTransaction, userId: string) =>
  tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("no key update");

export const cloudOwnsWorkspace = sql`(${cloudRun.status} in ('provisioning', 'running')
  or (${cloudRun.leasedBy} is not null and coalesce(${cloudRun.usage}->>'cleanupComplete', 'false') <> 'true'))`;

export const botHasChat = async (
  tx: DatabaseTransaction,
  userId: string,
  botId: string,
  before?: Date,
) => {
  const [run] = await tx
    .select({ id: botRun.id })
    .from(botRun)
    .where(
      and(
        eq(botRun.userId, userId),
        eq(botRun.botId, botId),
        or(
          eq(botRun.status, "running"),
          before && and(eq(botRun.status, "queued"), lt(botRun.queuedAt, before)),
        ),
      ),
    )
    .limit(1);
  return run !== undefined;
};
