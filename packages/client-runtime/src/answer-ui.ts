import type { AnswerNode, AnswerUI } from "@avenire/contracts";
import { parse, type Node } from "acorn";

export interface RenderNode {
  readonly id: string;
  readonly type: AnswerNode["type"];
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly RenderNode[];
}

type Primitive = number | boolean | string | null;
type RecordValue = { [key: string]: Value };
type Value = Primitive | Value[] | RecordValue;
// Acorn accepts broader syntax than the interpreter. Every evaluated node is dispatched explicitly.
type Ast = Node & {
  body: Ast | Ast[];
  declarations: Ast[];
  properties: Ast[];
  key: Ast;
  update: Ast;
  generator: boolean;
  id: Ast;
  init: Ast;
  elements: Ast[];
  params: Ast[];
  arguments: Ast[];
  name: string;
  kind: string;
  operator: string;
  value: unknown;
  argument: Ast;
  left: Ast;
  right: Ast;
  test: Ast;
  consequent: Ast;
  alternate: Ast;
  callee: Ast;
  object: Ast;
  property: Ast;
  expression: Ast;
  expressions: Ast[];
  quasis: Array<{ value: { cooked: string | null } }>;
  computed: boolean;
  optional: boolean;
  async: boolean;
};
type State = Map<string, Value>;
type Helper = { readonly arrow: Ast; readonly scope: Scope };
class Setter {
  readonly slot: string;
  constructor(slot: string) {
    this.slot = slot;
  }
}
type Scope = Map<string, Value | Helper | Setter>;
type Handler = (state: State, value: Value | undefined, budget: Budget) => void;

const math = {
  abs: Math.abs,
  acos: Math.acos,
  asin: Math.asin,
  atan: Math.atan,
  atan2: Math.atan2,
  ceil: Math.ceil,
  cos: Math.cos,
  exp: Math.exp,
  floor: Math.floor,
  hypot: Math.hypot,
  log: Math.log,
  log10: Math.log10,
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  round: Math.round,
  sign: Math.sign,
  sin: Math.sin,
  sqrt: Math.sqrt,
  tan: Math.tan,
  trunc: Math.trunc,
};
const mathConstants = { PI: Math.PI, E: Math.E };
const types = new Set<string>([
  "Stack",
  "Row",
  "Text",
  "Metric",
  "Slider",
  "Button",
  "Playback",
  "Toggle",
  "Tabs",
  "Plot",
  "Divider",
  "Source",
  "Table",
  "Diagram",
  "Circle",
  "Line",
  "Label",
  "Path",
  "BarChart",
  "Grid",
  "Box",
  "Overlay",
  "Disclosure",
  "Hint",
  "Group",
  "For",
  "RichText",
  "Math",
  "Badge",
  "Highlight",
  "Input",
  "NumberInput",
  "Checkbox",
  "Select",
  "Stepper",
  "Range",
  "Chart",
  "Point",
  "Image",
  "Gallery",
  "Audio",
  "Map",
  "Action",
]);

function invalid(): never {
  throw new Error("Invalid answer UI");
}

class Budget {
  remaining = 32_000;
  state?: State;
  readonly mutable = new WeakMap<Scope, Set<string>>();

  spend(cost = 1) {
    this.remaining -= cost;
    if (this.remaining < 0) invalid();
  }
}

// A drag recomputes values against one immutable revision. Let old trees go with their snapshots.
const parsed = new WeakMap<AnswerUI, Map<string, Ast[]>>();
function program(data: AnswerUI, source: string): Ast[] {
  const cache = parsed.get(data) ?? new Map<string, Ast[]>();
  const saved = cache.get(source);
  if (saved) return saved;
  const body = (parse(source, { ecmaVersion: 2022 }) as unknown as Ast).body as Ast[];
  cache.set(source, body);
  parsed.set(data, cache);
  return body;
}

function expression(data: AnswerUI, source: string): Ast {
  const [statement, extra] = program(data, `(${source}\n)`);
  if (!statement || extra || statement.type !== "ExpressionStatement") invalid();
  return statement.expression;
}

function number(value: unknown): number {
  if (typeof value !== "number") invalid();
  return value;
}

function primitive(value: unknown): Primitive {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.length <= 2048) return value;
  return invalid();
}

function scalar(value: Value): Primitive {
  if (value !== null && typeof value === "object") invalid();
  return value;
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === null;
}

function isHelper(
  value: Scope extends Map<string, infer Entry> ? Entry | undefined : never,
): value is Helper {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !isRecord(value) &&
    !(value instanceof Setter)
  );
}

