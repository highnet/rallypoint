'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { stage, type Pull } from './delivery';
import styles from './delivery.module.css';

export const Status = ({ value }: { value: string }) => {
  const tone = ['Passed', 'Approved', 'Merged'].includes(value)
    ? 'good'
    : ['Needs work', 'Changes requested', 'Failed', 'On hold'].includes(value)
      ? 'bad'
      : 'wait';
  return (
    <span className={styles.signal} data-tone={tone}>
      {value}
    </span>
  );
};

export const DeliveryQueue = ({ pulls }: { pulls: Pull[] }) => {
  const [filter, setFilter] = useState('Open');
  const [pending, start] = useTransition();
  const router = useRouter();
  const groups = [
    { name: 'Open', rows: pulls.filter((p) => !p.merged) },
    {
      name: 'Needs attention',
      rows: pulls.filter((p) => ['Needs work', 'On hold'].includes(stage(p))),
    },
    { name: 'Recently merged', rows: pulls.filter((p) => p.merged) },
  ];
  const visible = groups.find((g) => g.name === filter)!.rows;
  return (
    <>
      <div className={styles.controls}>
        {groups.map((g) => (
          <button
            key={g.name}
            type="button"
            aria-pressed={filter === g.name}
            onClick={() => setFilter(g.name)}
          >
            {g.name} · {g.rows.length}
          </button>
        ))}
        <button type="button" disabled={pending} onClick={() => start(() => router.refresh())}>
          {pending ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      <div aria-live="polite">
        {!visible.length && (
          <p className={styles.empty}>
            {filter === 'Needs attention'
              ? 'No holds, requested changes or failed local checks reported.'
              : 'No pull requests in this view.'}
          </p>
        )}
        {visible.map((p) => (
          <article key={p.number} className={styles.row}>
            <div>
              <a href={p.url}>
                #{p.number} {p.title}
              </a>
              <small>
                @{p.owner} · {p.head.slice(0, 7)} · {p.merged ? 'Merged' : 'Opened'}{' '}
                {(p.merged ?? p.created).slice(0, 10)}
              </small>
            </div>
            {p.merged ? (
              <Status value="Merged" />
            ) : (
              <>
                <div>
                  <small>Review</small>
                  <Status value={p.review} />
                </div>
                <div>
                  <small>Local checks</small>
                  <Status value={p.checks} />
                </div>
                <div>
                  <small>Delivery</small>
                  <strong>{stage(p)}</strong>
                </div>
              </>
            )}
          </article>
        ))}
      </div>
    </>
  );
};
