import { create } from "@bufbuild/protobuf";
import { type OperationSpec, memoryOperations, operationDefinitions } from "@surfaces-ui/data";
import { OperationDefinitionSchema } from "@surfaces-ui/proto";
import type { Surface } from "@surfaces-ui/spec";
import { type ActionFollowUp, OperationScope, useOperationRuns } from "@surfaces-ui/spec/react";
import type { SurfaceAction } from "@surfaces-ui/spec";
import { type ReactNode, useMemo } from "react";

// The Components area draws a `RecordForm`, which takes its fields from an operation and saves by running it. The
// playground has no server that defines operations, so it has one of its own in memory: it checks what it is given
// as any backend would, and keeps nothing.
const specs: OperationSpec[] = [
  {
    id: "add-ticket",
    title: "Add ticket",
    description: "Adds a ticket. In the playground it checks the values and keeps nothing.",
    effect: "create",
    target: "playground",
    args: [
      { name: "subject", label: "Subject", type: "text", required: true, maxLength: 60 },
      { name: "priority", label: "Priority", type: "choice", options: ["low", "normal", "high"], required: true },
      { name: "due", label: "Due", type: "date" },
      { name: "details", label: "Details", type: "text", maxLength: 400, help: "What happened, and what was tried." },
    ],
    run: () => ({ affected: 1, message: "Checked and accepted. The playground keeps nothing." }),
  },
];

export const demoOperations = memoryOperations({ operations: specs });
const demoDefinitions = operationDefinitions(specs).map((definition) => create(OperationDefinitionSchema, definition));

/** Gives the components inside it the playground's operations, so a record form can draw its fields. */
export function DemoOperationScope({ children }: { children: ReactNode }) {
  return (
    <OperationScope refreshed={NONE} definitions={demoDefinitions}>
      {children}
    </OperationScope>
  );
}
const NONE = {};

/**
 * Runs a surface's `run` actions against the playground's operations: the surface to draw (with how each run stands
 * laid in at `/@run`), a handler that takes a `run` event and says whether it did, and the scope to draw it in.
 */
export function useDemoOperations(surface: Surface): { surface: Surface; handle(action: SurfaceAction, more?: ActionFollowUp): boolean; scope(children: ReactNode): ReactNode } {
  const ran = useOperationRuns(demoOperations);
  const runs = ran.runs[surface.surfaceId];
  const drawn = useMemo(() => (runs ? { ...surface, data: { ...(surface.data as object), "@run": runs } } : surface), [surface, runs]);
  return {
    surface: drawn,
    handle: ran.handle,
    scope: (children) => (
      <OperationScope refreshed={ran.refreshed} reread={ran.handle.reread} definition={ran.handle.definition} definitions={demoDefinitions}>
        {children}
        <span className="sf-visually-hidden" role="status" aria-live="polite">
          {ran.said}
        </span>
      </OperationScope>
    ),
  };
}
