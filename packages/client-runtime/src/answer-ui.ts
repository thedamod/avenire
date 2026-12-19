import type { AnswerNode, AnswerUI } from "@avenire/contracts";
import { parse, type Node } from "acorn";

export interface RenderNode {
  readonly id: string;
  readonly type: AnswerNode["type"];
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly RenderNode[];
}

type Primitive = number | boolean | string | null;
type Value = Primitive | Value[];
// Acorn accepts broader syntax than the interpreter. Every evaluated node is dispatched explicitly.
type Ast = Node & {
  body: Ast | Ast[];
  declarations: Ast[];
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
type State = Map<string, Primitive>;
type Helper = { readonly arrow: Ast; readonly scope: Scope };
type Scope = Map<string, Value | Helper>;
type Handler = (scope: Scope, state: State, value: Primitive | undefined, budget: Budget) => void;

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
]);

function invalid(): never {
  throw new Error("Invalid answer UI");
}

class Budget {
  remaining = 32_000;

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
  if (Array.isArray(value)) invalid();
  return value;
}

function isHelper(value: Value | Helper | undefined): value is Helper {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function arrowBody(arrow: Ast): Ast {
  if (
    arrow.type !== "ArrowFunctionExpression" ||
    arrow.async ||
    arrow.params.length > 4 ||
    arrow.params.some((param) => param.type !== "Identifier" || param.name === "Math")
  )
    invalid();
  const body = arrow.body as Ast;
  if (body.type === "BlockStatement") invalid();
  return body;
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
  return evaluate(body, locals, budget, depth + 1);
}

function collect(
  name: "map" | "filter" | "reduce",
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
    else if (value) result.push(item);
  }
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
      if (value === undefined || isHelper(value)) invalid();
      return value;
    }
    case "ArrayExpression":
      if (ast.elements.length > 128) invalid();
      return ast.elements.map(read);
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
      if (ast.computed) {
        const value = read(ast.object);
        const index = number(read(ast.property));
        if (!Array.isArray(value) || !Number.isInteger(index) || index < 0 || index >= value.length)
          invalid();
        return value[index]!;
      }
      const name = ast.property.name;
      if (
        ast.object.type === "Identifier" &&
        ast.object.name === "Math" &&
        Object.hasOwn(mathConstants, name)
      ) {
        return mathConstants[name as keyof typeof mathConstants];
      }
      const value = read(ast.object);
      if (name === "length" && (Array.isArray(value) || typeof value === "string"))
        return value.length;
      return invalid();
    }
    case "CallExpression": {
      const callee = ast.callee;
      if (ast.optional || ast.arguments.length > 8) invalid();
      if (callee.type === "Identifier") {
        const helper = scope.get(callee.name);
        if (!isHelper(helper)) invalid();
        return invoke(helper.arrow, helper.scope, ast.arguments.map(read), budget, depth);
      }
      if (callee.type !== "MemberExpression" || callee.computed || callee.optional) invalid();
      const name = callee.property.name;
      if (name === "map" || name === "filter" || name === "reduce") {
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
      return invalid();
    }
    default:
      return invalid();
  }
}

