import { EXIT } from "./review-exit-codes.mjs";

// An exact-head verdict always wins. Only review.mjs can prove that an older
// verdict still applies; a label or an old review on its own is not evidence.
export function flowVerdict(exact, check) {
  if (exact) return exact;
  const result = check();
  if (result.code === EXIT.carriedApprove) return { verdict: "approve" };
  if (result.code === EXIT.carriedRequestChanges)
    return { verdict: "request-changes", note: result.output || "A request for changes still applies." };
  if (result.code === EXIT.noVerdict) return null;
  // A stale approval label can mask carried dissent. An unreadable review,
  // unknown author, failed check, or race also needs reconciliation before
  // offering another review. Only an explicit no-verdict result is idle.
  return { verdict: "hold", note: result.output || "Review state could not be verified; inspect it before continuing." };
}

export const isFlowApproval = code => [0, EXIT.carriedApprove, EXIT.contestedApprove].includes(code);
