import type { Metadata } from "next";

import { NextLink } from "../_components/bands";
import { Ref, TargetChip } from "../_components/chips";
import { Empty, Figures, Gate, PageHead, QueryErrors, Section, TimeAgo } from "../_components/states";
import { cap, formatNumber, formatScore, shortSha, word } from "../_lib/format";
import { getSwarmContext, getVersions } from "../_lib/queries";

export const metadata: Metadata = { title: cap(word("versions")) };

export default async function VersionsPage() {
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { versions, errors } = await getVersions();
  const newest = versions[0];
  const anyScore = versions.some((row) => row.score !== null);

  return (
    <>
      <PageHead
        title={cap(word("versions"))}
        lede={`Every ${word("version")} ${word("shipped")}: recorded by the merger after the pull request merged.`}
      />
      <QueryErrors errors={errors} />
      {newest ? (
        <Figures items={[
          { label: "Latest " + word("version"), value: newest.version },
          { label: "Recorded", value: <TimeAgo at={newest.created_at} /> },
          { label: "Shown in history", value: formatNumber(versions.length) },
        ]} />
      ) : null}
      <Section title="Release history">
      {versions.length === 0 ? (
        <Empty>
          {errors.length ? "The release history is unavailable." : (
            <>Nothing {word("shipped")} yet. The merger records a {word("version")} with <code>npx rallypoint swarm ship</code>.</>
          )}
        </Empty>
      ) : (
        <table className="rp-table rp-reflow">
          <thead>
            <tr>
              <th scope="col">{cap(word("version"))}</th>
              <th scope="col">{cap(word("target"))}</th>
              {anyScore ? <th scope="col">{cap(word("score"))}</th> : null}
              <th scope="col">PR</th>
              <th scope="col">Commit</th>
              <th scope="col">When</th>
              <th scope="col">Notes</th>
            </tr>
          </thead>
          <tbody>
            {versions.map((row) => (
              <tr id={`version-${row.id}`} key={row.id}>
                <td className="rp-mono" data-label={cap(word("version"))}>
                  {row.version}
                </td>
                <td data-label={cap(word("target"))}>
                  <TargetChip id={row.target} />
                </td>
                {anyScore ? <td data-label={cap(word("score"))}>{formatScore(row.score)}</td> : null}
                <td data-label="PR">
                  <Ref value={row.pr} />
                </td>
                <td className="rp-mono" data-label="Commit">
                  {shortSha(row.commit_sha)}
                </td>
                <td data-label="When">
                  <TimeAgo at={row.created_at} />
                </td>
                <td data-label="Notes">{row.notes ?? <span className="rp-soft">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </Section>
      <p><NextLink href="/swarm/news">Read the stories behind the milestones</NextLink></p>
    </>
  );
}
