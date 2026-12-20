// @vitest-environment happy-dom
import { AnswerSessions } from "@avenire/client-runtime/answer-ui";
import type { AnswerUI } from "@avenire/contracts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { AnswerActionContext, AnswerRegion } from "./AnswerRegion";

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
function fixture(perform: ((action: string, value: string) => void) | null = null) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.appendChild(el);
  const sessions = new AnswerSessions();
  const root = createRoot(el);
  const render = (data: AnswerUI | null) =>
    act(() =>
      root.render(
        data && (
          <AnswerActionContext.Provider value={perform}>
            <AnswerRegion data={data} id="m:a" sessions={sessions} />
          </AnswerActionContext.Provider>
        ),
      ),
    );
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
it("keeps plot bounds and the slider readout slot stable as tick precision changes", () => {
  const { el, render, close } = fixture();
  render({
    ...partial,
    js: "const [a, setA] = useState(2)",
    nodes: [
      {
        id: "amplitude",
        type: "Slider",
        parent: null,
        props: {
          label: "Amplitude",
          value: { expr: "a" },
          onChange: { expr: "setA" },
          min: { expr: "-10" },
          max: { expr: "10" },
          step: { expr: "0.01" },
          unit: "V",
        },
      },
      {
        id: "wave",
        type: "Plot",
        parent: null,
        props: {
          xMin: { expr: "0" },
          xMax: { expr: "1" },
          yMin: { expr: "-a" },
          yMax: { expr: "a" },
          y: { expr: "a*x" },
        },
      },
    ],
  });
  const input = el.querySelector("input")!;
  const plot = el.querySelector("svg")!;
  const bounds = plot.getAttribute("viewBox");
  const output = el.querySelector("output")!;
  const minWidth = output.style.minWidth;
  expect(minWidth).toContain("8ch");
  for (const next of ["1.53", "1.5", "2.01", "10"]) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, next);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(output.textContent).toBe(next + " V");
    expect(output.style.minWidth).toBe(minWidth);
    expect(plot.textContent).toContain("-" + next);
    expect(plot.getAttribute("viewBox")).toBe(bounds);
  }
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

it("updates linked state from range, select, checkbox, and stepper gestures", () => {
  const { el, render, close } = fixture();
  render({
    ...partial,
    js: "const [range,setRange]=useState([2,8]); const [option,setOption]=useState(0); const [enabled,setEnabled]=useState(false); const [count,setCount]=useState(0)",
    nodes: [
      {
        id: "range",
        parent: null,
        type: "Range",
        props: { label: "Window", value: { expr: "range" }, onChange: { expr: "setRange" } },
      },
      {
        id: "select",
        parent: null,
        type: "Select",
        props: {
          label: "Series",
          options: { expr: '["A","B"]' },
          value: { expr: "option" },
          onChange: { expr: "setOption" },
        },
      },
      {
        id: "enabled",
        parent: null,
        type: "Checkbox",
        props: { label: "Include", value: { expr: "enabled" }, onChange: { expr: "setEnabled" } },
      },
      {
        id: "count",
        parent: null,
        type: "Stepper",
        props: { label: "Count", value: { expr: "count" }, onChange: { expr: "setCount" } },
      },
      {
        id: "value",
        parent: null,
        type: "Text",
        props: { value: { expr: 'range[0]+","+range[1]+","+option+","+enabled+","+count' } },
      },
    ],
  });
  const low = el.querySelector<HTMLInputElement>('input[type="range"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(low, "3");
    low.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    const select = el.querySelector("select")!;
    select.value = "1";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  act(() => el.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  act(() => el.querySelector<HTMLButtonElement>('button[aria-label="Increase Count"]')!.click());
  expect(el.textContent).toContain("3,8,1,true,1");
  close();
});

it("selects chart cells with native buttons and moves diagram points with arrow keys", () => {
  const { el, render, close } = fixture();
  render({
    ...partial,
    js: "const [cell,setCell]=useState([0,0]); const [point,setPoint]=useState([80,40])",
    nodes: [
      {
        id: "chart",
        parent: null,
        type: "Chart",
        props: {
          kind: "heatmap",
          values: { expr: "[[3,5],[7,9]]" },
          value: { expr: "cell" },
          onChange: { expr: "setCell" },
        },
      },
      { id: "diagram", parent: null, type: "Diagram", props: { zoomable: { expr: "true" } } },
      {
        id: "group",
        parent: "diagram",
        type: "Group",
        props: { transform: "translate(10 0)", opacity: { expr: "0.18" } },
      },
      {
        id: "grid",
        parent: "group",
        type: "Line",
        props: { x2: { expr: "100" }, opacity: { expr: "0.18" } },
      },
      {
        id: "point",
        parent: "group",
        type: "Point",
        props: {
          label: "Center",
          x: { expr: "point[0]" },
          y: { expr: "point[1]" },
          onChange: { expr: "setPoint" },
        },
      },
      {
        id: "value",
        parent: null,
        type: "Text",
        props: { value: { expr: 'cell[0]+","+cell[1]+","+point[0]+","+point[1]' } },
      },
    ],
  });
  const chart = el.querySelector(".ar-chart")!;
  expect(chart.querySelector("rect title")?.textContent).toBe("Row 1, column 1: 3");
  act(() => chart.querySelector("summary")!.click());
  const cell = chart.querySelectorAll("button")[3]!;
  act(() => cell.click());
  expect(cell.getAttribute("aria-pressed")).toBe("true");
  const point = el.querySelector<SVGGElement>('[aria-label="Center, x 80, y 40"]')!;
  act(() =>
    point.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
  );
  expect(el.textContent).toContain("1,1,81,40");
  expect(el.querySelector('[aria-label="Center, x 81, y 40"]')).toBe(point);
  const capture = vi.fn();
  Object.assign(point, {
    setPointerCapture: capture,
    hasPointerCapture: () => true,
    getScreenCTM: () => new DOMMatrix().translate(10, 25).scale(2),
  });
  act(() => {
    point.dispatchEvent(
      new PointerEvent("pointerdown", { pointerId: 1, button: 0, bubbles: true }),
    );
    point.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 70, clientY: 105, bubbles: true }),
    );
  });
  expect(capture).toHaveBeenCalledWith(1);
  expect(el.querySelector('[aria-label="Center, x 30, y 40"]')).toBe(point);

  const diagram = el.querySelector(".ar-diagram svg")!;
  const bounds = diagram.getAttribute("viewBox");
  act(() => el.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!.click());
  expect(diagram.getAttribute("viewBox")).not.toBe(bounds);
  expect(diagram.querySelector('[transform="translate(10 0)"]')?.getAttribute("opacity")).toBe(
    "0.18",
  );
  expect(diagram.querySelector("line")?.getAttribute("opacity")).toBe("0.18");
  const position = () => diagram.getAttribute("viewBox")!.split(" ").map(Number);
  const [centerX, centerY] = position();
  for (let i = 0; i < 10; i++) {
    act(() =>
      diagram.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
    );
  }
  expect(position()).toEqual([200, centerY, 400, 160]);
  const panCapture = vi.fn();
  Object.assign(diagram, { setPointerCapture: panCapture, getScreenCTM: () => new DOMMatrix() });
  act(() =>
    point.dispatchEvent(
      new PointerEvent("pointerdown", { pointerId: 2, button: 0, bubbles: true }),
    ),
  );
  expect(panCapture).not.toHaveBeenCalled();
  act(() => {
    diagram.dispatchEvent(
      new PointerEvent("pointerdown", { pointerId: 3, button: 0, bubbles: true }),
    );
    diagram.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 3, clientX: 500, clientY: 500, bubbles: true }),
    );
  });
  expect(panCapture).toHaveBeenCalledWith(3);
  expect(position()).toEqual([0, 0, 400, 160]);
  act(() =>
    Array.from(el.querySelectorAll("button"))
      .find((button) => button.textContent === "Reset zoom")!
      .click(),
  );
  expect(diagram.getAttribute("viewBox")).toBe(bounds);
  act(() => el.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!.click());
  expect(position()).toEqual([centerX, centerY, 400, 160]);

  close();
});

