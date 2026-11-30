import { useEffect, useId, useRef, useState } from "react";
import { SurfacesMark } from "./SurfacesMark.js";
import { LOOP, type MarkMotion, START, TOPS, layerSvg, layersAt } from "./markMotion.js";

/** Each motion's frame, in the logo's units, with room for where its layers go; the logo lies in the same place in all. */
const FRAME: Record<MarkMotion, [number, number, number, number]> = { spin: [-46, -92, 92, 138], stack: [-46, -84, 92, 138], fan: [-50, -38, 100, 76], wave: [-38, -46, 76, 84] };
const STILL = "(prefers-reduced-motion: reduce)";

export interface MovingMarkProps {
  /** "spin": each layer spins on its point and lands on the last. "stack": one lands after another, without end. "fan": they slide apart and back. "wave": a ripple runs up them. */
  motion: MarkMotion;
  /** Its width in px. Default 132. */
  size?: number;
  /** Goes through once and comes to rest, for a page that stays up. */
  once?: boolean;
}

/**
 * The Surfaces UI mark in motion, for a product that shows it: hand it to `Loading` or `ErrorPage` as their picture.
 * Decoration beside words, hidden from assistive technology. With `once` it goes through once and comes to rest.
 * Where motion is reduced it is the mark, standing still.
 */
export function MovingMark({ motion, size = 132, once = false }: MovingMarkProps) {
  const id = useId().replace(/:/g, "");
  // Still until the browser has said whether motion is wanted, which a server cannot know.
  const [still, setStill] = useState(true);
  const [done, setDone] = useState(false);
  const layers = useRef<SVGGElement>(null);
  useEffect(() => {
    const query = globalThis.matchMedia?.(STILL);
    if (!query) return;
    const change = () => setStill(query.matches);
    change();
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (still || done) return;
    let frame = 0;
    let last: number | undefined;
    let passed = 0;
    const draw = (now: number) => {
      // Not more than a tenth of a second at once, so a tab come back to carries on from where it was.
      passed += last === undefined ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      if (once && passed >= LOOP[motion]) return setDone(true);
      if (layers.current) layers.current.innerHTML = layersAt(motion, (START[motion] + passed / LOOP[motion]) % 1).map((l) => layerSvg(l, id)).join("");
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [still, done, once, motion, id]);
  const [x, y, w, h] = FRAME[motion];
  if (still || done)
    return (
      // In the moving mark's place and at its scale, so coming to rest moves nothing.
      <span className="sf-moving-mark" aria-hidden="true" style={{ inlineSize: size, blockSize: (size * h) / w, paddingBlockStart: ((-37.5 - y) / w) * size, paddingInlineStart: ((-37.5 - x) / w) * size }}>
        <SurfacesMark size={(75 / w) * size} />
      </span>
    );
  return (
    <svg className="sf-moving-mark" data-moving={motion} width={size} height={(size * h) / w} viewBox={`${x} ${y} ${w} ${h}`} fill="none" aria-hidden="true" focusable="false">
      <defs>
        {Object.entries(TOPS).map(([color, [side, middle]]) => (
          <linearGradient key={color} id={`${id}-${color}`} x1="0" y1="0" x2="1" y2="0.4">
            <stop stopColor={side} />
            <stop offset="0.5" stopColor={middle} />
            <stop offset="1" stopColor={side} />
          </linearGradient>
        ))}
      </defs>
      {/* Drawn by hand on every frame, so a frame costs React nothing. Only numbers and the mark's own colours go in. */}
      <g ref={layers} />
    </svg>
  );
}