function propertyKey(value: Value): string {
  if (typeof value !== "string" && typeof value !== "number") invalid();
  const key = String(value);
  if (key.length > 256 || ["__proto__", "constructor", "prototype"].includes(key)) invalid();
  return key;
}

function binding(ast: Ast): string {
  if (ast?.type !== "Identifier" || ["Math", "useState"].includes(ast.name)) invalid();
  return ast.name;
}

function arrowBody(arrow: Ast): Ast {
  if (
    !["ArrowFunctionExpression", "FunctionExpression", "FunctionDeclaration"].includes(
      arrow.type,
    ) ||
    arrow.async ||
    arrow.generator ||
    arrow.params.length > 4 ||
    new Set(arrow.params.map(binding)).size !== arrow.params.length
  )
    invalid();
  return arrow.body as Ast;
}

function isFunction(ast: Ast | undefined) {
  return ast && ["ArrowFunctionExpression", "FunctionExpression"].includes(ast.type);
}

function compatible(value: Value, initial: Value): boolean {
  return (
    typeof value === typeof initial &&
    (value === null) === (initial === null) &&
    Array.isArray(value) === Array.isArray(initial)
  );
}

function runStatement(
  ast: Ast,
  scopes: Scope[],
  budget: Budget,
  depth: number,
): { value: Value } | undefined {
  budget.spend();
  if (depth > 32) invalid();
  const scope = scopes[0]!;
  const run = (statement: Ast, frames = scopes) =>
    runStatement(statement, frames, budget, depth + 1);
  const read = (child: Ast) => evaluate(child, scope, budget, depth + 1);
  const assign = (name: string, value: Value) => {
    for (const frame of scopes) {
      const mutable = budget.mutable.get(frame);
      if (mutable?.has(name)) {
        for (const inner of scopes) {
          inner.set(name, value);
          if (inner === frame) break;
        }
        return;
      }
    }
    invalid();
  };
  const execute = (expr: Ast) => {
    if (expr.type === "AssignmentExpression") {
      const name = binding(expr.left);
      const value = read(expr.right);
      assign(
        name,
        expr.operator === "="
          ? value
          : binary(expr.operator.slice(0, -1), read(expr.left), value, budget),
      );
    } else if (expr.type === "UpdateExpression") {
      assign(
        binding(expr.argument),
        number(read(expr.argument)) + (expr.operator === "++" ? 1 : -1),
      );
    } else read(expr);
  };
  switch (ast.type) {
    case "EmptyStatement":
      return;
    case "BlockStatement": {
      budget.spend(scope.size);
      const block = new Map(scope);
      budget.mutable.set(block, new Set());
      for (const statement of ast.body as Ast[]) {
        const result = run(statement, [block, ...scopes]);
        if (result) return result;
      }
      return;
    }
    case "VariableDeclaration":
      if (ast.kind !== "let" && ast.kind !== "const") invalid();
      for (const { id, init } of ast.declarations) {
        const name = binding(id);
        // Block declarations have distinct names from existing bindings.
        if (scope.has(name)) invalid();
        scope.set(name, init ? read(init) : null);
        if (ast.kind === "let") budget.mutable.get(scope)?.add(name);
      }
      return;
    case "ExpressionStatement":
      execute(ast.expression);
      return;
    case "ForStatement": {
      if (ast.init?.type !== "VariableDeclaration" || !ast.test || !ast.update) invalid();
      budget.spend(scope.size);
      const frame = new Map(scope);
      budget.mutable.set(frame, new Set());
      const frames = [frame, ...scopes];
      run(ast.init, frames);
      for (let index = 0; evaluate(ast.test, frame, budget, depth + 1); index++) {
        if (index >= 128) invalid();
        const result = run(ast.body as Ast, frames);
        if (result) return result;
        const update = ast.update;
        if (update.type !== "UpdateExpression" && update.type !== "AssignmentExpression") invalid();
        runStatement(
          { ...update, type: "ExpressionStatement", expression: update },
          frames,
          budget,
          depth + 1,
        );
      }
      return;
    }
    case "IfStatement": {
      const branch = read(ast.test) ? ast.consequent : ast.alternate;
      return branch ? run(branch) : undefined;
    }
    case "ForOfStatement": {
      const list = read(ast.right);
      const [declaration, extra] = ast.left.declarations ?? [];
      if (
        !Array.isArray(list) ||
        list.length > 128 ||
        !declaration ||
        extra ||
        ast.left.type !== "VariableDeclaration" ||
        ast.left.kind !== "const"
      )
        invalid();
      const name = binding(declaration.id);
      if (scope.has(name)) invalid();
      for (const item of list) {
        budget.spend(scope.size + 1);
        const frame = new Map(scope);
        frame.set(name, item);
        const result = run(ast.body as Ast, [frame, ...scopes]);
        if (result) return result;
      }
      return;
    }
    case "ReturnStatement":
      return { value: ast.argument ? read(ast.argument) : null };
    default:
      return invalid();
  }
}

