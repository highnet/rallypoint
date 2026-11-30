import type { Metadata } from "next";

import { IssuePr, StatusTag, TargetChip } from "../_components/chips";
import { RoleTag } from "../_components/role";
import { Empty, FilterBar, Gate, PageHead, QueryErrors, RelatedLinks, Section, TimeAgo } from "../_components/states";
import { isLiveSession } from "../_lib/fleet-graph";
import { cap, formatMinutes, word } from "../_lib/format";
import { getSessions, getSwarmContext } from "../_lib/queries";
import type { SessionStatus } from "../_lib/types";

export const metadata: Metadata = { title: cap(word("sessions")) };

const STATUSES: (SessionStatus | "silent")[] = ["working", "silent", "ended", "abandoned"];

export default async function SessionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const status = STATUSES.find((entry) => entry === params.status);
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const now = Date.now();
  const { sessions, errors } = await getSessions(status, now);

  return (
    <>
      <PageHead
        title={cap(word("sessions"))}
        lede={`Each ${word("session")} does one role, logs its progress, and leaves a retro for the improver.`}
      />
      <QueryErrors errors={errors} />
      <FilterBar
        label="Status"
        options={[
          { href: "/swarm/sessions", label: "All", current: !status },
          ...STATUSES.map((entry) => ({
            href: `/swarm/sessions?status=${entry}`,
            label: entry,
            current: status === entry,
          })),
        ]}
      />
      <Section id="session-history" title="Session history" lede="Open progress notes and read retros alongside the role and delivery record.">
        {sessions.length === 0 ? (
          <Empty>
            {errors.length ? "Session history is unavailable." : status ? `No ${status} ${word("sessions")}.` : `No ${word("sessions")} yet.`}
          </Empty>
        ) : (
          <ol className="rp-cards">
            {sessions.map((session) => {
              const live = isLiveSession(session, now);
              const last = live ? now : Date.parse(session.ended_at ?? session.last_seen_at ?? session.started_at);
              const duration = (last - Date.parse(session.started_at)) / 60_000;
              return (
              <li id={`session-${session.id}`} key={session.id}>
                <h3>{session.agent ?? "Unnamed session"}</h3>
                <div className="rp-card-meta">
                  <RoleTag role={session.role} />
                  <TargetChip id={session.target} />
                  <IssuePr issue={session.issue} pr={session.pr} />
                  {session.status === "working" && !isLiveSession(session, now) ? (
                    <span className="rp-tag">Silent since <TimeAgo at={session.last_seen_at ?? session.started_at} /></span>
                  ) : <StatusTag status={session.status} />}
                  <span>Started <TimeAgo at={session.started_at} /></span>
                  {Number.isFinite(duration) && duration >= 0 ? <span>Duration {formatMinutes(duration)}</span> : null}
                </div>
                {session.summary ? <p>{session.summary}</p> : null}
                {session.progress.length > 0 ? (
                  <details className="rp-details">
                    <summary>
                      {session.progress.length} progress note{session.progress.length === 1 ? "" : "s"}
                    </summary>
                    <ol className="rp-notes">
                      {session.progress.map((note) => (
                        <li key={note.id}>
                          <TimeAgo at={note.created_at} /> {note.note}
                        </li>
                      ))}
                    </ol>
                  </details>
                ) : null}
                {session.retros.length ? <h4>Retrospective</h4> : null}
                {session.retros.map((retro) => (
                  <dl className="rp-facts rp-retro" key={retro.id}>
                    <div>
                      <dt>Went well</dt>
                      <dd>{retro.went_well ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>Friction</dt>
                      <dd>{retro.friction ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>Suggestion</dt>
                      <dd>{retro.suggestion ?? "—"}</dd>
                    </div>
                  </dl>
                ))}
              </li>
              );
            })}
          </ol>
        )}
      </Section>
      <RelatedLinks links={[
        { href: "/swarm/fleet", label: "See the live fleet" },
        { href: "/swarm/protocol#s-how-it-changes", label: "See how retros change the protocol" },
      ]} />
    </>
  );
}
