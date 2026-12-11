import type { Pull } from './delivery';

// Keep the host graph's targets, branch geometry and replay events. GitHub
// reports work, not session heartbeats. Never manufacture active agents.
export const githubFleet = <
  T extends {
    pr?: number | null;
    branch?: string | null;
    stage: string;
  },
>(
  items: T[],
  pulls: Pull[],
): T[] => {
  const byPr = new Map(pulls.map((p) => [p.number, p]));
  return items.map((item) => {
    const pull = item.pr && byPr.get(item.pr);
    if (!pull) return item;
    const stage = pull.merged
      ? 'merged'
      : pull.held
        ? 'held'
        : pull.review === 'Changes requested' || pull.checks === 'Failed'
          ? 'changes'
          : pull.review === 'Approved'
            ? 'approved'
            : 'review';
    return { ...item, branch: pull.branch, stage };
  });
};