function invoke(
  arrow: Ast,
  scope: Scope,
  args: readonly Value[],
  budget: Budget,
  depth: number,
): Value {
  const body = arrowBody(arrow);
  budget.spend(scope.size + 1);
  const locals = new Map(scope);
  for (const [index, param] of arrow.params.entries()) {
    if (index >= args.length) invalid();
    locals.set(param.name, args[index]!);
  }
  if (body.type === "BlockStatement")
    return runStatement(body, [locals], budget, depth + 1)?.value ?? null;
  return evaluate(body, locals, budget, depth + 1);
}

function collect(
  name: "map" | "filter" | "reduce" | "find" | "some" | "every" | "findIndex",
  list: Value[],
  args: Ast[],
  scope: Scope,
  budget: Budget,
  depth: number,
): Value {
  const callback = args[0];
  if (!callback || args.length !== (name === "reduce" ? 2 : 1)) invalid();
  const helper = callback.type === "Identifier" ? scope.get(callback.name) : undefined;
  const arrow = isHelper(helper) ? helper.arrow : callback;
  const closure = isHelper(helper) ? helper.scope : scope;
  arrowBody(arrow);
  const run = (values: Value[]) => invoke(arrow, closure, values, budget, depth);
  if (name === "reduce") {
    let result = evaluate(args[1]!, scope, budget, depth + 1);
    for (const [index, item] of list.entries()) result = run([result, item, index, list]);
    return result;
  }
  const result: Value[] = [];
  for (const [index, item] of list.entries()) {
    const value = run([item, index, list]);
    if (name === "map") result.push(value);
    else if (name === "find" && value) return item;
    else if (name === "findIndex" && value) return index;
    else if (name === "some" && value) return true;
    else if (name === "every" && !value) return false;
    else if (name === "filter" && value) result.push(item);
  }
  if (name === "find") return null;
  if (name === "findIndex") return -1;
  if (name === "some") return false;
  if (name === "every") return true;
  return result;
}

function binary(operator: string, left: Value, right: Value, budget: Budget): Primitive {
  switch (operator) {
    case "+":
      if (typeof left === "string" || typeof right === "string") {
        const result = String(scalar(left)) + String(scalar(right));
        budget.spend(result.length);
        return primitive(result);
      }
      return number(left) + number(right);
    case "-":
      return number(left) - number(right);
    case "*":
      return number(left) * number(right);
    case "/":
      return number(left) / number(right);
    case "%":
      return number(left) % number(right);
    case "**":
      return number(left) ** number(right);
    case "<":
      return number(left) < number(right);
    case "<=":
      return number(left) <= number(right);
    case ">":
      return number(left) > number(right);
    case ">=":
      return number(left) >= number(right);
    case "==":
    case "===":
      return left === right;
    case "!=":
    case "!==":
      return left !== right;
    default:
      return invalid();
  }
}

