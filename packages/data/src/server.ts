// The server's side of `@surfaces-ui/data`: what a team's own backend imports to run operations. It needs no
// Surfaces server, Connect or engine, and runs wherever Web Crypto does (Node 20+, edge and worker runtimes).
// UI packages never import this entry (`pnpm check:boundaries`): a page reaches operations through the
// `Operations` interface.
export { type OperationHandlerOptions, type OperationStore, type WaitingApproval, createOperationHandler, memoryOperationStore, pageOfRuns } from "./operations-handler.js";
export {
  type OperationActor,
  type OperationContext,
  OperationError,
  type OperationOutcome,
  type OperationRow,
  type OperationSpec,
  type ServerOperations,
  StaleOperationError,
  checkOperationArgs,
  operationDefinitions,
} from "./operations.js";
export { approvalDigest, checkApproval } from "./approvals.js";
