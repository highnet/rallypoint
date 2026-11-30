import type { Metadata } from "next";

import { NextLink } from "../_components/bands";
import { IssuePr, TargetChip } from "../_components/chips";
import { Empty, Gate, PageHead, QueryErrors, Section, TimeAgo } from "../_components/states";
import { cap, jsonEntries, word } from "../_lib/format";
import { getBuried, getSwarmContext } from "../_lib/queries";

export const metadata: Metadata = { title: `${cap(word("ideas"))} ${word("buried")}` };

export default async function BuriedPage() {
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { buried, errors } = await getBuried();

  return (
    <>
      <PageHead
        title={`${cap(word("ideas"))} ${word("buried")}`}
        lede={`${cap(word("ideas"))} kept with the evidence and lessons that can inform the next attempt.`}
      />
      <QueryErrors errors={errors} />
      <Section title="What the swarm learned">
      {buried.length === 0 ? (
        <Empty>
          {errors.length ? "The lessons are unavailable." : (
            <>Nothing {word("buried")} yet. A worker records a lesson with <code>npx rallypoint swarm bury</code>.</>
          )}
        </Empty>
      ) : (
        <ol className="rp-cards">
          {buried.map((row) => {
            const numbers = jsonEntries(row.numbers);
            return (
              <li id={`buried-${row.id}`} key={row.id}>
                <div className="rp-card-meta">
                  <TargetChip id={row.target} />
                  <IssuePr issue={row.issue} pr={row.pr} />
                  {row.concept ? (
                    <span>
                      {word("concept")} <code>{row.concept}</code>
                    </span>
                  ) : null}
                  <TimeAgo at={row.created_at} />
                </div>
                <h2>{row.idea}</h2>
                <dl className="rp-facts">
                  {row.reason ? (
                    <div>
                      <dt>Why the work stopped</dt>
                      <dd>{row.reason}</dd>
                    </div>
                  ) : null}
                  {row.lesson ? (
                    <div>
                      <dt>Lesson</dt>
                      <dd>{row.lesson}</dd>
                    </div>
                  ) : null}
                </dl>
                {numbers.length ? (
                  <details className="rp-result-evidence">
                    <summary>Measured evidence</summary>
                    <dl className="rp-facts">
                      {numbers.map(([key, value]) => (
                        <div key={key}>
                          <dt><code>{key}</code></dt>
                          <dd className="rp-break">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      </Section>
      <p><NextLink href="/swarm/concepts">Compare evidence across targets</NextLink></p>
    </>
  );
}
