import { connection } from 'next/server';
import { readDelivery } from './github';
import { DeliveryQueue } from './queue';
import styles from './delivery.module.css';

export const DeliveryMetrics = ({ durations }: { durations: number[] }) => {
  const sorted = [...durations].sort((a, b) => a - b);
  const n = sorted.length;
  const minutes = n
    ? Math.round((sorted[Math.floor(n / 2)]! + sorted[Math.floor((n - 1) / 2)]!) / 120000)
    : 0;
  return (
    <div className={styles.metric}>
      <small>Median time to merge · {n} PRs</small>
      <strong>
        {!n
          ? '—'
          : minutes >= 60
            ? Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm'
            : minutes + 'm'}
      </strong>
    </div>
  );
};

/** Mount behind the host application's access gate for private repositories. */
export const DeliveryDashboard = async ({
  branch = 'main',
  mode = 'Flow',
  repo = process.env.RALLYPOINT_GITHUB_REPO ?? '',
}) => {
  await connection();
  const data = await readDelivery(repo, branch).catch(() => null);
  return (
    <section className={styles.panel} aria-label="Delivery">
      <div className={styles.header}>
        <div>
          <small>
            Rallypoint {mode} / {branch}
          </small>
          <h2>Delivery</h2>
          <p>{repo || 'GitHub repository not configured'}</p>
        </div>
        {data && (
          <DeliveryMetrics
            durations={data.pulls.flatMap((p) =>
              p.merged ? [Date.parse(p.merged) - Date.parse(p.created)] : [],
            )}
          />
        )}
      </div>
      {data ? (
        <>
          <DeliveryQueue pulls={data.pulls} />
          <p className={styles.note}>
            {data.truncated && 'Showing the 15 most recently updated open PRs. '}
            Review and local check reports apply to the displayed commit. GitHub data may lag by a
            minute. Median uses the displayed merges.
          </p>
        </>
      ) : (
        <p role="status">
          GitHub data unavailable. Check the repository setting and read access on the server.
        </p>
      )}
    </section>
  );
};