function evaluate(ast: Ast, scope: Scope, budget: Budget, depth = 0): Value {
  budget.spend();
  if (!ast || depth > 32) invalid();
  const read = (child: Ast) => evaluate(child, scope, budget, depth + 1);

  switch (ast.type) {
    case "Literal":
      return primitive(ast.value);
    case "Identifier": {
      const value = scope.get(ast.name);
      if (value === undefined || isHelper(value) || value instanceof Setter) invalid();
      return value;
    }
    case "ArrayExpression": {
      const list: Value[] = [];
      for (const item of ast.elements) {
        if (item?.type === "SpreadElement") {
          const tail = read(item.argument);
          if (!Array.isArray(tail)) invalid();
          budget.spend(tail.length);
          list.push(...tail);
        } else list.push(read(item));
        if (list.length > 128) invalid();
      }
      return list;
    }
    case "ObjectExpression": {
      const result: RecordValue = Object.create(null);
      if (ast.properties.length > 128) invalid();
      for (const item of ast.properties) {
        budget.spend();
        if (item.type === "SpreadElement") {
          const other = read(item.argument);
          if (!isRecord(other)) invalid();
          budget.spend(Object.keys(other).length);
          Object.assign(result, other);
        } else {
          if (item.type !== "Property" || item.kind !== "init") invalid();
          const key = propertyKey(
            !item.computed && item.key.type === "Identifier" ? item.key.name : read(item.key),
          );
          result[key] = read(item.value as Ast);
        }
        if (Object.keys(result).length > 128) invalid();
      }
      return result;
    }
    case "TemplateLiteral": {
      let result = "";
      for (const [index, part] of ast.quasis.entries()) {
        if (part.value.cooked === null) invalid();
        const interpolation = ast.expressions[index];
        result = String(
          primitive(
            result + part.value.cooked + (interpolation ? String(scalar(read(interpolation))) : ""),
          ),
        );
        budget.spend(result.length);
      }
      return result;
    }
    case "ConditionalExpression":
      return read(read(ast.test) ? ast.consequent : ast.alternate);
    case "LogicalExpression": {
      const left = read(ast.left);
      switch (ast.operator) {
        case "&&":
          return left && read(ast.right);
        case "||":
          return left || read(ast.right);
        case "??":
          return left ?? read(ast.right);
        default:
          return invalid();
      }
    }
    case "UnaryExpression": {
      const value = read(ast.argument);
      switch (ast.operator) {
        case "!":
          return !value;
        case "+":
          return number(value);
        case "-":
          return -number(value);
        default:
          return invalid();
      }
    }
    case "BinaryExpression":
      return binary(ast.operator, read(ast.left), read(ast.right), budget);
    case "MemberExpression": {
      if (ast.optional) invalid();
      const name = propertyKey(ast.computed ? read(ast.property) : ast.property.name);
      if (
        !ast.computed &&
        ast.object.type === "Identifier" &&
        ast.object.name === "Math" &&
        Object.hasOwn(mathConstants, name)
      )
        return mathConstants[name as keyof typeof mathConstants];
      const value = read(ast.object);
      if (isRecord(value)) {
        if (!Object.hasOwn(value, name)) invalid();
        return value[name]!;
      }
      if (Array.isArray(value) || typeof value === "string") {
        if (name === "length") return value.length;
        const index = Number(name);
        if (String(index) === name && Number.isInteger(index) && index >= 0 && index < value.length)
          return value[index]!;
      }
      return invalid();
    }
    case "CallExpression": {
      const callee = ast.callee;
      if (ast.optional || ast.arguments.length > 8) invalid();
      if (callee.type === "Identifier") {
        const helper = scope.get(callee.name);
        if (helper instanceof Setter) {
          const state = budget.state;
          const arg = ast.arguments[0];
          if (!state || !arg || ast.arguments.length !== 1) invalid();
          const previous = state.get(helper.slot);
          if (previous === undefined) invalid();
          const callback = arg.type === "Identifier" ? scope.get(arg.name) : undefined;
          const value = isHelper(callback)
            ? invoke(callback.arrow, callback.scope, [previous], budget, depth)
            : isFunction(arg)
              ? invoke(arg, scope, [previous], budget, depth)
              : read(arg);
          updateState(state, helper.slot, value, budget);
          return null;
        }
        if (!isHelper(helper)) invalid();
        return invoke(helper.arrow, helper.scope, ast.arguments.map(read), budget, depth);
      }
      if (callee.type !== "MemberExpression" || callee.computed || callee.optional) invalid();
      const name = callee.property.name;
      if (
        name === "map" ||
        name === "filter" ||
        name === "reduce" ||
        name === "find" ||
        name === "some" ||
        name === "every" ||
        name === "findIndex"
      ) {
        const list = read(callee.object);
        if (!Array.isArray(list)) invalid();
        return collect(name, list, ast.arguments, scope, budget, depth);
      }

      if (
        callee.object.type === "Identifier" &&
        callee.object.name === "Math" &&
        Object.hasOwn(math, name)
      ) {
        const args: number[] = [];
        for (const arg of ast.arguments) {
          if (arg.type === "SpreadElement") {
            if (name !== "min" && name !== "max" && name !== "hypot") invalid();
            const list = read(arg.argument);
            if (!Array.isArray(list)) invalid();
            budget.spend(list.length);
            for (const value of list) args.push(number(value));
          } else args.push(number(read(arg)));
          if (args.length > 256) invalid();
        }
        const fn = math[name as keyof typeof math] as (...values: number[]) => number;
        return fn(...args);
      }
      if (name === "toFixed" && ast.arguments.length <= 1) {
        const args = ast.arguments.map((arg) => number(read(arg)));
        const digits = args[0] ?? 0;
        if (!Number.isInteger(digits) || digits < 0 || digits > 12) invalid();
        return number(read(callee.object)).toFixed(digits);
      }
      const value = read(callee.object);
      const args = ast.arguments.map(read);
      if (Array.isArray(value)) {
        budget.spend(value.length);
        switch (name) {
          case "slice":
            return value.slice(
              number(args[0] ?? 0),
              args[1] === undefined ? undefined : number(args[1]),
            );
          case "includes":
            return value.includes(args[0] ?? null);
          case "indexOf":
            return value.indexOf(args[0] ?? null);
          case "join":
            return primitive(value.map(scalar).join(String(scalar(args[0] ?? ","))));
        }
      }
      if (typeof value === "string") {
        budget.spend(value.length);
        const search = () => String(scalar(args[0] ?? ""));
        switch (name) {
          case "trim":
            return value.trim();
          case "toLowerCase":
            return primitive(value.toLowerCase());
          case "toUpperCase":
            return primitive(value.toUpperCase());
          case "startsWith":
            return value.startsWith(search());
          case "endsWith":
            return value.endsWith(search());
          case "includes":
            return value.includes(search());
          case "slice":
            return value.slice(
              number(args[0] ?? 0),
              args[1] === undefined ? undefined : number(args[1]),
            );
          case "split": {
            const parts = value.split(search(), 129);
            if (parts.length > 128) invalid();
            return parts;
          }
        }
      }
      return invalid();
    }
    default:
      return invalid();
  }
}

