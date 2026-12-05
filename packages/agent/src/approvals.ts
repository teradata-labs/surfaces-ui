import type { JsonObject, MessageInitShape } from "@bufbuild/protobuf";
import { approvalDigest } from "@surfaces-ui/data";
import type { ApprovalRequestSchema } from "@surfaces-ui/proto";

// The digest and the check live in `@surfaces-ui/data`, so a backend with no agent (an operation a person runs
// from an app) checks an approval with the same code.
export { type ApprovalCheck, type ApprovalContent, type ApprovalProblem, type CheckApprovalOptions, CONFIRM_WORD, approvalDigest, canonicalJson, checkApproval, needsTypedConfirmation } from "@surfaces-ui/data";

type RequestInit = MessageInitShape<typeof ApprovalRequestSchema>;

/** An approval request with its digest filled in from its SQL and subject. */
export async function withDigest<T extends RequestInit>(request: T): Promise<T & { digest: string }> {
  return { ...request, digest: await approvalDigest({ sql: request.sql, subject: request.subject as JsonObject | undefined }) };
}
