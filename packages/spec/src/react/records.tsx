import type { JsonObject } from "@bufbuild/protobuf";
import { RecordForm, type RecordRow, label, recordReader, useConfirm, useOptionalDataSource } from "@surfaces-ui/components";
import type { OperationDefinition } from "@surfaces-ui/proto";
import { type ComponentRenderer, type LeaveRequest, type ReadRecord, type RenderProps, useAppLinks, useOperationDefinition, useRecordSlot, useRunState, useUnsavedChanges } from "@surfaces-ui/runtime";
import { type ReactNode, useMemo, useState } from "react";
import { refreshing } from "./operations.js";

const text = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);
const pointer = (id: string) => id.replace(/~/g, "~0").replace(/\//g, "~1");

/**
 * `RecordForm` in a surface. The record is read through the page's `DataSource` and laid at `/@record/<id>` for
 * the components beside it, in the view only. The draft is the surface's data at `draft` (`/draft/<id>`). Saving
 * is the `run` action, dispatched from here with the form's arguments, so it goes the one way every operation goes:
 * the shell's idempotency key, approval, receipt, refresh and `then`, with how it stands read back from `/@run/<id>`.
 */
function RecordFormView({ props, component, dispatch, setData, getData, reportContext }: RenderProps) {
  const id = component.id;
  const save = (component.save ?? {}) as { operation?: string; then?: unknown; label?: string };
  const what = text(props.label) ?? "Record";
  const operation = useOperationDefinition<OperationDefinition>(save.operation);
  const run = useRunState(id);
  const draftAt = component.draft ?? { "@path": `/draft/${pointer(id)}` };
  const held = getData(draftAt);
  const draft = (held !== null && typeof held === "object" && !Array.isArray(held) ? held : {}) as JsonObject;
  const [record, setRecord] = useState<RecordRow>();
  useRecordSlot(id, record);
  useUnsavedChanges(id, Object.keys(draft).length > 0, what);
  const links = useAppLinks();
  const key = props.recordKey as { column?: unknown; value?: unknown } | undefined;
  const back = text(props.back);
  if (operation.status === "none") {
    return (
      <p className="sf-surface-notice" role="note">
        {`RecordForm "${id}" saves by running "${save.operation ?? ""}", and this page was given no operations to run it with.`}
      </p>
    );
  }
  if (key && (!text(props.sourceId) || !text(props.sql))) {
    return (
      <p className="sf-surface-notice" role="note">
        {`RecordForm "${id}" has a key and nothing to read it from: give it \`sourceId\` and \`sql\`.`}
      </p>
    );
  }
  return (
    <RecordForm
      label={what}
      definition={operation.status === "ready" ? operation.definition : operation.status === "missing" ? null : undefined}
      sourceId={text(props.sourceId)}
      sql={text(props.sql)}
      recordKey={key && typeof key.column === "string" ? { column: key.column, value: typeof key.value === "string" || typeof key.value === "number" ? key.value : undefined } : undefined}
      fields={Array.isArray(props.fields) ? (props.fields as string[]) : undefined}
      version={text(props.version)}
      mode={props.mode === "read" ? "read" : "edit"}
      draft={draft}
      onDraftChange={(next) => setData(draftAt, next)}
      onSave={(args) => dispatch({ functionCall: { "@call": "run", args: { operation: save.operation, args, ...(save.then !== undefined ? { then: save.then } : {}) } } })}
      save={run.state}
      onReread={run.reread}
      announced={run.announced}
      onRecord={setRecord}
      notBefore={text(props.notBefore)}
      saveLabel={text(save.label)}
      errorMessage={text(props.errorMessage)}
      onContext={reportContext}
      back={
        back
          ? {
              href: links ? links.href(back) : back,
              onClick: (event) => {
                if (!links || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                links.go(back);
              },
            }
          : undefined
      }
    />
  );
}

/** The renderers of the record components (`recordComponents`). */
export const recordRenderers: Record<string, ComponentRenderer> = {
  RecordForm: refreshing((args) => <RecordFormView {...args} />),
};

/**
 * Reads a page's `record` through the `DataSource` above (`DataSourceProvider`): what this library's `AppView`
 * gives the runtime as `readRecord`. Nothing when there is no data source.
 */
export function useRecordReader(): ReadRecord | undefined {
  const dataSource = useOptionalDataSource();
  return useMemo(() => (dataSource ? recordReader(dataSource) : undefined), [dataSource]);
}

/**
 * The question asked before leaving unsaved changes, as this library's `ConfirmDialog`: what would be lost, with
 * "Stay" in focus first. Render `element` once; give `leave` to `AppView`.
 */
export function useLeaveConfirm(): { leave(request: LeaveRequest): Promise<boolean>; element: ReactNode } {
  const { confirm, element } = useConfirm();
  const leave = (request: LeaveRequest) =>
    confirm({
      title: label("record.leaveTitle"),
      body: <p>{label("record.leaveBody", { what: [...new Set(request.changes.map((change) => change.label))].join(", ") })}</p>,
      confirmLabel: label("record.leave"),
      cancelLabel: label("record.stay"),
      danger: true,
    });
  return { leave, element };
}