function declarations(data: AnswerUI, state: State, budget: Budget) {
  const scope: Scope = new Map();
  const names = new Set<string>(["Math", "useState"]);
  const slots = new Set<string>();
  function bind(name: Ast) {
    if (name?.type !== "Identifier" || names.has(name.name)) invalid();
    names.add(name.name);
    return name.name;
  }
  for (const statement of program(data, data.js)) {
    if (statement.type === "EmptyStatement") continue;
    if (statement.type === "FunctionDeclaration") {
      arrowBody(statement);
      budget.spend(scope.size);
      scope.set(bind(statement.id), { arrow: statement, scope: new Map(scope) });
      continue;
    }
    if (statement.type !== "VariableDeclaration" || statement.kind !== "const") invalid();
    for (const { id, init } of statement.declarations) {
      if (id.type === "Identifier") {
        const name = bind(id);
        if (init && isFunction(init)) {
          arrowBody(init);
          budget.spend(scope.size);
          scope.set(name, { arrow: init, scope: new Map(scope) });
        } else {
          scope.set(name, evaluate(init, scope, budget));
        }
        continue;
      }
      if (
        id.type !== "ArrayPattern" ||
        id.elements.length !== 2 ||
        init?.type !== "CallExpression" ||
        init.optional ||
        init.callee.type !== "Identifier" ||
        init.callee.name !== "useState" ||
        init.arguments.length !== 1
      )
        invalid();
      const slot = bind(id.elements[0]!);
      const setter = bind(id.elements[1]!);
      const initial = appendValue(evaluate(init.arguments[0]!, scope, budget), budget);
      const existing = state.get(slot);
      const value = existing !== undefined && compatible(existing, initial) ? existing : initial;
      slots.add(slot);
      scope.set(setter, new Setter(slot));
      state.set(slot, value);
      scope.set(slot, value);
    }
  }
  for (const slot of state.keys()) {
    if (!slots.has(slot)) state.delete(slot);
  }
  return scope;
}

function updateState(state: State, slot: string, value: Value, budget: Budget) {
  const previous = state.get(slot);
  if (previous === undefined || !compatible(value, previous)) invalid();
  const next = appendValue(value, budget);
  if (!equalValue(previous, next)) state.set(slot, next);
}

function createHandler(ast: Ast, scope: Scope): Handler {
  const target = ast.type === "Identifier" ? scope.get(ast.name) : undefined;
  if (ast.type === "Identifier" && !isHelper(target) && !(target instanceof Setter)) invalid();
  if (isFunction(ast)) arrowBody(ast);
  else if (ast.type !== "CallExpression" && ast.type !== "Identifier") invalid();
  return (state, input, budget) => {
    budget.state = state;
    if (target instanceof Setter) {
      if (input === undefined) invalid();
      updateState(state, target.slot, input, budget);
    } else if (isHelper(target)) {
      invoke(target.arrow, target.scope, [input ?? null], budget, 0);
    } else if (isFunction(ast)) {
      invoke(ast, scope, [input ?? null], budget, 0);
    } else evaluate(ast, scope, budget);
  };
}

