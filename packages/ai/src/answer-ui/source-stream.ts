import { AnswerUI } from "@avenire/contracts";
import type { UIMessageChunk } from "ai";
import * as Schema from "effect/Schema";
import type { ResolveAnswerSource, ResolvedAnswerSource } from "./source-lookup.ts";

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

/** Resolve Source nodes independently of model output, preserving node and region identity. */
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
          if (node.type !== "Source") return node;
          const { query, ...props } = node.props;
          const text = sourceQuery(query);
          if (!text) return { ...node, props };
          const lookup = lookups.get(text);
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

      const startLookup = (query: string) => {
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
            abort.signal.aborted ? undefined : resolve(query, abort.signal),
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
              const queries = new Set(
                snapshot.nodes
                  .flatMap((node) =>
                    node.type === "Source" ? [sourceQuery(node.props.query)] : [],
                  )
                  .filter(Boolean),
              );
              for (const query of queries) startLookup(query);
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
