// @vitest-environment happy-dom
import { AnswerSessions } from "@avenire/client-runtime/answer-ui";
import type { AnswerUI } from "@avenire/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { AnswerRegion } from "./AnswerRegion";

const partial: AnswerUI = {
  version: 1,
  regionId: "a",
  revision: 0,
  status: "streaming",
  label: "Launch",
  fallback: "The peak is 5.10 m at 30°.",
  js: "const [a, setA] = useState(30)",
  nodes: [
    {
      id: "angle",
      parent: null,
      type: "Slider",
      props: { label: "Angle", value: { expr: "a" }, onChange: { expr: "setA" } },
    },
    {
      id: "peak",
      parent: null,
      type: "Metric",
      props: {
        label: "Peak",
        value: { expr: "((20*Math.sin(a*Math.PI/180))**2/19.62).toFixed(2)" },
        unit: "m",
      },
    },
  ],
};
function fixture() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.appendChild(el);
  const sessions = new AnswerSessions();
  const root = createRoot(el);
  const render = (data: AnswerUI | null) =>
    act(() => root.render(data && <AnswerRegion data={data} id="m:a" sessions={sessions} />));
  return { el, render, close: () => act(() => root.unmount()) };
}
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});
it("keeps the focused slider and local state through plot arrival and a list remount", () => {
  const { el, render, close } = fixture();
  render(partial);
  expect(el.querySelector("figure")?.getAttribute("aria-label")).toBe("Launch");
  expect(el.querySelector("figcaption")).toBeNull();
  expect(el.textContent).not.toContain("Fig 1");
  const slider = el.querySelector("input")!;
  slider.focus();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider, "60");
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(el.textContent).toContain("15.29 m");
  const ready: AnswerUI = {
    ...partial,
    revision: 1,
    status: "ready",
    nodes: [
      ...partial.nodes,
      { id: "plot", parent: null, type: "Plot", props: { y: { expr: "a*x" } } },
    ],
  };
  render(ready);
  expect(el.querySelector("svg polyline")).toBeTruthy();
  expect(document.activeElement).toBe(slider);
  render(null);
  render(ready);
  expect(el.querySelector("input")?.value).toBe("60");
  expect(el.textContent).toContain("15.29 m");
  close();
});
it("uses only internal source routes and renders failed regions as inert text", () => {
  const { el, render, close } = fixture();
  render({
    ...partial,
    nodes: [
      {
        id: "c",
        type: "Source",
        parent: null,
        props: {
          sourceStatus: "resolved",
          resolvedFileId: "a/b",
          chunkId: "c",
          resolvedPage: "4",
          href: "https://example.org",
        },
      },
    ],
  });
  expect(el.querySelector("a")?.getAttribute("href")).toBe("/sources/a%2Fb?page=4");
  render({ ...partial, revision: 1, js: "fetch('x')", fallback: "<img src=x>" });
  expect(el.textContent).toBe("<img src=x>");
  expect(el.children.length).toBe(1);
  expect(el.querySelector("img")).toBeNull();
  close();
});

it("links explicitly grouped figures only within the same assistant answer", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.appendChild(el);
  const sessions = new AnswerSessions();
  const root = createRoot(el);
  const show = (more: boolean) =>
    act(() =>
      root.render(
        <>
          <AnswerRegion
            sessions={sessions}
            id="control"
            messageId="m1"
            data={{ ...partial, stateGroup: "trial" }}
          />
          {more &&
            ["m1", "m2"].map((messageId) => (
              <AnswerRegion
                key={messageId}
                sessions={sessions}
                messageId={messageId}
                id="chart"
                data={{
                  ...partial,
                  regionId: "chart",
                  stateGroup: "trial",
                  nodes: partial.nodes.slice(1),
                }}
              />
            ))}
        </>,
      ),
    );
  const angle = (value: number) =>
    act(() => {
      const slider = el.querySelector("input")!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        slider,
        String(value),
      );
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const peaks = () => Array.from(el.querySelectorAll("strong"), (el) => el.textContent);
  show(false);
  angle(60);
  show(true);
  expect(peaks()).toEqual(["15.29 m", "15.29 m", "5.10 m"]);
  angle(45);
  expect(peaks()).toEqual(["10.19 m", "10.19 m", "5.10 m"]);
  act(() => root.unmount());
  sessions.clear();
  expect(sessions.forRegion("m1", "control", "trial").render(partial)?.[0]?.props.value).toBe(30);
});

it("lets a student select a bar and updates its linked metric", () => {
  const { el, render, close } = fixture();
  render({
    ...partial,
    js: "const [i, setI] = useState(0); const times=[29,25]",
    nodes: [
      {
        id: "times",
        parent: null,
        type: "BarChart",
        props: {
          label: "Run history",
          labels: { expr: '["Mon","Fri"]' },
          values: { expr: "times" },
          value: { expr: "i" },
          onChange: { expr: "setI" },
        },
      },
      {
        id: "change",
        parent: null,
        type: "Metric",
        props: { label: "Faster", value: { expr: "times[0]-times[i]" }, unit: "min" },
      },
    ],
  });
  const friday = el.querySelectorAll("button")[1]!;
  act(() => friday.click());
  expect(friday.getAttribute("aria-pressed")).toBe("true");
  expect(el.querySelector("strong")?.textContent).toBe("4 min");
  close();
});

it("requires a gesture to play, bounds the rate and stops when paused or unmounted", () => {
  vi.useFakeTimers();
  const { el, render, close } = fixture();
  try {
    render({
      ...partial,
      js: "const [beat,setBeat]=useState(0)",
      nodes: [
        {
          id: "play",
          type: "Playback",
          parent: null,
          props: {
            label: "Rhythm",
            intervalMs: { expr: "1" },
            onClick: { expr: "()=>setBeat(n=>(n+1)%6)" },
          },
        },
        {
          id: "beat",
          type: "Metric",
          parent: null,
          props: { label: "Beat", value: { expr: "beat" } },
        },
      ],
    });
    const [play, step] = el.querySelectorAll("button");
    const beat = () => el.querySelector("strong")!.textContent?.trim();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(beat()).toBe("0");
    act(() => step!.click());
    expect(beat()).toBe("1");
    act(() => play!.click());
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(beat()).toBe("3");
    act(() => play!.click());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(beat()).toBe("3");
    act(() => play!.click());
    render(null);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    close();
    vi.useRealTimers();
  }
});
