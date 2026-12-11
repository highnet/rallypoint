import { projectMode } from "../../_rallypoint/mode";
import { FlowFleet } from "../_components/flow-fleet";
import { swarmConfig } from "../swarm.config";
import type { Metadata } from "next";
import Link from "next/link";

import { DeliveryBar } from "../_components/charts";
import { IssuePr, StatusTag, TargetChip } from "../_components/chips";
import { FleetGraph } from "../_components/fleet-graph";
import { RoleTag } from "../_components/role";
import { Empty, Figures, Gate, PageHead, QueryErrors, RelatedLinks, Section, SectionContents, TimeAgo } from "../_components/states";
import { cap, formatNumber, word } from "../_lib/format";
import { githubRepoUrl } from "../_lib/github";
import { getFleet, getFleetGraph, getSwarmContext } from "../_lib/queries";

export const metadata: Metadata = { title: "Fleet" };

export default async function FleetPage() {
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  if (projectMode("swarm") !== "swarm") return <FlowFleet />;
  const readings = getFleet();
  const [{ fleet, errors }, graph] = await Promise.all([
    readings,
    getFleetGraph(readings.then(({ fleet }) => fleet)),
  ]);
  // One panel for every failed read, the table's and the graph's.
  const failed = [...errors, ...graph.errors];
  const historyUnavailable = graph.errors.some(({ table }) => table === "swarm_sessions");
  const summary = [
    { label: `Active ${word("sessions")}`, value: errors.length ? "Unavailable" : formatNumber(fleet.length) },
    { label: `Active ${word("targets")}`, value: errors.length ? "Unavailable" : formatNumber(new Set(fleet.flatMap(({ target }) => target ? [target] : [])).size) },
  ];

  return (
    <>
      <PageHead
        title="Fleet"
        lede={`Where the swarm's effort goes, live, with a replay of its whole history. Below it, every ${word("session")} working now and seen in the last ten minutes, with its latest progress note.`}
      />
      <SectionContents sections={[
        { id: "fleet-graph", label: "Graph and replay" },
        { id: "fleet-active", label: "At work now" },
        { id: "fleet-heartbeats", label: "Missed heartbeats" },
      ]} />
      <QueryErrors errors={failed} />
      <Figures items={summary} />
      <Section id="fleet-graph" title="Graph and replay">
        {graph.delivery ? <DeliveryBar delivery={graph.delivery} /> : null}
        <FleetGraph
          input={graph.input}
          note={graph.githubNote}
          extraSectorIds={swarmConfig.fleetSectors?.map(({ id }) => id)}
          repoUrl={githubRepoUrl()}
        />
      </Section>
      <Section id="fleet-active" title="At work now" lede="Each row is an active session with its latest progress and heartbeat.">
        {fleet.length === 0 ? (
          <Empty>
            {errors.length ? "Live sessions are unavailable." : "Nobody is working right now."}
          </Empty>
        ) : (
          <table className="rp-table rp-reflow">
            <thead>
              <tr>
                <th scope="col">{cap(word("agent"))}</th>
                <th scope="col">Role</th>
                <th scope="col">{cap(word("target"))}</th>
                <th scope="col">Issue / PR</th>
                <th scope="col">Latest note</th>
                <th scope="col">Last seen</th>
              </tr>
            </thead>
            <tbody>
              {fleet.map((row) => (
                <tr key={row.id}>
                  <td className="rp-mono" data-label={cap(word("agent"))}>
                    {row.agent ?? "—"}
                  </td>
                  <td data-label="Role">
                    <RoleTag role={row.role} />
                  </td>
                  <td data-label={cap(word("target"))}>
                    <TargetChip id={row.target} />
                  </td>
                  <td data-label="Issue / PR">
                    <IssuePr issue={row.issue} pr={row.pr} />
                  </td>
                  <td data-label="Latest note">
                    {row.latest_note ?? <span className="rp-soft">—</span>}
                    {row.latest_note_at ? (
                      <span className="rp-soft">
                        {" "}
                        · <TimeAgo at={row.latest_note_at} />
                      </span>
                    ) : null}
                  </td>
                  <td data-label="Last seen">
                    <TimeAgo at={row.last_seen_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section id="fleet-heartbeats" title="Missed heartbeats" lede="A session leaves the live fleet ten minutes after its last heartbeat. Its record stays in Sessions.">
        {graph.recentInactive.length === 0 ? <Empty>{historyUnavailable ? "Session history is unavailable." : "No recent silent or abandoned sessions."}</Empty> : (
          <ul className="rp-cards">
            {graph.recentInactive.map((session) => (
              <li key={session.id}>
                <div className="rp-card-meta">
                  <Link href={`/swarm/sessions?status=${session.status === "working" ? "silent" : "abandoned"}#session-${session.id}`}>{session.agent ?? "Unnamed session"}</Link>
                  <RoleTag role={session.role} />
                  <TargetChip id={session.target} />
                  {session.status === "working" ? <span className="rp-tag">Silent</span> : <StatusTag status={session.status} />}
                  Last seen <TimeAgo at={session.last_seen_at ?? session.started_at} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <RelatedLinks links={[
        { href: "/swarm/sessions", label: "Browse session history" },
        { href: "/swarm/rallypoint", label: "Follow issues and pull requests" },
      ]} />
    </>
  );
}
