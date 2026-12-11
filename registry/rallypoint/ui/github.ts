import { signals } from './delivery';
type Row = {
  number: number;
  title: string;
  html_url: string;
  user: { login: string } | null;
  head: { sha: string; ref: string };
  created_at: string;
  merged_at: string | null;
  draft: boolean;
  labels: { name: string }[];
};
type Comment = { body: string | null; commit_id?: string; user?: { login: string } };

export const readDelivery = async (repo: string, branch: string) => {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo))
    throw Error('Set RALLYPOINT_GITHUB_REPO to owner/repository.');
  const base = (process.env.RALLYPOINT_GITHUB_API_URL || 'https://api.github.com').replace(
    /\/+$/,
    '',
  );
  const token = process.env.RALLYPOINT_GITHUB_TOKEN;
  const get = async <T>(path: string): Promise<T[]> => {
    const response = await fetch(`${base}/repos/${repo}/${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('GitHub unavailable');
    return response.json();
  };
  const query = '&base=' + encodeURIComponent(branch) + '&sort=updated&direction=desc';
  const [open, closed] = await Promise.all([
    get<Row>('pulls?state=open&per_page=16' + query),
    get<Row>('pulls?state=closed&per_page=50' + query),
  ]);
  const recent = closed
    .filter((r) => r.merged_at)
    .sort((a, b) => (b.merged_at ?? '').localeCompare(a.merged_at ?? ''))
    .slice(0, 8);
  const pulls = await Promise.all(
    [...open.slice(0, 15), ...recent].map(async (row) => {
      const owner = row.user?.login ?? 'Unknown';
      let status = { review: 'Unknown', checks: 'Unknown' };
      if (!row.merged_at) {
        try {
          const [comments, reviews] = await Promise.all([
            get<Comment>(`issues/${row.number}/comments?per_page=100`),
            get<Comment>(`pulls/${row.number}/reviews?per_page=100`),
          ]);
          if (comments.length < 100 && reviews.length < 100)
            status = signals(row.head.sha, comments, reviews, owner);
        } catch {
          /* Missing evidence is never a pass. */
        }
      }
      return {
        number: row.number,
        title: row.title,
        url: row.html_url,
        owner,
        branch: row.head.ref,
        head: row.head.sha,
        created: row.created_at,
        merged: row.merged_at,
        draft: row.draft,
        held: row.labels.some((l) =>
          ['needs:human', 'status:blocked', 'status:deferred'].includes(l.name),
        ),
        ...status,
      };
    }),
  );
  return { pulls, truncated: open.length > 15 };
};
