import type { AnswerUI } from "@avenire/contracts";
import type { DataUIPart, TextUIPart, UIMessageChunk } from "ai";
import { compileRegion, MAX_REGION_LENGTH } from "./compiler.ts";
import { findRegionEnd } from "./lexer.ts";

type Part = TextUIPart | DataUIPart<{ "answer-ui": AnswerUI }>;

class AnswerText {
  private buffer = "";
  private region:
    | { id: string; revision: number; scans: number; previous?: AnswerUI; overflow?: boolean }
    | undefined;
  private allocateRegion: () => number;
  private code = 0;
  private indentation = 0;
  private prefix: string;

  constructor(prefix: string, allocateRegion?: () => number) {
    this.prefix = prefix.slice(0, 200);
    let count = 0;
    this.allocateRegion = allocateRegion ?? (() => count++);
  }

  push(value: string, final = false): Part[] {
    const parts: Part[] = [];
    const text = (value: string) => {
      if (!value) return;
      for (const character of value) {
        if (character === "\n" || character === "\r") this.indentation = 0;
        else if (character === " " && this.indentation >= 0) this.indentation++;
        else this.indentation = -1;
      }
      const last = parts.at(-1);
      if (last?.type === "text") last.text += value;
      else parts.push({ type: "text", text: value });
    };
    this.buffer += value;
    while (this.buffer.length > 0 || (final && this.region)) {
      if (this.region) {
        const region = this.region;
        if (!final && !value.includes(">") && this.buffer.length <= MAX_REGION_LENGTH) break;
        let close = region.overflow ? -1 : findRegionEnd(this.buffer.slice(0, MAX_REGION_LENGTH));
        const overflow =
          region.overflow ||
          (close === -1 && this.buffer.length > MAX_REGION_LENGTH) ||
          ++region.scans > 512;
        if (overflow && close === -1) close = this.buffer.indexOf("</UI>") + 5;
        const closed = close > 4;
        const end = closed ? close : this.buffer.length;
        const previous = region.previous;
        let snapshot =
          region.overflow && previous
            ? previous
            : compileRegion(
                this.buffer.slice(0, Math.min(end, MAX_REGION_LENGTH)),
                region.id,
                region.revision,
                closed || final || overflow,
              );
        if (overflow && snapshot.status !== "fallback") {
          snapshot = { ...snapshot, status: "fallback", js: "", nodes: [] };
        }
        if (snapshot.status !== "streaming" || snapshot.nodes.length > 0) {
          if (
            !previous ||
            JSON.stringify({ ...snapshot, revision: previous.revision }) !==
              JSON.stringify(previous)
          ) {
            parts.push({ type: "data-answer-ui", id: region.id, data: snapshot });
            region.previous = snapshot;
            region.revision++;
          }
        }
        if (closed || final) {
          this.buffer = this.buffer.slice(end);
          this.region = undefined;
          this.indentation = -1;
          continue;
        }
        if (overflow) {
          region.overflow = true;
          this.buffer = this.buffer.slice(-4);
        }
        break;
      }

      const special = this.buffer.search(/[`~<]/u);
      if (special === -1) {
        text(this.buffer);
        this.buffer = "";
        break;
      }
      if (special > 0) {
        text(this.buffer.slice(0, special));
        this.buffer = this.buffer.slice(special);
        continue;
      }

      const marker = this.buffer[0]!;
      if (marker === "`" || marker === "~") {
        const run = /^(?:`+|~+)/u.exec(this.buffer)![0];
        if (!final && run.length === this.buffer.length && run.length < 256) break;
        const code = marker === "`" ? run.length : -run.length;
        if ((marker === "`" || run.length >= 3) && !this.code) this.code = code;
        else if (this.code === code) this.code = 0;
        text(run);
        this.buffer = this.buffer.slice(run.length);
        continue;
      }
      if (!this.code && this.indentation >= 0 && this.indentation <= 3) {
        if (!final && "<UI".startsWith(this.buffer)) break;
        if (/^<UI(?=\s|>)/u.test(this.buffer)) {
          const index = this.allocateRegion();
          this.region = {
            id: `${this.prefix}-region-${index}`,
            revision: 0,
            scans: 0,
            ...(index >= 16 ? { overflow: true } : {}),
          };
          continue;
        }
      }
      text(marker);
      this.buffer = this.buffer.slice(1);
    }
    return parts;
  }
}

export function compileAnswerText(text: string, prefix: string): Part[] {
  return new AnswerText(prefix).push(text, true);
}

export function projectAnswerText(text: string): string {
  return compileAnswerText(text, "projection")
    .map((part) => (part.type === "text" ? part.text : `\n\n${part.data.fallback}\n\n`))
    .join("");
}

export function createAnswerUIStream(
  prefix: string,
  enabled = true,
): TransformStream<UIMessageChunk, UIMessageChunk> {
  type Controller = TransformStreamDefaultController<UIMessageChunk>;
  interface Segment {
    parser: AnswerText;
    id: string;
    piece: number;
    active: boolean;
    metadata: Extract<UIMessageChunk, { type: "text-start" }>["providerMetadata"];
  }
  const segments = new Map<string, Segment>();
  let count = 0;
  let regions = 0;
  const end = (segment: Segment, controller: Controller) => {
    if (!segment.active) return;
    controller.enqueue({
      type: "text-end",
      id: `${segment.id}-${segment.piece}`,
      ...(segment.metadata === undefined ? {} : { providerMetadata: segment.metadata }),
    });
    segment.piece++;
    segment.active = false;
  };
  const emit = (segment: Segment, value: string, final: boolean, controller: Controller) => {
    for (const part of segment.parser.push(value, final)) {
      if (part.type === "data-answer-ui" && enabled && Number(part.id?.split("-").at(-1)) < 16) {
        end(segment, controller);
        controller.enqueue(part);
      } else {
        if (part.type === "data-answer-ui" && part.data.status === "streaming") continue;
        const id = `${segment.id}-${segment.piece}`;
        if (!segment.active) {
          controller.enqueue({
            type: "text-start",
            id,
            ...(segment.metadata === undefined ? {} : { providerMetadata: segment.metadata }),
          });
          segment.active = true;
        }
        controller.enqueue({
          type: "text-delta",
          id,
          delta: part.type === "text" ? part.text : `\n\n${part.data.fallback}\n\n`,
        });
      }
    }
    if (final) end(segment, controller);
  };
  const finish = (controller: Controller) => {
    for (const segment of segments.values()) emit(segment, "", true, controller);
    segments.clear();
  };
  return new TransformStream({
    transform(chunk, controller) {
      if (chunk.type === "text-start") {
        const id = `${prefix.slice(0, 180)}-text-${count++}`;
        segments.set(chunk.id, {
          parser: new AnswerText(id, () => regions++),
          id,
          piece: 0,
          active: false,
          metadata: chunk.providerMetadata,
        });
      } else if (chunk.type === "text-delta" || chunk.type === "text-end") {
        const segment = segments.get(chunk.id);
        if (!segment) return;
        if (chunk.providerMetadata !== undefined) segment.metadata = chunk.providerMetadata;
        if (chunk.type === "text-delta") emit(segment, chunk.delta, false, controller);
        else {
          emit(segment, "", true, controller);
          segments.delete(chunk.id);
        }
      } else {
        if (
          chunk.type === "finish" ||
          chunk.type === "abort" ||
          chunk.type === "error" ||
          chunk.type === "finish-step"
        )
          finish(controller);
        controller.enqueue(chunk);
      }
    },
    flush: finish,
  });
}
