import { authenticate } from "@avenire/auth/middleware";
import { MobileRegistration } from "@avenire/contracts";
import { Database } from "@avenire/database/client";
import { mobilePush } from "@avenire/database/schema";
import { and, eq, ne, sql } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import { assertMutationOrigin } from "./session.ts";
import { HttpRequestError, readJsonBody } from "./http.ts";

export const registerMobileDevice = Effect.fn("MobilePush.register")(function* (request: Request) {
  yield* assertMutationOrigin(request);
  const { sessionId } = yield* authenticate(request.headers).pipe(
    Effect.catchTag("Unauthorized", () =>
      Effect.fail(new HttpRequestError({ status: 401, message: "Sign in to continue." })),
    ),
  );
  if (!sessionId) return yield* new HttpRequestError({ status: 401, message: "Session required." });
  const body = yield* readJsonBody(request);
  if (!Schema.is(MobileRegistration)(body))
    return yield* new HttpRequestError({
      status: 400,
      message: "Invalid notification registration.",
    });
  const db = yield* Database;
  const { token } = body;
  yield* db.useTransaction(async (tx) => {
    if (!token) {
      await tx.delete(mobilePush).where(eq(mobilePush.sessionId, sessionId));
      return;
    }
    await tx
      .delete(mobilePush)
      .where(and(eq(mobilePush.token, token), ne(mobilePush.sessionId, sessionId)));
    await tx
      .insert(mobilePush)
      .values({ sessionId, token })
      .onConflictDoUpdate({ target: mobilePush.sessionId, set: { token } });
  });
  return new Response(null, { status: 204 });
});

const messages = {
  morningReport: "Your morning report is ready.",
  needsYou: "A request is waiting for your input.",
  runFailed: "A run failed. Open Avenire for details.",
};
type Delivery = {
  sessionId: string;
  token: string;
  since: string;
  until: string;
  kind: keyof typeof messages;
  path: string;
};
export function payload({ token, kind, path }: Pick<Delivery, "token" | "kind" | "path">) {
  return {
    to: token,
    title: "Avenire",
    body: messages[kind],
    sound: "default",
    channelId: "default",
    data: { path },
    ttl: 3600,
  };
}

// Claim one time window per session across worker replicas. Send no chat text,
// file names, or task titles to the push provider.
export const deliveryWindow = Effect.fn("MobilePush.window")(function* () {
  const db = yield* Database;
  return yield* db.use((client) =>
    client.execute<Delivery>(sql`
 with candidates as (
   select p.session_id,p.checked_at as since,s.user_id,us.preferences
   from mobile_push p join session s on p.session_id=s.id
   left join user_settings us on us.user_id=s.user_id
   where s.expires_at>now() and p.checked_at<now()-interval '20 seconds'
   order by p.checked_at limit 200 for update of p skip locked
 ), devices as (
   update mobile_push p set checked_at=now()-interval '5 seconds'
   from candidates c where c.session_id=p.session_id
   returning p.session_id,p.token,p.checked_at,c.since,c.user_id,c.preferences
 )
 select d.session_id as "sessionId",d.token,d.since::text as since,d.checked_at::text as until,e.kind,e.path
 from devices d join lateral (
   select 'needsYou' as kind, 'chat/'||b.thread_id as path, ev.created_at as at
   from bot_run b join bot_run_event ev on ev.run_id=b.id
   where b.user_id=d.user_id and b.status='needs-input' and ev.event->>'type'='status' and ev.event->>'status'='needs-input'
   union all
   select 'needsYou','tasks',a.created_at from pending_approval a where a.user_id=d.user_id and a.status='pending'
   union all
   select case when r.status='failed' then 'runFailed' else 'morningReport' end,
    case when t.builtin='nightly-digest' or t.one_off then 'tasks' else 'tasks/'||r.task_id end,r.finished_at
   from cloud_run r join cloud_task t on r.task_id=t.id
   where r.user_id=d.user_id and (r.status='failed' or (t.builtin='nightly-digest' and r.status='succeeded'))
 ) e on e.at>greatest(d.since,now()-interval '1 hour') and e.at<=d.checked_at
 where coalesce((d.preferences->'notifications'->>e.kind)::boolean,true)
 order by e.at desc`),
  );
});

const dispatch = Effect.fn("MobilePush.dispatch")(function* () {
  const db = yield* Database;
  const deliveries = yield* deliveryWindow();
  // Group bursts of approvals for one device into a single trip to its inbox.
  const sent = new Set<string>();
  for (const item of deliveries) {
    const key = item.sessionId + ":" + item.kind + ":" + item.path;
    if (sent.has(key)) continue;
    sent.add(key);
    const result = yield* Effect.tryPromise({
      try: async (signal) => {
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify([payload(item)]),
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        });
        if (!response.ok) return "retry";
        const json = (await response.json()) as {
          data?: { status: string; details?: { error?: string } }[];
        };
        const ticket = json.data?.[0];
        if (ticket?.details?.error === "DeviceNotRegistered") return "remove";
        return ticket?.status === "ok" ? "ok" : "retry";
      },
      catch: () => "retry" as const,
    }).pipe(Effect.match({ onSuccess: (result) => result, onFailure: (reason) => reason }));
    const owned = and(eq(mobilePush.sessionId, item.sessionId), eq(mobilePush.token, item.token));
    if (result === "remove") yield* db.use((client) => client.delete(mobilePush).where(owned));
    if (result === "retry") {
      yield* Effect.logWarning("Mobile push unavailable, retrying delivery");
      yield* db.use((client) =>
        client
          .update(mobilePush)
          .set({ checkedAt: sql`${item.since}::timestamptz` })
          .where(and(owned, sql`${mobilePush.checkedAt}=${item.until}::timestamptz`)),
      );
    }
  }
});
export const MobilePushLive = Layer.effectDiscard(
  dispatch().pipe(
    Effect.catch((error) => Effect.logError("Notification delivery failed", error._tag)),
    Effect.repeat(Schedule.spaced("20 seconds")),
    Effect.forkScoped,
  ),
);
