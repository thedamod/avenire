# Bot orchestration

A bot is a persistent identity. A thread belongs to a bot and contains its conversation. A run is work admitted for that bot. A scheduled Cloud task retains its definition and stamps its bot identity on each run. Existing threads, tasks, and runs belong to Ava by default.

## Execution

The web chat endpoint submits a command, returns the run ID, and tails the journal. Retrying the same request with the same optional idempotency key returns the same run. A client can replay it with `GET /api/ruth/chat?runId=<id>`. Disconnecting only closes the stream. The existing Stop action sends `DELETE /api/ruth/chat` for the specific run.

Run the existing web worker alongside the web app. It executes chat turns with the same AI SDK adapter and owns the chat and Cloud executors. Both queues claim work under the same user-row lock and admit one active run per bot. Cloud also reserves the user's existing persistent box. Chat approvals and questions release the execution slot. A stopped running turn holds its slot until its executor settles or its lease expires.

The journal records admission, handoffs, returned child results, status, and stream chunks. Chat transcript writes and event writes are fenced by the worker lease. An expired chat turn that could have already called a tool is interrupted and can be retried by the user. Existing Cloud runs retain their tool journal and checkpoint recovery.

## Delegation

The command receipt, child-thread linkage, and durable completion delivery follow T3 Code's orchestration v2. An Ava executor can create a child thread and enqueue work with an explicit brief. The child receives its own bot identity and thread and starts with approval bypass off. The parent yields its slot while child work runs. Each child result is recorded once and the parent is automatically queued with the complete set of results.

The executor can query source-linked chat results and scheduled-run summaries. Ava can read across bots for her user. Other bot identities can query their own work. The worker in this PR registers Ava as its sole production executor. The delegation path and specialist isolation run against deterministic executors in the PostgreSQL tests. The future bot UI and model-facing delegation, memory recall, and morning report composition use these server APIs.

## Verify

Apply migrations to a disposable PostgreSQL database with pgvector, then run:

```sh
BOT_ORCHESTRATION_TEST_DATABASE_URL=<disposable-database-url> \
  pnpm --filter @avenire/ai exec vp test run --config ../../vite.config.ts src/orchestration/orchestration.test.ts
```
