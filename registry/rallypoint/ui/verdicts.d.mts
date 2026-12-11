export const MARKER: "rallypoint-review";
export function parseVerdicts(reviews: Review[]): {
    verdict: string;
    sha: string;
    reviewer: string;
    issued: string;
    pr?: string;
    supersedes?: string;
    dispatchedBy?: string;
}[];
export function legacyVerdictAtHead(reviews: Review[], head: string): boolean;
export function resolveApproval({ reviews, head, worker }: {
    reviews: Review[];
    head: string;
    worker: string | string[] | null | undefined;
}): {
    approved: boolean;
    selfApproved: boolean;
    unidentifiedWorker: boolean;
    reviewer: string;
    supersedes: string;
};
export function resolvePromotionApproval({ reviews, head, pr }: {
    reviews: Review[];
    head: string;
    pr: string | number;
}): {
    approved: boolean;
    reviewer: string;
    supersedes: string;
};
export function unsupersededDissents({ reviews, head, pr }: {
    reviews: Review[];
    head: string;
    pr?: string | number;
}): {
    verdict: string;
    sha: string;
    reviewer: string;
    issued: string;
    pr?: string;
    supersedes?: string;
    dispatchedBy?: string;
}[];
export function resolveContestedApprove({ reviews, head, pr, agentId, supersedes, hasNote, }: {
    reviews: Review[];
    head: string;
    pr?: string | number;
    agentId: string;
    supersedes?: string | null;
    hasNote: boolean;
}): any | {
    status: "clear";
    supersedes: string | null;
} | {
    status: "contested";
    dissents: ReturnType<typeof unsupersededDissents>;
} | {
    status: "missing-note";
    dissents: ReturnType<typeof unsupersededDissents>;
} | {
    status: "unknown-supersede";
    dissents: ReturnType<typeof unsupersededDissents>;
};
export type Review = {
    body?: string | null;
    commitId?: string | null;
    submittedAt?: string | null;
};