it("renders rich text inertly, resolves timestamps, and invokes actions only on explicit clicks", () => {
  const perform = vi.fn();
  const { el, render, close } = fixture(perform);
  render({
    ...partial,
    nodes: [
      {
        id: "text",
        parent: null,
        type: "RichText",
        props: {
          value:
            "**Review** [site](https://example.org) ![example](https://example.org/image) <img src=x>",
        },
      },
      {
        id: "audio",
        parent: null,
        type: "Audio",
        props: { label: "Talk", query: "https://example.org" },
      },
      {
        id: "source",
        parent: null,
        type: "Source",
        props: { sourceStatus: "resolved", resolvedFileId: "lecture", resolvedStartSec: "71.9" },
      },
      {
        id: "action",
        parent: null,
        type: "Action",
        props: { action: "ask", label: "Explain", value: "Explain the example." },
      },
    ],
  });
  expect(el.querySelector("strong")?.textContent).toBe("Review");
  expect(el.querySelector("img, audio")).toBeNull();
  expect(Array.from(el.querySelectorAll("a"), (a) => a.getAttribute("href"))).toEqual([
    "/sources/lecture?t=71",
  ]);
  expect(perform).not.toHaveBeenCalled();
  act(() => el.querySelector("button")!.click());
  expect(perform).toHaveBeenCalledExactlyOnceWith("ask", "Explain the example.");
  close();
});

it("keeps text and numeric inputs linked while editing an incomplete number", () => {
  const { el, render, close } = fixture();
  render({
    ...partial,
    js: 'const [name,setName]=useState("First"); const [mass,setMass]=useState(12)',
    nodes: [
      {
        id: "input",
        parent: null,
        type: "Input",
        props: { label: "Name", value: { expr: "name" }, onChange: { expr: "setName" } },
      },
      {
        id: "number",
        parent: null,
        type: "NumberInput",
        props: {
          label: "Mass",
          min: { expr: "10" },
          value: { expr: "mass" },
          onChange: { expr: "setMass" },
        },
      },
      { id: "value", parent: null, type: "Text", props: { value: { expr: 'name+": "+mass' } } },
    ],
  });
  const [name, number] = el.querySelectorAll("input");
  const change = (input: HTMLInputElement, value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  change(name!, "Second");
  change(number!, "2");
  expect(number?.value).toBe("2");
  expect(el.textContent).toContain("Second: 12");
  change(number!, "21");
  expect(el.textContent).toContain("Second: 21");
  close();
});
