import { useId } from "react";

/** A labelled range with its value beside it. Arrow keys move it a step; the value is read out with its unit. */
export function Slider(props: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange(value: number): void; format?(value: number): string }) {
  const id = useId();
  const shown = props.format ? props.format(props.value) : `${Math.round(props.value * 100) / 100}${props.unit ?? ""}`;
  return (
    <div className="dio-slider">
      <label htmlFor={id}>{props.label}</label>
      <input id={id} type="range" min={props.min} max={props.max} step={props.step ?? 0.05} value={props.value} aria-valuetext={shown} onChange={(e) => props.onChange(Number(e.target.value))} />
      <output htmlFor={id}>{shown}</output>
    </div>
  );
}

/** A colour well with its name. */
export function ColorField(props: { label: string; value: string; onChange(value: string): void }) {
  const id = useId();
  return (
    <div className="dio-color">
      <input id={id} type="color" value={props.value} onChange={(e) => props.onChange(e.target.value)} />
      <label htmlFor={id}>{props.label}</label>
    </div>
  );
}

/** Words for a value from the schema's lists: "two-shot" reads "Two shot". */
export const words = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, " ");
export const optionsOf = (values: readonly string[]) => values.map((value) => ({ value, label: words(value) }));
