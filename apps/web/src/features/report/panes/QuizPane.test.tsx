// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { FileId } from "@avenire/contracts";
import { parseQuiz } from "@avenire/client-logic/quiz";
import QuizPane from "./QuizPane";

vi.mock("~/components/app", () => ({ FileKindIcon: () => null }));
vi.mock("~/features/sources/citation", () => ({ parseCitation: vi.fn() }));

it("loads a quiz, resumes after reload, retries only missed answers, and keeps files separate", async () => {
  const quiz = parseQuiz([
    { id: "a", question: "2 + 2?", choices: ["Three", "Four"], answer: 1 },
    { id: "b", question: "2 + 3?", choices: ["Five", "Six"], answer: 0 },
  ])!;
  const host = document.createElement("div");
  const root = createRoot(host);
  const ask = vi.fn();
  const open = (id: string) =>
    act(() =>
      root.render(
        <QuizPane
          fileId={FileId.make(id)}
          runId="run"
          fileById={new Map()}
          quiz={quiz}
          onAskRuth={ask}
        />,
      ),
    );
  const click = (label: string) =>
    act(() => {
      const button = [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.includes(label),
      );
      expect(button?.disabled, label).toBe(false);
      button!.click();
    });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  try {
    localStorage.setItem("avenire.quiz.run.one", '{"current":2,"answers":{"a":99}}');
    await open("one");
    await click("Three");
    await click("Next question");
    await act(() => root.render(null));
    await open("one");
    expect(host.textContent).toContain("Question 2 of 2");
    await click("Five");
    await click("See score");
    await click("Go over what I missed");
    expect(ask).toHaveBeenCalledWith(expect.stringContaining("Q1 (2 + 2?)"));
    await click("Retry missed");
    await click("Four");
    await click("Next question");
    expect(host.textContent).toContain("All correct.");
    await open("two");
    expect(host.textContent).toContain("Question 1 of 2");
  } finally {
    await act(() => root.unmount());
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
