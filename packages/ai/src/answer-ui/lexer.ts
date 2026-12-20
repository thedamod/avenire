const opening = /^<([A-Za-z]+)(?=\s|\/?>)/u;
export const closing = /^<\/([A-Za-z]+)\s*>/u;

export function delimited(source: string, start: number, opening: string): number {
  const end = opening === "{" ? "}" : opening;
  let depth = 1;
  for (let index = start + 1; index < source.length; index++) {
    const char = source[index]!;
    if (opening !== "{" && char === "\\") {
      index++;
    } else if (char === end && --depth === 0) {
      return index;
    } else if (opening === "{") {
      if (char === "{") depth++;
      if (char === '"' || char === "'" || char === "`") {
        index = delimited(source, index, char);
        if (index === -1) return -1;
      }
    }
  }
  return -1;
}

export function tag(source: string) {
  const name = opening.exec(source)?.[1];
  if (!name) return undefined;
  let index = name.length + 1;
  const props: Record<string, string | { expr: string }> = Object.create(null);
  while (index < source.length) {
    index += /^\s*/u.exec(source.slice(index))![0].length;
    if (source[index] === ">") return { name, props, length: index + 1, self: false };
    if (source.startsWith("/>", index)) return { name, props, length: index + 2, self: true };
    const attribute = /^([A-Za-z][\w-]{0,255})\s*=\s*/u.exec(source.slice(index));
    if (!attribute || Object.hasOwn(props, attribute[1]!)) return undefined;
    index += attribute[0].length;
    const quote = source[index];
    if (quote !== '"' && quote !== "'" && quote !== "{") return undefined;
    const end = delimited(source, index, quote);
    if (end === -1) return undefined;
    const value = source.slice(index + 1, end);
    if (value.length > 2048) return undefined;
    props[attribute[1]!] = quote === "{" ? { expr: value } : value.replace(/\\([\\'"])/gu, "$1");
    index = end + 1;
  }
}

/** Read only complete declaration blocks. A partial script is never treated as markup. */
export function declarationBlock(source: string, start: number) {
  const open = /^:::js[ \t]*\r?\n/u.exec(source.slice(start));
  if (!open) return undefined;
  const body = start + open[0].length;
  const end = /(?:^|\n)[ \t]*:::[ \t]*\r?\n/u.exec(source.slice(body));
  if (!end) return null;
  return {
    text: source.slice(body, body + end.index).trim(),
    next: body + end.index + end[0].length,
  };
}

/** Find the outer closing tag, accounting for incomplete attributes and expressions. */
export function findRegionEnd(source: string): number {
  let index = tag(source)?.length ?? 0;
  while (index < source.length) {
    const rest = source.slice(index);
    if (rest.startsWith(":::js")) {
      const block = declarationBlock(source, index);
      if (block === null) return -1;
      if (block) {
        index = block.next;
        continue;
      }
    }
    if (rest.startsWith("</UI>")) return index + 5;
    if (/^<[A-Za-z]/u.test(rest)) {
      // A closer inside a quoted attribute must not terminate the region even
      // if the opening tag is incomplete or contains an invalid attribute.
      index++;
      while (index < source.length && source[index] !== ">") {
        const char = source[index]!;
        if (char === '"' || char === "'" || char === "{") {
          const end = delimited(source, index, char);
          if (end === -1) return -1;
          index = end;
        }
        index++;
      }
    } else if (rest.startsWith("{")) {
      const end = delimited(source, index, "{");
      if (end === -1) return -1;
      index = end;
    }
    index++;
  }
  return -1;
}
