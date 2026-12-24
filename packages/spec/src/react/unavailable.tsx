import { label } from "@surfaces-ui/components";
import { useEffect } from "react";
import { useAdvice } from "@surfaces-ui/runtime";

/** What a reader sees where a part cannot be drawn: one plain line. `detail` goes to the author's agent, never to the reader. */
export function Unavailable({ detail }: { detail: string }) {
  const advise = useAdvice();
  useEffect(() => advise(detail), [detail]); // eslint-disable-line react-hooks/exhaustive-deps
  return <p className="sf-surface-quiet">{label("surface.unavailable")}</p>;
}