function appendValue(value: unknown, budget: Budget, depth = 0): Value {
  budget.spend(typeof value === "string" ? 1 + value.length : 1);
  if (depth > 8) invalid();
  if (Array.isArray(value)) {
    if (value.length > 128) invalid();
    return value.map((item) => appendValue(item, budget, depth + 1));
  }
  if (isRecord(value) || (value && Object.getPrototypeOf(value) === Object.prototype)) {
    const entries = Object.entries(value);
    if (entries.length > 128) invalid();
    const result: RecordValue = Object.create(null);
    for (const [key, item] of entries) {
      budget.spend(key.length + 1);
      result[propertyKey(key)] = appendValue(item, budget, depth + 1);
    }
    return result;
  }
  return primitive(value);
}

function equalValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right))
    return left.length === right.length && left.every((item, i) => equalValue(item, right[i]));
  if (!isRecord(left) || !isRecord(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && equalValue(left[key], right[key]))
  );
}

function renderSnapshot(
  data: AnswerUI,
  state: State,
  previous?: { roots: RenderNode[]; nodes: ReadonlyMap<string, RenderNode> },
) {
  if (
    data.version !== 1 ||
    data.status === "fallback" ||
    data.js.length > 8192 ||
    data.nodes.length > 128
  )
    invalid();
  const budget = new Budget();
  const scope = declarations(data, state, budget);
  const handlers = new Map<string, Handler>();
  const nodes = new Map<string, RenderNode>();
  const templates = new Map<string | null, AnswerNode[]>();
  const seen = new Map<string, number>();
  for (const node of data.nodes) {
    const depth = node.parent === null ? 0 : (seen.get(node.parent) ?? 999) + 1;
    if (seen.has(node.id) || depth > 24 || !types.has(node.type)) invalid();
    seen.set(node.id, depth);
    const siblings = templates.get(node.parent) ?? [];
    siblings.push(node);
    templates.set(node.parent, siblings);
  }
  let propCount = 0;
  let expanded = 0;
  function visit(
    template: AnswerNode,
    frame: Scope,
    path: readonly string[],
    target: RenderNode[],
  ) {
    if (++expanded > 512) invalid();
    const { id: sourceId, type, props } = template;
    const id = path.length === 0 ? sourceId : JSON.stringify([sourceId, ...path]);
    const readProp = (key: string) => {
      const prop = props[key];
      if (prop === undefined) return undefined;
      const source = typeof prop === "string" ? prop : prop?.expr;
      if (typeof source !== "string" || source.length > 2048) invalid();
      budget.spend(source.length + 1);
      return typeof prop === "string" ? source : evaluate(expression(data, source), frame, budget);
    };
    if (type === "For") {
      const items = readProp("each");
      const itemName = props.as;
      const indexName = props.index;
      const trackBy = props.trackBy;
      if (
        !Array.isArray(items) ||
        typeof itemName !== "string" ||
        (indexName !== undefined && typeof indexName !== "string") ||
        (trackBy !== undefined && typeof trackBy !== "string") ||
        indexName === itemName
      )
        invalid();
      for (const name of [itemName, indexName]) {
        if (
          name !== undefined &&
          (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) || ["Math", "useState"].includes(name))
        )
          invalid();
      }
      const keys = new Set<string>();
      for (const [index, item] of items.entries()) {
        const key =
          trackBy === undefined ? index : isRecord(item) ? item[propertyKey(trackBy)] : undefined;
        if (typeof key !== "number" && typeof key !== "string") invalid();
        const token = JSON.stringify([sourceId, key]);
        if (keys.has(token)) invalid();
        keys.add(token);
        budget.spend(token.length + frame.size + 1);
        const locals = new Map(frame);
        locals.set(itemName, item);
        if (indexName !== undefined) locals.set(indexName, index);
        for (const child of templates.get(sourceId) ?? [])
          visit(child, locals, [...path, token], target);
      }
      return;
    }
    const output: Record<string, unknown> = Object.create(null);
    const children: RenderNode[] = [];
    let handler: Handler | undefined;
    let curve: Ast | undefined;
    for (const [key, prop] of Object.entries(props)) {
      if (++propCount > 2048 || key.length > 256) invalid();
      const source = typeof prop === "string" ? prop : prop?.expr;
      if (typeof source !== "string" || source.length > 2048) invalid();
      budget.spend(source.length + 1);
      if (key === "onChange" || key === "onClick") {
        if (typeof prop === "string" || handler) invalid();
        handler = createHandler(expression(data, source), frame);
        output[key] = true;
      } else if (type === "Plot" && key === "y" && typeof prop !== "string") {
        curve = expression(data, source);
      } else {
        output[key] = appendValue(
          typeof prop === "string" ? source : evaluate(expression(data, source), frame, budget),
          budget,
        );
      }
    }
    if (output.visible === false || output.visible === "false") return;
    if (curve) {
      const min = number(output.xMin ?? 0);
      const max = number(output.xMax ?? 10);
      const span = max - min;
      if (!Number.isFinite(span) || span <= 0) invalid();
      const locals = new Map(frame);
      const points: [number, number][] = [];
      // Include integer knots on short discrete domains, e.g. seasonal mass curves.
      const samples =
        Number.isInteger(min) && Number.isInteger(span) && span <= 16
          ? Math.ceil(80 / span) * span
          : 80;
      for (let i = 0; i <= samples; i++) {
        const x = min + (span * i) / samples;
        locals.set("x", x);
        const y = number(evaluate(curve, locals, budget));
        if (Number.isFinite(y)) points.push([x, y]);
      }
      if (points.length === 0) invalid();
      output.points = points;
    }
    for (const child of templates.get(sourceId) ?? []) visit(child, frame, path, children);
    const old = previous?.nodes.get(id);
    const sameProps = old && equalValue(old.props, output);
    const sameChildren =
      old &&
      old.children.length === children.length &&
      children.every((child, index) => old.children[index] === child);
    const node =
      old && old.type === type && sameProps && sameChildren
        ? old
        : {
            id,
            type,
            props: sameProps ? old.props : output,
            children: sameChildren ? old.children : children,
          };
    if (nodes.has(id)) invalid();
    nodes.set(id, node);
    if (handler) handlers.set(id, handler);
    target.push(node);
  }
  const roots: RenderNode[] = [];
  for (const root of templates.get(null) ?? []) visit(root, scope, [], roots);
  const sharedRoots =
    previous?.roots.length === roots.length &&
    roots.every((node, index) => node === previous.roots[index])
      ? previous.roots
      : roots;
  return { roots: sharedRoots, handlers, nodes };
}

