import { profiles, type UserId } from "@avenire/contracts";
import type { Database } from "@avenire/database/client";
import { userSettings } from "@avenire/database/schema";
import { eq } from "drizzle-orm";

export function readProfiles(database: Database["Service"], userId: UserId) {
  return database.use(async (db) => {
    const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    return profiles(row?.preferences);
  });
}
