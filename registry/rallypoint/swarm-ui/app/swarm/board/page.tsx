import type { Metadata } from "next";
import Link from "next/link";

import { IssuePr, KindChip, Ref, TargetChip, Verdict } from "../_components/chips";
import { ResultOutcome } from "../_components/results";
import { Empty, FilterBar, Gate, PageHead, QueryErrors, RelatedLinks, Section, TimeAgo } from "../_components/states";
import { cap, formatScore, word } from "../_lib/format";
import { BOARD_KINDS, getBoard, getSwarmContext, type BoardEntry, type BoardKind } from "../_lib/queries";
import { swarmConfig } from "../swarm.config";

export const metadata: Metadata = { title: "Board" };

const kindLabel = (kind: BoardKind): string =>
  ({
    result: cap(word("results")),
    version: cap(word("versions")),
    buried: cap(word("buried")),
    protocol: "Protocol",
    message: cap(word("messages")),
  })[kind];

function Entry({ entry }: { entry: BoardEntry }) {
  switch (entry.kind) {
    case "result":
      return (
        <>
          <span className="rp-tag">{cap(word("result"))}</span>{" "}
          <Link className="rp-mono" href={`/swarm/results/${entry.row.id}`}>
            #{entry.row.id}
          </Link>{" "}
          <TargetChip id={entry.row.target} /> <IssuePr issue={entry.row.issue} pr={entry.row.pr} />{" "}
          <Verdict passed={entry.row.passed} /> <ResultOutcome result={entry.row} />
        </>
      );
    case "version":
      return (
        <>
          <span className="rp-tag">{cap(word("shipped"))}</span> <TargetChip id={entry.row.target} />{" "}
          <Link className="rp-mono" href={`/swarm/versions#version-${entry.row.id}`}>{entry.row.version}</Link>
          {entry.row.score !== null ? <> · {formatScore(entry.row.score)}</> : null} · PR <Ref value={entry.row.pr} />
        </>
      );
    case "buried":
      return (
        <>
          <span className="rp-tag">{cap(word("buried"))}</span> <TargetChip id={entry.row.target} /> <Link href={`/swarm/buried#buried-${entry.row.id}`}>{entry.row.idea}</Link>{" "}
          <IssuePr issue={entry.row.issue} pr={entry.row.pr} />
          {entry.row.lesson ? <p className="rp-soft">{entry.row.lesson}</p> : null}
        </>
      );
    case "protocol":
      return (
        <>
          <span className="rp-tag">Protocol {entry.row.version}</span> {entry.row.summary}{" "}
          <IssuePr issue={entry.row.issue} pr={entry.row.pr} />
        </>
      );
    case "message":
      return (
        <>
          <KindChip kind={entry.row.kind} /> <span className="rp-mono">{entry.row.author ?? "—"}</span>
          {entry.row.ref ? (
            <>
              {" "}
              on <Ref value={entry.row.ref} />
            </>
          ) : null}
          : <Link href={`/swarm/messages/${entry.row.id}`}>{entry.row.topic || entry.row.body}</Link>
        </>
      );
  }
}

function href(params: { kind?: string; target?: string }) {
  const query = new URLSearchParams();
  if (params.kind) query.set("kind", params.kind);
  if (params.target) query.set("target", params.target);
  const text = query.toString();
  return text ? `/swarm/board?${text}` : "/swarm/board";
}

export default async function BoardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const kind = BOARD_KINDS.find((entry) => entry === params.kind);
  const target = typeof params.target === "string" ? params.target : undefined;
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { entries, errors } = await getBoard({ kind, target });

  return (
    <>
      <PageHead
        title="Board"
        lede={`The full record from memory, newest first: ${word("results")}, ${word("versions")}, ${word("ideas")} ${word("buried")}, protocol changes and ${word("messages")}.`}
      />
      <QueryErrors errors={errors} />
      <RelatedLinks links={[
        { href: "/swarm/messages?state=waiting", label: "Threads waiting for a reply" },
        { href: "/swarm/rallypoint", label: "Claims, reviews and merges" },
      ]} />
      <Section id="board-records" title="Activity records">
        <FilterBar
          label="Kind"
          options={[
            { href: href({ target }), label: "All", current: !kind },
            ...BOARD_KINDS.map((entry) => ({ href: href({ kind: entry, target }), label: kindLabel(entry), current: kind === entry })),
          ]}
        />
        <FilterBar
          label={cap(word("target"))}
          options={[
            { href: href({ kind }), label: "All", current: !target },
            ...swarmConfig.targets.map((entry) => ({
              href: href({ kind, target: entry.id }),
              label: entry.name,
              current: target === entry.id,
            })),
          ]}
        />
        {entries.length === 0 ? (
          <Empty>
            {errors.length ? "The requested records are unavailable." : kind || target ? (
              "Nothing recorded for this filter yet."
            ) : (
              <>
                Nothing recorded yet. The board fills as agents run the referee, ship{" "}
                {word("versions")}, bury losing {word("ideas")} and post {word("messages")}. Start by opening issues with{" "}
                <code>npx rallypoint swarm plan plan.json</code>.
              </>
            )}
          </Empty>
        ) : (
          <ol className="rp-cards">
            {entries.map((entry) => (
              <li key={`${entry.kind}-${entry.row.id}`}>
                <article>
                  <p className="rp-card-meta"><TimeAgo at={entry.at} /></p>
                  <Entry entry={entry} />
                </article>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  );
}
