import { AnswerUI, type AnswerNode } from "@avenire/contracts";
import type { UIMessageChunk } from "ai";
import * as Schema from "effect/Schema";
import type { ResolveAnswerSource, ResolvedAnswerSource, ResourceKind } from "./source-lookup.ts";

const isAnswerUI = Schema.is(AnswerUI);
const MAX_QUERIES = 4;
const TIMEOUT_MS = 2_000;

interface Lookup {
  status: "loading" | "missing" | "resolved";
  abort: AbortController;
  settled: Promise<void>;
  source?: ResolvedAnswerSource;
}

interface Region {
  snapshot: AnswerUI;
  revision: number;
  queries: Set<string>;
}

const sourceQuery = (value: unknown) =>
  typeof value === "string" ? value.trim().replace(/\s+/gu, " ").slice(0, 256) : "";

function requestFor(node: AnswerNode) {
  const kind = node.type;
  if (kind !== "Source" && kind !== "Image" && kind !== "Audio") return undefined;
  const text = sourceQuery(node.props.query);
  return { kind, text, key: JSON.stringify([kind, text]) };
}

/** Resolve Source and media nodes independently of model output, preserving node and region identity. */
export function enrichAnswerUISources(
  stream: ReadableStream<UIMessageChunk>,
  resolve: ResolveAnswerSource,
): ReadableStream<UIMessageChunk> {
  const reader = stream.getReader();
  const regions = new Map<string, Region>();
  const lookups = new Map<string, Lookup>();
  let cancelled = false;

  const stop = () => {
    for (const lookup of lookups.values()) lookup.abort.abort();
  };

  return new ReadableStream<UIMessageChunk>({
    start(controller) {
      const emit = (region: Region) => {
        const nodes = region.snapshot.nodes.map((node) => {
          const request = requestFor(node);
          if (!request) return node;
          const { query: _query, ...props } = node.props;
          if (!request.text && request.kind === "Source") return { ...node, props };
          const lookup = lookups.get(request.key);
          const source = lookup?.source;
          return {
            ...node,
            props: {
              ...props,
              sourceStatus: lookup?.status ?? "missing",
              ...(source
                ? {
                    chunkId: source.chunkId,
                    resolvedFileId: source.fileId,
                    resolvedTitle: source.title,
                    ...(source.kind ? { resolvedKind: source.kind } : {}),
                    ...(source.startSec === undefined
                      ? {}
                      : { resolvedStartSec: String(source.startSec) }),
                    ...(source.page === undefined ? {} : { resolvedPage: String(source.page) }),
                  }
                : {}),
            },
          };
        });
        controller.enqueue({
          type: "data-answer-ui",
          id: region.snapshot.regionId,
          data: { ...region.snapshot, revision: region.revision++, nodes },
        });
      };

      const startLookup = (query: string, text: string, kind: ResourceKind) => {
        if (lookups.has(query) || lookups.size >= MAX_QUERIES) return;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
        const lookup: Lookup = { status: "loading", abort, settled: Promise.resolve() };
        lookups.set(query, lookup);
        const deadline = new Promise<undefined>((done) => {
          abort.signal.addEventListener("abort", () => done(undefined), { once: true });
        });
        lookup.settled = Promise.race([
          Promise.resolve().then(() =>
            abort.signal.aborted
              ? undefined
              : kind === "Source"
                ? resolve(text, abort.signal)
                : resolve(text, abort.signal, kind),
          ),
          deadline,
        ])
          .catch(() => undefined)
          .then((source) => {
            clearTimeout(timer);
            lookup.status = source ? "resolved" : "missing";
            if (source) lookup.source = source;
            if (!cancelled) {
              for (const region of regions.values()) {
                if (region.queries.has(query)) emit(region);
              }
            }
          });
      };

      const waitForLookups = () =>
        Promise.all([...lookups.values()].map((lookup) => lookup.settled));

      const pump = async () => {
        try {
          while (!cancelled) {
            const { done, value } = await reader.read();
            if (done || cancelled) break;
            if (value.type === "data-answer-ui" && isAnswerUI(value.data)) {
              const snapshot = value.data;
              const existing = regions.get(snapshot.regionId);
              const queries = new Set<string>();
              for (const node of snapshot.nodes) {
                const request = requestFor(node);
                if (!request?.text) continue;
                queries.add(request.key);
                startLookup(request.key, request.text, request.kind);
              }
              const region = {
                snapshot,
                revision: existing?.revision ?? snapshot.revision,
                queries,
              };
              regions.set(snapshot.regionId, region);
              emit(region);
              continue;
            }
            if (value.type === "abort" || value.type === "error") stop();
            if (value.type === "finish" || value.type === "abort" || value.type === "error") {
              await waitForLookups();
            }
            if (!cancelled) controller.enqueue(value);
          }
          await waitForLookups();
          if (!cancelled) controller.close();
        } catch (error) {
          stop();
          await waitForLookups();
          if (!cancelled) controller.error(error);
        } finally {
          reader.releaseLock();
        }
      };
      void pump();
    },
    async cancel(reason) {
      cancelled = true;
      stop();
      await reader.cancel(reason);
    },
  });
}

/** Cloud finalization uses the same scoped lookup and freezes only the final revisions. */
export async function resolveReportFigures(
  regions: readonly { type: "data-answer-ui"; data: AnswerUI; id?: string }[],
  resolve: ResolveAnswerSource,
  signal?: AbortSignal,
) {
  const latest = new Map<string, AnswerUI>();
  const stream = enrichAnswerUISources(
    new ReadableStream<UIMessageChunk>({
      start(controller) {
        for (const region of regions) controller.enqueue(region);
        controller.close();
      },
    }),
    resolve,
  );
  const reader = stream.getReader();
  const abort = () => {
    void reader.cancel();
  };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    if (signal?.aborted) abort();
    while (!signal?.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.type === "data-answer-ui" && isAnswerUI(value.data))
        latest.set(value.data.regionId, value.data);
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    reader.releaseLock();
  }
  return latest;
}
