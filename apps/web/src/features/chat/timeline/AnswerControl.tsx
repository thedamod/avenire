import { sliderReading, type RenderNode } from "@avenire/client-runtime/answer-ui";
import { useState } from "react";

export type Dispatch = (id: string, value?: number | boolean | string | number[]) => void;
export const str = (v: unknown) =>
  typeof v === "number" || typeof v === "string" ? String(v) : "";
export const num = (v: unknown, fallback = 0) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
export const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);

/** Reserve the sign, integer digits, fractional precision and unit before the first drag. */
export function SliderOutput({ value, props }: { value: string; props: RenderNode["props"] }) {
  const min = num(props.min);
  const max = num(props.max, 100);
  const unit = str(props.unit);
  const decimals = (n: number) => {
    const [base, exponent] = String(n).split("e");
    return (base?.split(".")[1]?.length ?? 0) - Number(exponent ?? 0);
  };
  const precision = Math.max(0, decimals(min), decimals(num(props.step, 1)));
  const digits = String(Math.floor(Math.max(Math.abs(min), Math.abs(max)))).length;
  const width =
    digits +
    Number(min < 0) +
    (precision ? 1 + precision : 0) +
    sliderReading("0", unit).length -
    1;
  return (
    <output style={{ minWidth: `min(${Math.min(width, 20)}ch, 100%)` }}>
      {sliderReading(value, unit)}
    </output>
  );
}

export function AnswerControl({
  node: { type, props: p, id },
  dispatch,
}: {
  node: RenderNode;
  dispatch: Dispatch;
}) {
  const label = str(p.label);
  const bound = {
    min: num(p.min),
    max: num(p.max, 100),
    step: num(p.step, 1) > 0 ? num(p.step, 1) : 1,
  };
  if (type === "Select") {
    return (
      <label className="ar-field">
        {label}
        <select
          disabled={!p.onChange}
          value={num(p.value, -1)}
          onChange={(e) => dispatch(id, Number(e.currentTarget.value))}
        >
          <option value={-1} disabled>
            Choose…
          </option>
          {list(p.options).map((v, i) => (
            <option key={i} value={i}>
              {str(v)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (type === "Range") {
    const [low, high] = list(p.value);
    const lower = num(low, bound.min);
    const upper = num(high, bound.max);
    return (
      <fieldset className="ar-range">
        <legend>{label}</legend>
        <label className="ar-slider">
          Low
          <input
            type="range"
            {...bound}
            max={upper}
            disabled={!p.onChange}
            value={lower}
            onChange={(e) => dispatch(id, [e.currentTarget.valueAsNumber, upper])}
          />
          <SliderOutput value={String(lower)} props={p} />
        </label>
        <label className="ar-slider">
          High
          <input
            type="range"
            {...bound}
            min={lower}
            disabled={!p.onChange}
            value={upper}
            onChange={(e) => dispatch(id, [lower, e.currentTarget.valueAsNumber])}
          />
          <SliderOutput value={String(upper)} props={p} />
        </label>
      </fieldset>
    );
  }
  if (type === "Stepper") {
    const value = num(p.value);
    const change = (direction: number) =>
      dispatch(
        id,
        Math.max(
          bound.min,
          Math.min(bound.max, Number((value + direction * bound.step).toPrecision(14))),
        ),
      );
    return (
      <div className="ar-options" role="group" aria-label={label || "Stepper"}>
        <span>{label}</span>
        <button
          type="button"
          aria-label={`Decrease ${label}`.trim()}
          disabled={!p.onChange || value <= bound.min}
          onClick={() => change(-1)}
        >
          −
        </button>
        <output>
          {value}
          {str(p.unit)}
        </output>
        <button
          type="button"
          aria-label={`Increase ${label}`.trim()}
          disabled={!p.onChange || value >= bound.max}
          onClick={() => change(1)}
        >
          +
        </button>
      </div>
    );
  }
  if (type === "NumberInput") return <NumberInput p={p} update={(value) => dispatch(id, value)} />;
  return (
    <label className="ar-field">
      {label}
      <input
        type="text"
        placeholder={str(p.placeholder)}
        value={str(p.value)}
        disabled={!p.onChange}
        onChange={(e) => dispatch(id, e.currentTarget.value)}
      />
    </label>
  );
}

function NumberInput({ p, update }: { p: RenderNode["props"]; update: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="ar-field">
      {str(p.label)}
      <input
        type="number"
        min={typeof p.min === "number" ? p.min : undefined}
        max={typeof p.max === "number" ? p.max : undefined}
        step={typeof p.step === "number" && p.step > 0 ? p.step : "any"}
        value={draft ?? str(p.value)}
        placeholder={str(p.placeholder)}
        disabled={!p.onChange}
        onBlur={() => setDraft(null)}
        onChange={({ currentTarget }) => {
          const number = currentTarget.valueAsNumber;
          if (Number.isFinite(number) && currentTarget.validity.valid) {
            setDraft(null);
            update(number);
          } else {
            setDraft(currentTarget.value);
          }
        }}
      />
    </label>
  );
}
