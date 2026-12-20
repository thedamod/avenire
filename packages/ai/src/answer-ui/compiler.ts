import { AnswerElement, type AnswerNode, type AnswerUI } from "@avenire/contracts";
import * as Schema from "effect/Schema";
import { closing, declarationBlock, delimited, tag } from "./lexer.ts";

const shapes = new Set(["Line", "Circle", "Label", "Path", "Point", "Group"]);
const containers = new Set([
  "Stack",
  "Row",
  "Box",
  "Grid",
  "Overlay",
  "Hint",
  "Disclosure",
  "For",
  "Gallery",
]);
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
  const stack: AnswerNode[] = [];
  while (index < source.length) {
    const rest = source.slice(index);
    const container = stack.at(-1);
    const layout = stack.findLast((item) => item.type !== "For")?.type;
    const graphical = layout === "Diagram" || layout === "Group";
    const textContainer =
      container?.type === "Text" || container?.type === "RichText" || container?.type === "Math";
    if (!textContainer && /^\s*:::js/u.test(rest)) {
      const start = index + rest.indexOf(":::js");
      const block = declarationBlock(source, start);
      if (!block) return pending();
      if (block.text) js += (js ? "\n;\n" : "") + block.text;
      if (js.length > 8192) return response("fallback");
      index = block.next;
      continue;
    }
    const parent = container?.id ?? null;
    const appendText = (value: string | { expr: string }): boolean => {
      if (!container || !textContainer) {
        if (graphical || layout === "Gallery" || (container && !containers.has(container.type)))
          return false;
        nodes.push({
          id: String(index),
          parent,
          type: typeof value === "string" && /[*_\x60$#\[]/u.test(value) ? "RichText" : "Text",
          props: { value },
        });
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
        (child.name !== "For" && shapes.has(child.name) !== graphical) ||
        (layout === "Gallery" && child.name !== "Image" && child.name !== "For") ||
        (container &&
          container.type !== "Diagram" &&
          container.type !== "Group" &&
          !containers.has(container.type))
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
      const end = textContainer ? rest.search(/[<{]/u) : rest.search(/[<{]|:::js/u);
      if (end === -1) return pending();
      const value = rest.slice(0, end);
      if (value.length > 2048) return response("fallback");
      if ((value.trim() || textContainer) && !appendText(value)) {
        return response("fallback");
      }
      index += end;
    }
  }
  return pending();
}