/** A group only publishes successful edits. A late region can declare additional local slots. */
class Edits {
  private readonly onCommit: (() => void) | undefined;
  constructor(onCommit?: () => void) {
    this.onCommit = onCommit;
  }
  readonly values: State = new Map();
  private version = 0;
  private listeners = new Set<() => void>();
  getVersion = () => this.version;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  commit(previous: State, next: State) {
    const changes = [...next].filter(([key, value]) => !equalValue(previous.get(key), value));
    if (!changes.length) return false;
    for (const [key, value] of changes) this.values.set(key, value);
    this.publish();
    this.onCommit?.();
    return true;
  }
  replace(values: State) {
    this.values.clear();
    for (const [key, value] of values) this.values.set(key, value);
    this.publish();
  }
  private publish() {
    this.version++;
    for (const notify of this.listeners) notify();
  }
}

/** One store per conversation. Group names are meaningful only within one assistant message. */
export class AnswerSessions {
  private regions = new Map<string, AnswerSession>();
  private stores = new Map<string, Edits>();
  private listeners = new Set<() => void>();

  // The account and thread can resolve after a streaming figure becomes interactive.
  private editedBeforeSubscription = false;

  onEdit = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.editedBeforeSubscription) {
      this.editedBeforeSubscription = false;
      listener();
    }
    return () => {
      this.listeners.delete(listener);
    };
  };

  private edits(key: string) {
    let store = this.stores.get(key);
    if (!store) {
      store = new Edits(() => {
        if (!this.listeners.size) this.editedBeforeSubscription = true;
        for (const listener of this.listeners) listener();
      });
      this.stores.set(key, store);
    }
    return store;
  }

  forRegion(messageId: string, id: string, stateGroup?: string) {
    const key = JSON.stringify([messageId, id, stateGroup]);
    const saved = this.regions.get(key);
    if (saved) return saved;
    const storeKey = JSON.stringify(
      stateGroup ? ["group", messageId, stateGroup] : ["region", messageId, id],
    );
    const session = new AnswerSession(this.edits(storeKey));
    this.regions.set(key, session);
    return session;
  }

  dump(): string {
    const entries: [string, [string, Value][]][] = [];
    let size = 0;
    for (const [key, store] of [...this.stores].reverse()) {
      if (!store.values.size || store.values.size > 128 || key.length > 2048) continue;
      const entry: [string, [string, Value][]] = [key, [...store.values]];
      const length = JSON.stringify(entry).length + 1;
      if (entries.length >= 128) break;
      if (size + length > 256_000) continue;
      entries.push(entry);
      size += length;
    }
    return JSON.stringify([1, entries]);
  }

  restore(serialized: string, preserveCurrent = false): void {
    if (serialized.length > 256_016) return;
    let payload: unknown;
    try {
      payload = JSON.parse(serialized);
    } catch {
      return;
    }
    if (
      !Array.isArray(payload) ||
      payload[0] !== 1 ||
      !Array.isArray(payload[1]) ||
      payload[1].length > 128
    )
      return;
    const restored = new Map<string, State>();
    for (const entry of payload[1]) {
      if (
        !Array.isArray(entry) ||
        typeof entry[0] !== "string" ||
        entry[0].length > 2048 ||
        !Array.isArray(entry[1]) ||
        entry[1].length > 128
      )
        continue;
      try {
        const key: unknown = JSON.parse(entry[0]);
        if (
          !Array.isArray(key) ||
          key.length !== 3 ||
          !["group", "region"].includes(key[0]) ||
          key.some((part) => typeof part !== "string")
        )
          continue;
        const state: State = new Map();
        for (const pair of entry[1]) {
          if (
            !Array.isArray(pair) ||
            pair.length !== 2 ||
            typeof pair[0] !== "string" ||
            !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(pair[0]) ||
            pair[0].length > 256
          )
            continue;
          try {
            state.set(pair[0], appendValue(pair[1], new Budget()));
          } catch {
            // Other slots may still be valid.
          }
        }
        restored.set(JSON.stringify(key), state);
      } catch {
        // Skip invalid entries while retaining the remaining regions.
      }
    }
    for (const [key, values] of restored) {
      const store = this.edits(key);
      if (preserveCurrent) {
        for (const [name, value] of store.values) values.set(name, value);
      }
      store.replace(values);
    }
  }

  clear() {
    this.editedBeforeSubscription = false;
    this.regions.clear();
    this.stores.clear();
  }
}

