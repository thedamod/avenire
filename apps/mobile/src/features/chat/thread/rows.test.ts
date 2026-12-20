import type { RuthUIMessage } from "@avenire/ai/message-types";
import type { AnswerUI } from "@avenire/contracts";
import { expect, it } from "vite-plus/test";
import { assistantRows } from "./rows";

const answer = {
  version: 1,
  regionId: "projectile",
  revision: 0,
  status: "streaming",
  label: "Launch angle",
  fallback: "At 30° the peak is 5.10 m.",
  js: "",
  nodes: [],
} satisfies AnswerUI;

const context = {
  active: true,
  figureStart: 0,
  expanded: undefined,
  timing: undefined,
  turnStartedAt: null,
};

it("preserves the position and identity of a streamed answer region", () => {
  const rowsFor = (data: AnswerUI) => {
    const message: RuthUIMessage = {
      id: "answer",
      role: "assistant",
      parts: [
        { type: "text", text: "Before" },
        { type: "data-answer-ui", id: "projectile", data },
        { type: "text", text: "After" },
      ],
    };
    return assistantRows(message, context).rows;
  };
  const rows = rowsFor(answer);
  expect(rows.map((row) => row.kind)).toEqual(["prose", "answer-ui", "prose"]);
  expect(rows[1]).not.toHaveProperty("figure");
  const updated = { ...answer, revision: 1, status: "ready" } satisfies AnswerUI;
  expect(rowsFor(updated)[1]).toEqual({ ...rows[1], data: updated });
  const fallback = { ...updated, status: "fallback" } satisfies AnswerUI;
  expect(rowsFor(fallback)[1]).toEqual({ ...rows[1], data: fallback });
});

it("keeps existing media numbering unchanged around a borderless answer", () => {
  const message: RuthUIMessage = {
    id: "mixed-figures",
    role: "assistant",
    parts: [
      { type: "file", mediaType: "image/png", url: "/notes.png" },
      { type: "data-answer-ui", id: "projectile", data: answer },
      { type: "file", mediaType: "image/png", url: "/graph.png" },
    ],
  };
  const { rows, figures } = assistantRows(message, { ...context, figureStart: 3 });
  expect(figures).toBe(2);
  expect(rows[0]).toMatchObject({ kind: "media", items: [{ figure: 4 }] });
  expect(rows[1]).toMatchObject({ kind: "answer-ui" });
  expect(rows[2]).toMatchObject({ kind: "media", items: [{ figure: 5 }] });
});
