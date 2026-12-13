import { type RefObject, useLayoutEffect, useState } from "react";
import { ResizeHandle } from "../controls/ResizeHandle.js";
import { AssistBar } from "./AssistBar.js";
import type { AssistControls } from "./setup.js";

/** How tall a person may drag an editor, in px, whatever `maxHeight` it grows to on its own. */
const TALLEST = 1200;

export interface EditorFrameProps {
  host: RefObject<HTMLDivElement | null>;
  className?: string;
  language: string;
  readOnly: boolean;
  minHeight: number;
  maxHeight: number;
  resizable: boolean;
  label: string;
  /** The assist's bar under the editor, when the editor has an assist. */
  assist?: AssistControls;
}

/**
 * What both editors are drawn in: the box CodeMirror fills, a handle on its bottom edge to make it taller or shorter,
 * and the assist's bar. Until a person sizes it the editor grows with its text from `minHeight` to `maxHeight`; once
 * they have, it keeps the height they gave it (Enter or a double click on the handle gives it back).
 */
export function EditorFrame({ host, className, language, readOnly, minHeight, maxHeight, resizable, label, assist }: EditorFrameProps) {
  const [height, setHeight] = useState<number | undefined>(undefined);
  // The height its text gives it, which the handle says until a person sets one: a separator that takes focus must
  // say a value (WCAG 4.1.2).
  const [drawn, setDrawn] = useState(minHeight);
  useLayoutEffect(() => {
    const box = host.current;
    if (!box || !resizable) return;
    const read = () => setDrawn(Math.max(minHeight, Math.round(box.getBoundingClientRect().height)));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => watch.disconnect();
  }, [host, minHeight, resizable]);
  return (
    <>
      <div className="sf-editor-frame">
        <div
          ref={host}
          className={["sf-editor", className].filter(Boolean).join(" ")}
          style={height === undefined ? { minHeight, maxHeight } : { height, minHeight }}
          data-readonly={readOnly || undefined}
          data-language={language}
          data-sized={height === undefined ? undefined : ""}
        />
        {resizable && (
          <ResizeHandle
            edge="bottom"
            always
            value={height ?? drawn}
            min={minHeight}
            max={Math.max(maxHeight, TALLEST)}
            snap={4}
            step={24}
            onChange={setHeight}
            onReset={() => setHeight(undefined)}
            label={`Height of ${label}`}
            valueText={height === undefined ? "As tall as its text" : `${Math.round(height)} pixels`}
          />
        )}
      </div>
      {assist && <AssistBar controls={assist} language={language} />}
    </>
  );
}
