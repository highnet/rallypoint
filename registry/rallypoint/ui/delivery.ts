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

type Comment = { body: string | null; commit_id?: string; user?: { login: string } };

export const signals = (head: string, comments: Comment[], reviews: Comment[], owner: string) => {
  const marker = comments
    .filter((c) => c.user?.login === owner)
    .map((c) => c.body?.match(/^Rallypoint Flow · (Passed|Failed|Running) · ([a-f0-9]+)$/))
    .filter((match) => match?.[2] === head)
    .pop();
  const verdict = reviews
    .filter((r) => r.commit_id === head && r.body?.startsWith('<!-- rallypoint-review'))
    .map((r) => r.body?.match(/^verdict:\s*(approve|request-changes)\s*$/m)?.[1])
    .filter(Boolean)
    .pop();
  return {
    review:
      verdict === 'approve'
        ? 'Approved'
        : verdict === 'request-changes'
          ? 'Changes requested'
          : 'Awaiting review',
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