function declarations(data: AnswerUI, state: State, budget: Budget) {
  const scope: Scope = new Map();
  const setters = new Map<string, string>();
  const names = new Set<string>(["Math", "useState"]);
  const slots = new Set<string>();
  function bind(name: Ast) {
    if (name?.type !== "Identifier" || names.has(name.name)) invalid();
    names.add(name.name);
    return name.name;
  }
  for (const statement of program(data, data.js)) {
    if (statement.type !== "VariableDeclaration" || statement.kind !== "const") invalid();
    for (const { id, init } of statement.declarations) {
      if (id.type === "Identifier") {
        const name = bind(id);
        if (init?.type === "ArrowFunctionExpression") {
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
      const initial = primitive(evaluate(init.arguments[0]!, scope, budget));
      const existing = state.get(slot);
      const value =
        existing !== undefined && typeof existing === typeof initial ? existing : initial;
      slots.add(slot);
      setters.set(setter, slot);
      state.set(slot, value);
      scope.set(slot, value);
    }
  }
  for (const slot of state.keys()) {
    if (!slots.has(slot)) state.delete(slot);
  }
  return { scope, setters };
}

function createHandler(ast: Ast, setters: ReadonlyMap<string, string>): Handler {
  const action = ast.type === "ArrowFunctionExpression" ? (ast.body as Ast) : ast;
  const param = ast.type === "ArrowFunctionExpression" ? ast.params[0] : undefined;
  if (
    ast.type === "ArrowFunctionExpression" &&
    (ast.async ||
      ast.params.length > 1 ||
      (param && param.type !== "Identifier") ||
      action.type !== "CallExpression")
  )
    invalid();
  const name = action.type === "CallExpression" ? action.callee : action;
  if (name.type !== "Identifier" || name.name === param?.name || !setters.has(name.name)) invalid();
  const slot = setters.get(name.name)!;
  if (action.type === "CallExpression" && (action.optional || action.arguments.length !== 1))
    invalid();
  return (scope, state, input, budget) => {
    const locals = new Map(scope);
    if (param && input !== undefined) locals.set(param.name, input);
    const arg = action.type === "CallExpression" ? action.arguments[0] : undefined;
    let value: Primitive;
    if (arg?.type === "ArrowFunctionExpression") {
      if (arg.async || arg.params.length !== 1 || arg.params[0]?.type !== "Identifier") invalid();
      locals.set(arg.params[0].name, state.get(slot)!);
      value = primitive(evaluate(arg.body as Ast, locals, budget));
    } else {
      value = primitive(arg ? evaluate(arg, locals, budget) : input);
    }
    if (typeof value !== typeof state.get(slot)) invalid();
    state.set(slot, value);
  };
}

function appendValue(value: Value, budget: Budget, depth = 0): Value {
  budget.spend(typeof value === "string" ? 1 + value.length : 1);
  if (depth > 8) invalid();
  if (!Array.isArray(value)) return primitive(value);
  return value.map((item) => appendValue(item, budget, depth + 1));
}

function renderSnapshot(data: AnswerUI, state: State) {
  if (
    data.version !== 1 ||
    data.status === "fallback" ||
    data.js.length > 8192 ||
    data.nodes.length > 128
  )
    invalid();
  const budget = new Budget();
  const { scope, setters } = declarations(data, state, budget);
  const handlers = new Map<string, Handler>();
  const roots: RenderNode[] = [];
  let budgetPropCount = 0;
  const nodes = new Map<
    string,
    { node: RenderNode; children: RenderNode[]; depth: number; visible: boolean }
  >();
  for (const { id, parent, type, props } of data.nodes) {
    const ancestor = parent === null ? undefined : nodes.get(parent);
    const depth = ancestor ? ancestor.depth + 1 : 0;
    if (nodes.has(id) || (parent !== null && !ancestor) || depth > 24 || !types.has(type))
      invalid();
    const output: Record<string, unknown> = Object.create(null);
    const children: RenderNode[] = [];
    let curve: Ast | undefined;
    for (const [key, prop] of Object.entries(props)) {
      if (++budgetPropCount > 2048 || key.length > 256) invalid();
      const source = typeof prop === "string" ? prop : prop?.expr;
      if (typeof source !== "string" || source.length > 2048) invalid();
      budget.spend(source.length + 1);
      if (key === "onChange" || key === "onClick") {
        if (typeof prop === "string" || handlers.has(id)) invalid();
        handlers.set(id, createHandler(expression(data, source), setters));
        output[key] = true;
      } else if (type === "Plot" && key === "y" && typeof prop !== "string") {
        curve = expression(data, source);
      } else {
        output[key] = appendValue(
          typeof prop === "string" ? source : evaluate(expression(data, source), scope, budget),
          budget,
        );
      }
    }
    if (curve) {
      const min = number(output.xMin ?? 0);
      const max = number(output.xMax ?? 10);
      const span = max - min;
      if (!Number.isFinite(span) || span <= 0) invalid();
      const locals = new Map(scope);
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
    const node = { id, type, props: output, children };
    const visible =
      ancestor?.visible !== false && output.visible !== false && output.visible !== "false";
    nodes.set(id, { node, children, depth, visible });
    if (visible) (ancestor?.children ?? roots).push(node);
    else handlers.delete(id);
  }
  return { roots, handlers, scope };
}

/** A group only publishes successful edits. A late region can declare additional local slots. */
class Edits {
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
    for (const [key, value] of next) {
      if (!Object.is(previous.get(key), value)) this.values.set(key, value);
    }
    this.version++;
    for (const notify of this.listeners) notify();
  }
}

/** One store per conversation. Group names are meaningful only within one assistant message. */
export class AnswerSessions {
  private regions = new Map<string, AnswerSession>();
  private groups = new Map<string, Edits>();

  forRegion(messageId: string, id: string, stateGroup?: string) {
    const key = JSON.stringify([messageId, id, stateGroup]);
    const saved = this.regions.get(key);
    if (saved) return saved;
    let group: Edits | undefined;
    if (stateGroup) {
      const groupKey = JSON.stringify([messageId, stateGroup]);
      group = this.groups.get(groupKey) ?? new Edits();
      this.groups.set(groupKey, group);
    }
    const session = new AnswerSession(group);
    this.regions.set(key, session);
    return session;
  }

  clear() {
    this.regions.clear();
    this.groups.clear();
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
    const state = sameRegion ? new Map(this.state) : new Map<string, Primitive>();
    for (const [key, value] of this.edits.values) state.set(key, value);
    this.data = data;
    this.version = this.getVersion();
    try {
      this.snapshot = renderSnapshot(data, state);
      this.state = state;
    } catch {
      this.snapshot = null;
      if (!sameRegion) this.state = new Map();
    }
    return this.snapshot?.roots ?? null;
  }

  dispatch(id: string, value?: number | boolean | string): void {
    if (!this.data) return;
    if (this.version !== this.getVersion()) this.render(this.data);
    const handler = this.snapshot?.handlers.get(id);
    if (!handler || !this.snapshot) return;
    const previous = this.state;
    const state = new Map(previous);
    try {
      handler(
        this.snapshot.scope,
        state,
        value === undefined ? undefined : primitive(value),
        new Budget(),
      );
      this.snapshot = renderSnapshot(this.data, state);
      this.state = state;
    } catch {
      // Failed events leave the previously rendered snapshot and local state intact.
      return;
    }
    this.version = this.getVersion() + 1;
    this.edits.commit(previous, state);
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
