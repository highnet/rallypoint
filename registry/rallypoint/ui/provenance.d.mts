export const CLOSING_KEYWORD: RegExp;
export const CLAIM: RegExp;
export const SAFE_AGENT_ID: RegExp;
export function linkedIssues(body: string | null | undefined): string[];
export function linkedIssue(body: string | null | undefined): string;
export function claimant(comments: {
    body?: string | null;
}[]): any;
export function branchIssue(headRefName: string | null | undefined, prefix: string): string;
export function referencingPullRequests<Pull extends {
    headRefName?: string | null;
    body?: string | null;
}>({ pulls, issue, branchPrefix }: {
    pulls: Pull[];
    issue: string;
    branchPrefix: string;
}): Pull[];
export function authorshipIssues({ linkedIssues, branchIssue }: {
    linkedIssues: string[];
    branchIssue: string | null;
}): {
    ok: true;
    issues: string[];
} | {
    ok: false;
    reason: "mismatch" | "unidentifiable";
};
export function recordableIssue({ linkedIssues, branchIssue }: {
    linkedIssues: string[];
    branchIssue: string | null;
}): {
    ok: true;
    issue: string;
} | {
    ok: false;
    reason: "ambiguous-body" | "mismatch" | "unidentifiable";
};
export function snapshottedBranch(headRefName: string | null | undefined, config: {
    integrationBranch?: string | null;
    promotionBranch?: string | null;
    promotionSnapshotPrefix?: string | null;
}): string | null;
export function isPromotionBranch(headRefName: string | null | undefined, config: {
    integrationBranch?: string | null;
    promotionBranch?: string | null;
    promotionSnapshotPrefix?: string | null;
}, evidence?: {
    baseRefName: string | null;
    containedIn: (branch: string) => boolean;
}): boolean;
export function isDependabotAuthor(author: unknown): boolean;
