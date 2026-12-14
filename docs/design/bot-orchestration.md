# Bot orchestration

A bot is a persistent identity. A thread belongs to a bot and contains its conversation. A run is work admitted for that bot. A scheduled Cloud task retains its definition and stamps its bot identity on each run. Existing threads, tasks, and runs belong to Ava by default.

## Execution

The web chat endpoint submits a command, returns the run ID, and tails the journal. Retrying the same request with the same optional idempotency key returns the same run. A client can replay it with `GET /api/ruth/chat?runId=<id>`. Disconnecting only closes the stream. The existing Stop action sends `DELETE /api/ruth/chat` for the specific run.

Run the existing web worker alongside the web app. It executes chat turns with the same AI SDK adapter and owns the chat and Cloud executors. Both queues claim work under the same user-row lock and admit one active run per bot. Cloud also reserves the user's existing persistent box. Chat approvals and questions release the execution slot. A stopped running turn holds its slot until its executor settles or its lease expires.

The journal records admission, handoffs, returned child results, status, and stream chunks. Chat transcript writes and event writes are fenced by the worker lease. An expired chat turn that could have already called a tool is interrupted and can be retried by the user. Existing Cloud runs retain their tool journal and checkpoint recovery.

## Delegation

The command receipt, child-thread linkage, and durable completion delivery follow T3 Code's orchestration v2. An Ava executor can create a child thread and enqueue work with an explicit brief. The child receives its own bot identity and thread and starts with approval bypass off. The parent yields its slot while child work runs. Each child result is recorded once and the parent is automatically queued with the complete set of results.

Ava can call `delegate_specialist` when delegation is enabled. A delegated specialist can hand off work to another enabled specialist. Each child receives a self-contained brief, the original page and retrieval scope, and its own thread with Full access off. A branch can run four handoffs deep. No bot can appear twice in the same branch. The worker admits up to eight children per parent and sixteen descendants per request.

The model can call `task_status` and `task_cancel` for direct children of its own thread. The worker checks both the current lease and thread ownership. Stop propagates down the selected branch and includes a pending reply to a specialist. Completed work stays in the journal.

When a specialist asks a question or requests approval, the parent conversation shows a link to the original request. The user answers in the specialist thread. The matching assistant message ID ties the answer to its paused run, including follow-up questions. Approval stays in the original thread. After all children settle, the worker supplies their results to the parent as evidence and continues the original assistant message without resubmitting the user's request.

## Bot navigation and identity

The Home prompt always starts with Ava. To start directly with a specialist, open Bots beside Activity on desktop or open navigation on a phone. In a conversation, use the bot avatar. Choosing a bot opens its activity and routines. Starting a chat creates a separate thread, carries forward the selected notebook, and leaves Full access off. The original chat keeps its owner. Older clients that omit the bot ID create Ava threads and routines.

Settings → Bots and the picker share the same editor. Bot profiles live in the owner's settings. Renaming a bot preserves its ID, history and schedules. Custom IDs must match the shared schema and resolve to a saved profile before creating a thread or routine. Chat and scheduled work use the profile's study instructions. Reports live in the user's shared Cloud thread. Computer shows recent Cloud sessions and network policy per routine. While open on a running session it requests a fresh, read-only frame every three seconds. The server verifies the owner, worker lease and running Daytona sandbox. Opening this view never starts a computer.

## Routines

Choose **New routine** on Home or Activity, write one instruction and select **Create routine**. Ava owns the routine. A user can also schedule directly from a specialist’s profile. The name comes from the first sentence unless the user supplies one under More options. New morning routines include captures and uploads from the previous 24 hours. Existing calendar-day selections keep their original window.

In chat, the top-level bot can propose a routine with `schedule_routine`. The confirmation includes its prompt, source selection, time zone and ready time. Even Full access requires confirmation. Replaying the same approved call returns the original routine. The scheduler starts work two hours before the requested delivery time.

For a fresh Ava routine, the worker may assign one eligible specialist to execute the run. Ava handles the run if the choice is unavailable, ambiguous or busy. The worker checks eligibility and the lease before saving the executor. Both profiles show the session. Direct specialist routines, the built-in digest, ad hoc runs and checkpoint recovery skip routing.

## Mobile notifications

Apply migration 0017 before starting the worker. Build the native app with the Expo notifications plugin and configure push credentials for its EAS project. Android builds read the Firebase configuration from the EAS file variable `GOOGLE_SERVICES_JSON`. Permission comes from onboarding or Settings. Registration belongs to the signed-in session and is removed on sign-out. The worker checks enabled morning reports, pending approvals, bot questions and failed Cloud runs. Push messages contain a generic summary and an in-app destination. They omit study content.

## Comparison with T3 Code v2

Both systems record commands, link child work, journal events, escalate questions and deliver terminal results to the parent. Both support nested delegation, status and cancellation. Avenire parks a parent after dispatch and resumes it after its children settle. T3 Code also supports provider continuation after a restart. Avenire interrupts expired chat leases when replay could repeat a side effect. Cloud has separate checkpoint recovery.

## Verify

Apply migrations to a disposable PostgreSQL database with pgvector, then run:

```sh
BOT_ORCHESTRATION_TEST_DATABASE_URL=<disposable-database-url> \
  pnpm --filter @avenire/ai exec vp test run --config ../../vite.config.ts src/orchestration/orchestration.test.ts
```
