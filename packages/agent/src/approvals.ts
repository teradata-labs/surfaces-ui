import type { JsonObject, MessageInitShape } from "@bufbuild/protobuf";
import { approvalDigest } from "@surfaces-ui/data";
import { type ApprovalRequestSchema, ApprovalRisk } from "@surfaces-ui/proto";

// The digest and the check live in `@surfaces-ui/data`, so a backend with no agent (an operation a person runs
// from an app) checks an approval with the same code.
export { type ApprovalCheck, type ApprovalContent, type ApprovalProblem, type CheckApprovalOptions, approvalDigest, canonicalJson, checkApproval } from "@surfaces-ui/data";

type RequestInit = MessageInitShape<typeof ApprovalRequestSchema>;

/** An approval request with its digest filled in from its SQL and subject. */
export async function withDigest<T extends RequestInit>(request: T): Promise<T & { digest: string }> {
  return { ...request, digest: await approvalDigest({ sql: request.sql, subject: request.subject as JsonObject | undefined }) };
}

/** The word a person types before an irreversible request can be allowed. */
export const CONFIRM_WORD = "confirm";

/** Whether a request needs the person to type `CONFIRM_WORD` first. */
export const needsTypedConfirmation = (risk: ApprovalRisk) => risk === ApprovalRisk.IRREVERSIBLE;
