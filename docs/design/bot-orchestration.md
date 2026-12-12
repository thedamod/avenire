# Bot orchestration

A bot is a persistent identity. A thread belongs to a bot and contains its conversation. A run is work admitted for that bot. A scheduled Cloud task retains its definition and stamps its bot identity on each run. Existing threads, tasks, and runs belong to Ava by default.

## Execution

The web chat endpoint submits a command, returns the run ID, and tails the journal. Retrying the same request with the same optional idempotency key returns the same run. A client can replay it with `GET /api/ruth/chat?runId=<id>`. Disconnecting only closes the stream. The existing Stop action sends `DELETE /api/ruth/chat` for the specific run.

Run the existing web worker alongside the web app. It executes chat turns with the same AI SDK adapter and owns the chat and Cloud executors. Both queues claim work under the same user-row lock and admit one active run per bot. Cloud also reserves the user's existing persistent box. Chat approvals and questions release the execution slot. A stopped running turn holds its slot until its executor settles or its lease expires.

The journal records admission, handoffs, returned child results, status, and stream chunks. Chat transcript writes and event writes are fenced by the worker lease. An expired chat turn that could have already called a tool is interrupted and can be retried by the user. Existing Cloud runs retain their tool journal and checkpoint recovery.

## Delegation

The command receipt, child-thread linkage, and durable completion delivery follow T3 Code's orchestration v2. An Ava executor can create a child thread and enqueue work with an explicit brief. The child receives its own bot identity and thread and starts with approval bypass off. The parent yields its slot while child work runs. Each child result is recorded once and the parent is automatically queued with the complete set of results.

The production worker exposes `delegate_specialist` to the primary bot when delegation is on and at least one specialist accepts requests. It validates the target against the owner's saved profiles. Each child gets a brief and the parent's page and retrieval scope. Children cannot delegate again. The parent can request up to eight children before synthesis.

When a specialist asks a question or requests approval, the parent conversation shows a link to the original request. The user answers in the specialist thread. The matching assistant message ID ties the answer to its paused run, including follow-up questions. Approval stays in the original thread. After all children settle, the worker supplies their results to the parent as evidence and continues the original assistant message without resubmitting the user's request.

## Bot navigation and identity

Open the bot picker on Home or in a chat. On phones, open the glass navigation drawer or tap the chat avatar. Choosing a bot opens its activity and routines. Starting a chat creates a separate thread, carries forward the selected notebook, and leaves Full access off. The original chat keeps its owner. Older clients that omit the bot ID create Ava threads and routines.

Settings → Bots and the picker share the same editor. Bot profiles live in the owner's settings. Renaming a bot preserves its ID, history and schedules. Custom IDs must match the shared schema and resolve to a saved profile before creating a thread or routine. Chat and scheduled work use the profile's study instructions. Reports live in the user's shared Cloud thread. Computer shows recent Cloud sessions and network policy per routine.

## Comparison with T3 Code v2

Both systems record commands, link child work, journal events, escalate questions and deliver terminal results to the parent. Avenire limits handoffs to one generation. T3 Code also exposes status and cancellation to the model and supports provider continuation after a restart. Avenire interrupts expired chat leases when replay could repeat a side effect. Cloud has separate checkpoint recovery.

## Verify

Apply migrations to a disposable PostgreSQL database with pgvector, then run:

```sh
BOT_ORCHESTRATION_TEST_DATABASE_URL=<disposable-database-url> \
  pnpm --filter @avenire/ai exec vp test run --config ../../vite.config.ts src/orchestration/orchestration.test.ts
```
