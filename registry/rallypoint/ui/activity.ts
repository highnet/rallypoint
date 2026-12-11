type SignalComment = {
  body: string | null;
  issue_url: string;
  updated_at: string;
  user?: { login: string };
};
type Work = {
  id: string;
  issue?: number | null;
  pr?: number | null;
  sector: string;
  stage: string;
};

export const activeAgents = (comments: SignalComment[], work: Work[], now: number) => {
  const seen = new Set<string>();
  return comments.flatMap((comment) => {
    const signal = comment.body?.match(
      /^<!-- rallypoint-flow (worker|reviewer) ([\w.-]+) (issue|pr) -->\n([^\n]+)/,
    );
    const time = Date.parse(comment.updated_at);
    if (!signal || !Number.isFinite(time) || time > now || now - time >= 600000) return [];
    const [, role, agent, kind, activity] = signal;
    const ref = Number(comment.issue_url.split('/').pop());
    const item = work.find(
      (w) => (kind === 'issue' ? w.issue : w.pr) === ref && !['merged', 'closed'].includes(w.stage),
    );
    const id = `${comment.user?.login}/${agent}/${kind}/${ref}`;
    if (!item || seen.has(id)) return [];
    seen.add(id);
    if (activity === 'Stopped') return [];
    return [
      {
        id,
        label: agent,
        role: role!,
        status: 'working' as const,
        sector: item.sector,
        workItem: item.id,
        pr: item.pr,
        activity,
        lastSeen: comment.updated_at,
      },
    ];
  });
};

export const readSignals = async (repo: string, now: number): Promise<SignalComment[]> => {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return [];
  const base = (process.env.RALLYPOINT_GITHUB_API_URL || 'https://api.github.com').replace(
    /\/+$/,
    '',
  );
  const token = process.env.RALLYPOINT_GITHUB_TOKEN;
  const since = new Date(Math.floor(now / 60000) * 60000 - 600000).toISOString();
  const response = await fetch(
    `${base}/repos/${repo}/issues/comments?sort=updated&direction=desc&per_page=100&since=${since}`,
    {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw Error('Could not read agent check-ins');
  return response.json();
};