export class AnswerSession {
  private data: AnswerUI | undefined;
  private state: State = new Map();
  private snapshot: ReturnType<typeof renderSnapshot> | null = null;
  private edits: Edits;
  private version = -1;
  constructor(edits = new Edits()) {
    this.edits = edits;
  }
  subscribe = (notify: () => void) => this.edits.subscribe(notify);
  getVersion = () => this.edits.getVersion();

  render(data: AnswerUI): readonly RenderNode[] | null {
    const sameRegion = this.data?.regionId === data.regionId;
    if (sameRegion && this.data && this.data.revision >= data.revision) {
      if (this.version === this.getVersion()) return this.snapshot?.roots ?? null;
      data = this.data;
    }
    if (this.data && !sameRegion) this.edits = new Edits();
    const state = new Map(this.edits.values);
    this.data = data;
    this.version = this.getVersion();
    try {
      this.snapshot = renderSnapshot(
        data,
        state,
        sameRegion ? (this.snapshot ?? undefined) : undefined,
      );
      this.state = state;
    } catch {
      this.snapshot = null;
      if (!sameRegion) this.state = new Map();
    }
    return this.snapshot?.roots ?? null;
  }

  dispatch(id: string, value?: number | boolean | string | number[]): void {
    if (!this.data) return;
    if (this.version !== this.getVersion()) this.render(this.data);
    const handler = this.snapshot?.handlers.get(id);
    if (!handler || !this.snapshot) return;
    const previous = this.state;
    const state = new Map(previous);
    try {
      const budget = new Budget();
      if (Array.isArray(value) && value.some((item) => typeof item !== "number")) invalid();
      handler(state, value === undefined ? undefined : appendValue(value, budget), budget);
      this.snapshot = renderSnapshot(this.data, state, this.snapshot);
      this.state = state;
    } catch {
      // Failed events leave the previously rendered snapshot and local state intact.
      return;
    }
    this.version = this.getVersion() + 1;
    if (!this.edits.commit(previous, state)) this.version = this.getVersion();
  }
}

/** Playback always starts with a user action. The host owns the timer and stops after one minute. */
export function startPlayback(interval: unknown, advance: () => void, pause: () => void) {
  const delay =
    typeof interval === "number" && Number.isFinite(interval)
      ? Math.min(5000, Math.max(250, Math.round(interval)))
      : 500;
  const timer = setInterval(advance, delay);
  const stop = () => {
    clearInterval(timer);
    clearTimeout(limit);
  };
  const limit = setTimeout(() => {
    stop();
    pause();
  }, 60000);
  return stop;
}

/** Label each integer step for short domains without crowding continuous axes. */
export function plotTicks(min: number, max: number) {
  const span = max - min;
  const divisions =
    Number.isInteger(min) && Number.isInteger(span) && span >= 3 && span <= 7 ? span : 4;
  const ticks = Array.from({ length: divisions + 1 }, (_, i) => min + span * (i / divisions));
  return [...new Set(ticks)];
}

export function sliderReading(value: string, unit: string) {
  return unit && !/^[°%‰]/.test(unit) ? value + " " + unit : value + unit;
}
