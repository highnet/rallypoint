import type { Metadata } from "next";
import Link from "next/link";

import { Outcome, Ref, TargetChip } from "../_components/chips";
import { LearnContents, LearnLinks } from "../_components/learn";
import { Empty, Gate, PageHead, QueryErrors, Section, sectionHeadingId, TimeAgo } from "../_components/states";
import { cap, formatDelta, word } from "../_lib/format";
import { getConcepts, getSwarmContext } from "../_lib/queries";
import type { ConceptTrialRow, TrialOutcome } from "../_lib/types";

export const metadata: Metadata = { title: cap(word("concepts")) };

/** The cell for one concept on one target: its latest outcome and how many trials. */
function Cell({ trials }: { trials: ConceptTrialRow[] }) {
  if (trials.length === 0) {
    return (
      <span className="rp-soft">
        <span aria-hidden="true">–</span> untried
      </span>
    );
  }
  const latest = trials[trials.length - 1]!;
  const counts = trials.reduce<Record<TrialOutcome, number>>(
    (acc, trial) => ({ ...acc, [trial.outcome]: acc[trial.outcome] + 1 }),
    { gained: 0, lost: 0, neutral: 0 },
  );
  return (
    <span className="rp-cell">
      <Outcome outcome={latest.outcome} />
      {latest.delta !== null ? <span className="rp-soft">{formatDelta(latest.delta)}</span> : null}
      {trials.length > 1 ? (
        <span className="rp-soft">
          {trials.length} trials: {counts.gained} gained, {counts.lost} lost, {counts.neutral} neutral
        </span>
      ) : null}
    </span>
  );
}

export default async function ConceptsPage() {
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { concepts, trials, targets, errors } = await getConcepts();
  const conceptsUnavailable = errors.some(({ table }) => table === "swarm_concepts");
  const trialsUnavailable = errors.some(({ table }) => table === "swarm_concept_trials");
  const matrixTitle = `${cap(word("concept"))} × ${word("target")}`;
  const evidenceTitle = `What each ${word("concept")} means`;
  const byConcept = new Map<string, Map<string, ConceptTrialRow[]>>();
  for (const trial of trials) {
    const byTarget = byConcept.get(trial.concept_id) ?? new Map<string, ConceptTrialRow[]>();
    const targetTrials = byTarget.get(trial.target) ?? [];
    targetTrials.push(trial);
    byTarget.set(trial.target, targetTrials);
    byConcept.set(trial.concept_id, byTarget);
  }
  const evidenceId = (id: string) => `concept-evidence-${id}`;

  return (
    <>
      <PageHead
        title={cap(word("concepts"))}
        lede={`Ideas that can travel between ${word("targets")}. A ${word("concept")} that gained on one ${word("target")} is the first thing to try on the others.`}
      />
      <LearnContents sections={concepts.length ? [
        { id: sectionHeadingId(matrixTitle), label: "Outcome matrix" },
        { id: sectionHeadingId(evidenceTitle), label: "Concept evidence" },
      ] : []} />
      <QueryErrors errors={errors} />
      {concepts.length === 0 ? (
        <Empty>
          {conceptsUnavailable ? "Concepts are unavailable." : (
            <>No {word("concepts")} yet. Add one with <code>npx rallypoint swarm concept add</code>.</>
          )}
        </Empty>
      ) : (
        <>
          <Section title={matrixTitle} lede="The latest outcome for each target. Follow a concept to see its evidence and previous trials.">
            <div className="rp-scroll" role="region" aria-label={`${cap(word("concepts"))} matrix`} tabIndex={0}>
              <table className="rp-table rp-matrix">
                <thead>
                  <tr>
                    <th scope="col">{cap(word("concept"))}</th>
                    {targets.map((target) => (
                      <th key={target.id} scope="col">
                        <TargetChip id={target.id} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {concepts.map((concept) => (
                    <tr key={concept.id}>
                      <th scope="row">
                        <a href={`#${encodeURIComponent(evidenceId(concept.id))}`}>{concept.name}</a>
                        <br />
                        <code className="rp-soft">{concept.id}</code>
                      </th>
                      {targets.map((target) => (
                        <td key={target.id}>
                          {trialsUnavailable ? <span className="rp-soft">Unavailable</span> : (
                            <Cell trials={byConcept.get(concept.id)?.get(target.id) ?? []} />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
          <Section title={evidenceTitle} lede="Read the idea, then open a target’s trial history for its outcomes and references.">
            <ul className="rp-learn-cards rp-learn-evidence">
              {concepts.map((concept) => {
                const byTarget = byConcept.get(concept.id);
                return (
                  <li key={concept.id}>
                    <h3 id={evidenceId(concept.id)}>{concept.name}</h3>
                    <p>{concept.description || "No description recorded."}</p>
                    {byTarget?.size ? targets.flatMap((target) => {
                      const targetTrials = byTarget.get(target.id);
                      if (!targetTrials?.length) return [];
                      return (
                        <details key={target.id}>
                          <summary>
                            <TargetChip id={target.id} /> · {targetTrials.length} {targetTrials.length === 1 ? "trial" : "trials"}
                          </summary>
                          <ol className="rp-list">
                            {targetTrials.toReversed().map((trial) => (
                              <li key={trial.id}>
                                <Outcome outcome={trial.outcome} />{" "}
                                {trial.delta !== null ? <span>{formatDelta(trial.delta)} · </span> : null}
                                <TimeAgo at={trial.created_at} />{" "}
                                {trial.ref ? <Ref value={trial.ref} /> : null}
                              </li>
                            ))}
                          </ol>
                          <Link href={`/swarm/targets/${encodeURIComponent(target.id)}`}>View {target.name}</Link>
                        </details>
                      );
                    }) : <Empty>{trialsUnavailable ? "Trial evidence is unavailable." : "No trial evidence recorded yet."}</Empty>}
                  </li>
                );
              })}
            </ul>
          </Section>
        </>
      )}
      <LearnLinks links={[
        { href: "/swarm/targets", label: "Explore targets" },
        { href: "/swarm/buried", label: "Read lessons from buried ideas" },
        { href: "/swarm/how-it-works", label: "See how a change is measured" },
      ]} />
    </>
  );
}
