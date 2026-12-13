import { parseVerdicts, resolveApproval, unsupersededDissents } from './verdicts.mjs';

export type Pull = {
  number: number;
  title: string;
  url: string;
  owner: string;
  branch: string;
  head: string;
  created: string;
  merged: string | null;
  draft: boolean;
  held: boolean;
  review: string;
  checks: string;
};

export type Comment = {
  body: string | null;
  commit_id?: string;
  submitted_at?: string;
  user?: { login: string };
};

export const signals = (
  head: string,
  comments: Comment[],
  reviews: Comment[],
  owner: string,
  workers: string[],
) => {
  const marker = comments
    .filter((c) => c.user?.login === owner)
    .map((c) => c.body?.match(/^Rallypoint Flow · (Passed|Failed|Running) · ([a-f0-9]+)(?:\n|$)/))
    .filter((match) => match?.[2] === head)
    .pop();
  const recorded = reviews
    .filter((r) => r.commit_id)
    .map((r) => ({ body: r.body, commitId: r.commit_id, submittedAt: r.submitted_at }));
  const latest = parseVerdicts(recorded)
    .filter((r) => r.sha === head)
    .at(-1);
  const dissent = unsupersededDissents({ reviews: recorded, head });
  const approved = resolveApproval({ reviews: recorded, head, worker: workers }).approved;
  let review = 'Awaiting review';
  if (dissent.length) review = 'Changes requested';
  else if (approved && !workers.includes(latest?.dispatchedBy ?? '')) review = 'Approved';
  return {
    review,
    checks: marker?.[1] ?? 'Not reported',
  };
};

export const stage = (pull: Pull) => {
  if (pull.merged) return 'Merged';
  if (pull.held) return 'On hold';
  if (pull.draft) return 'Draft';
  if (pull.review === 'Changes requested' || pull.checks === 'Failed') return 'Needs work';
  if (pull.review === 'Approved' && pull.checks === 'Passed') return 'Final checks';
  return 'In progress';
};
