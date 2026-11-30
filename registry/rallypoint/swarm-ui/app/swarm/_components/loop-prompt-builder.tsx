'use client';

import { useId, useState } from 'react';

import { buildLoopPrompt, LOOP_MODES } from '../_lib/protocol';
import { CopyBlock } from './states';

const controls = [
  {
    id: 'pace',
    label: 'Pace',
    options: [
      ['', 'Self-paced'],
      ['10m', '10 minutes'],
      ['20m', '20 minutes'],
      ['30m', '30 minutes'],
      ['1h', '1 hour'],
    ],
  },
  {
    id: 'concurrency',
    label: 'Spawn limit per agent',
    options: ['1', '2', '3', '4', '6', '8'].map((n) => [n, n]),
  },
  {
    id: 'budget',
    label: 'Session budget',
    options: [['', 'Unbounded'], ...['6', '12', '24'].map((n) => [n, n])],
  },
  {
    id: 'focus',
    label: 'Focus',
    options: [
      ['balanced', 'Balanced'],
      ['finish-first', 'Finish first'],
      ['experiments', 'Experiments'],
      ['port-concepts', 'Port concepts'],
    ],
  },
  {
    id: 'effort',
    label: 'Session effort',
    options: [
      ['default', 'Default'],
      ['high', 'High'],
    ],
  },
  {
    id: 'escalations',
    label: 'Escalations',
    options: [
      ['notify', 'Notify me'],
      ['log', 'In the log'],
    ],
  },
] as const;

export function LoopPromptBuilder({
  repo,
  branch,
  targets,
}: {
  repo: string;
  branch: string;
  targets: ReadonlyArray<{ id: string; name: string }>;
}) {
  const idPrefix = useId();
  const [mode, setMode] = useState<keyof typeof LOOP_MODES>('conductor');
  const [settings, setSettings] = useState({
    pace: '',
    concurrency: '4',
    budget: '',
    focus: 'balanced',
    effort: 'default',
    escalations: 'notify',
  });
  const [selected, setSelected] = useState(() => targets.map(({ id }) => id));
  const selectedTargets = targets.filter(({ id }) => selected.includes(id));
  const hasTargets = targets.length === 0 || selectedTargets.length > 0;
  const prompt = buildLoopPrompt({
    repo,
    branch,
    mode,
    ...settings,
    targets: selectedTargets.length === targets.length ? [] : selectedTargets.map(({ id }) => id),
  });

  return (
    <div>
      <div className="rp-loop-controls">
        <div>
          <label htmlFor={`${idPrefix}-mode`}>Loop</label>
          <select
            id={`${idPrefix}-mode`}
            value={mode}
            onChange={(event) => setMode(event.target.value as keyof typeof LOOP_MODES)}
          >
            {Object.entries(LOOP_MODES).map(([id, { label }]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        {controls.map(({ id, label, options }) => (
          <div key={id}>
            <label htmlFor={`${idPrefix}-${id}`}>{label}</label>
            <select
              id={`${idPrefix}-${id}`}
              value={settings[id]}
              onChange={(event) => setSettings({ ...settings, [id]: event.target.value })}
            >
              {options.map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <p className="rp-soft">{LOOP_MODES[mode].description}</p>
      {targets.length > 1 && (
        <fieldset className="rp-loop-targets">
          <legend>Targets</legend>
          {targets.map(({ id, name }) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={selected.includes(id)}
                onChange={(event) =>
                  setSelected(
                    event.target.checked
                      ? [...selected, id]
                      : selected.filter((target) => target !== id),
                  )
                }
              />
              {name}
            </label>
          ))}
        </fieldset>
      )}
      {hasTargets ? (
        <CopyBlock id="rp-loop-prompt-preview" label="Copy the loop prompt" text={prompt} />
      ) : (
        <p role="status">Select at least one target to build a prompt.</p>
      )}
    </div>
  );
}
