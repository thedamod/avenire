import * as Schema from "effect/Schema";

const short = Schema.String.check(Schema.isMaxLength(256));
const expression = Schema.String.check(Schema.isMaxLength(2048));
export const AnswerElement = Schema.Literals([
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
const AnswerNode = Schema.Struct({
  id: short,
  parent: Schema.NullOr(short),
  type: AnswerElement,
  props: Schema.Record(short, Schema.Union([expression, Schema.Struct({ expr: expression })])),
});
export type AnswerNode = typeof AnswerNode.Type;
export const AnswerUI = Schema.Struct({
  version: Schema.Literal(1),
  regionId: short,
  stateGroup: Schema.optionalKey(short),
  revision: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  status: Schema.Literals(["streaming", "ready", "fallback"]),
  label: short,
  fallback: expression,
  js: Schema.String.check(Schema.isMaxLength(8192)),
  nodes: Schema.Array(AnswerNode).check(Schema.isMaxLength(128)),
});
export type AnswerUI = typeof AnswerUI.Type;
