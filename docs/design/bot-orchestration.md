# Bot orchestration

A bot is a persistent identity. A thread belongs to a bot and contains its conversation. A run is work admitted for that bot. A scheduled Cloud task retains its definition and stamps its bot identity on each run. Existing threads, tasks, and runs belong to Ava by default.

## Execution

The web chat endpoint submits a command, returns the run ID, and tails the journal. Retrying the same request with the same optional idempotency key returns the same run. A client can replay it with `GET /api/ruth/chat?runId=<id>`. Disconnecting only closes the stream. The existing Stop action sends `DELETE /api/ruth/chat` for the specific run.

Run the existing web worker alongside the web app. It executes chat turns with the same AI SDK adapter and owns the chat and Cloud executors. Both queues claim work under the same user-row lock and admit one active run per bot. Cloud also reserves the user's existing persistent box. Chat approvals and questions release the execution slot. A stopped running turn holds its slot until its executor settles or its lease expires.

The journal records admission, handoffs, returned child results, status, and stream chunks. Chat transcript writes and event writes are fenced by the worker lease. An expired chat turn that could have already called a tool is interrupted and can be retried by the user. Existing Cloud runs retain their tool journal and checkpoint recovery.

## Delegation

The command receipt, child-thread linkage, and durable completion delivery follow T3 Code's orchestration v2. An Ava executor can create a child thread and enqueue work with an explicit brief. The child receives its own bot identity and thread and starts with approval bypass off. The parent yields its slot while child work runs. Each child result is recorded once and the parent is automatically queued with the complete set of results.

The executor can query source-linked chat results and scheduled-run summaries. Ava can read across bots for her user. Other bot identities can query their own work. The production chat worker accepts direct requests for Ava and Researcher. The store's delegation path and specialist isolation run against deterministic executors in the PostgreSQL tests.

## Bot navigation and identity

Open the bot picker on Home or in a chat. On phones, open the glass navigation drawer or tap the chat avatar. Choosing a bot opens its activity and routines. Starting a chat creates a separate thread, carries forward the selected notebook, and leaves Full access off. The original chat keeps its owner. Older clients that omit the bot ID create Ava threads and routines.

The server restricts new identities to the shared ChatBot schema. Researcher uses the same model registry and tool approval policy with instructions to compare original sources. Scheduled runs use the identity stamped on the run. Reports still live in the user's shared Cloud thread. Computer shows recent Cloud sessions and each routine's network policy. There is no manual box power control.

## Comparison with T3 Code v2

Both systems record commands, link child work to a parent, journal events, and deliver terminal results. T3 Code also exposes delegation, status and cancellation to the model, routes child questions to the parent and supports provider continuation after a restart. Avenire's chat worker only accepts chat inputs. There is no live delegation tool or child-question relay, and the production executor does not inject returned results on parent resumption. Expired chat leases interrupt the turn. Cloud has its own checkpoint recovery. The bot selector starts direct work and does not initiate automatic delegation.

## Verify

Apply migrations to a disposable PostgreSQL database with pgvector, then run:

```sh
BOT_ORCHESTRATION_TEST_DATABASE_URL=<disposable-database-url> \
  pnpm --filter @avenire/ai exec vp test run --config ../../vite.config.ts src/orchestration/orchestration.test.ts
```
