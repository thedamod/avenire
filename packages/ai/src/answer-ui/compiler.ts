import { AnswerElement, type AnswerNode, type AnswerUI } from "@avenire/contracts";
import * as Schema from "effect/Schema";
import { closing, delimited, tag } from "./lexer.ts";

const shapes = new Set(["Line", "Circle", "Label", "Path"]);
const containers = new Set(["Stack", "Row"]);
const element = Schema.is(AnswerElement);
export const MAX_REGION_LENGTH = 32_768;

export function compileRegion(
  source: string,
  regionId: string,
  revision: number,
  final: boolean,
): AnswerUI {
  const header = tag(source);
  const label =
    typeof header?.props.label === "string"
      ? header.props.label.slice(0, 256)
      : "Interactive answer";
  const fallback =
    typeof header?.props.fallback === "string"
      ? header.props.fallback
      : "Interactive answer unavailable.";
  const nodes: AnswerNode[] = [];
  let js = "";
  const response = (status: AnswerUI["status"]): AnswerUI => ({
    version: 1,
    regionId,
    ...(typeof header?.props.stateGroup === "string" &&
    /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/u.test(header.props.stateGroup)
      ? { stateGroup: header.props.stateGroup }
      : {}),
    revision,
    label,
    fallback,
    status,
    js: status === "fallback" ? "" : js,
    nodes: status === "fallback" ? [] : nodes,
  });
  const pending = () => response(final ? "fallback" : "streaming");
  if (!header || header.name !== "UI") return pending();
  if (header.self || source.length > MAX_REGION_LENGTH) return response("fallback");
  let index = header.length;
  index += /^\s*/u.exec(source.slice(index))![0].length;
  const codeStart = /^:::js[ \t]*\r?\n/u.exec(source.slice(index));
  if (codeStart) {
    index += codeStart[0].length;
    const codeEnd = /(?:^|\n):::[ \t]*\r?\n/u.exec(source.slice(index));
    if (!codeEnd) return pending();
    js = source.slice(index, index + codeEnd.index).trim();
    if (js.length > 8192) return response("fallback");
    index += codeEnd.index + codeEnd[0].length;
  }
  const stack: AnswerNode[] = [];
  while (index < source.length) {
    const rest = source.slice(index);
    const container = stack.at(-1);
    const parent = container?.id ?? null;
    const appendText = (value: string | { expr: string }): boolean => {
      if (container?.type !== "Text") {
        if (container && !containers.has(container.type)) return false;
        nodes.push({ id: String(index), parent, type: "Text", props: { value } });
        return true;
      }
      const previous = container.props.value;
      if (previous === undefined) {
        (container.props as Record<string, typeof value>).value = value;
        return true;
      }
      const expression = (piece: typeof value) =>
        typeof piece === "string" ? JSON.stringify(piece) : `(${piece.expr})`;
      const expr = `"" + ${expression(previous)} + ${expression(value)}`;
      if (expr.length > 2048) return false;
      (container.props as Record<string, typeof value>).value = { expr };
      return true;
    };
    const id = String(index);
    const close = closing.exec(rest);
    if (close) {
      if (close[1] === "UI" && stack.length === 0) return response("ready");
      if (stack.pop()?.type !== close[1]) return response("fallback");
      index += close[0].length;
      continue;
    }
    if (nodes.length >= 128) return response("fallback");
    if (rest.startsWith("<")) {
      const child = tag(rest);
      if (!child) return pending();
      if (
        !element(child.name) ||
        stack.length >= 24 ||
        shapes.has(child.name) !== (container?.type === "Diagram") ||
        (container && container.type !== "Diagram" && !containers.has(container.type))
      ) {
        return response("fallback");
      }
      // These props can only come from the server's scoped lookup.
      for (const key of Object.keys(child.props)) {
        if (key === "sourceStatus" || key.startsWith("resolved")) delete child.props[key];
      }
      const node = { id, parent, type: child.name, props: child.props };
      nodes.push(node);
      if (!child.self) stack.push(node);
      index += child.length;
    } else if (rest.startsWith("{")) {
      const end = delimited(rest, 0, "{");
      if (end < 0) return pending();
      if (end > 2049) return response("fallback");
      if (!appendText({ expr: rest.slice(1, end) })) return response("fallback");
      index += end + 1;
    } else {
      const end = rest.search(/[<{]/u);
      if (end === -1) return pending();
      const value = rest.slice(0, end);
      if (value.length > 2048) return response("fallback");
      if ((value.trim() || container?.type === "Text") && !appendText(value)) {
        return response("fallback");
      }
      index += end;
    }
  }
  return pending();
}
