import type { Metadata } from "next";
import Link from "next/link";

import { IssuePr, Ref, TargetChip } from "../_components/chips";
import { Empty, FilterBar, Gate, GithubProblem, PageHead, QueryErrors, TimeAgo } from "../_components/states";
import { cap, formatScore, word } from "../_lib/format";
import { getNews, getSwarmContext, type NewsItem } from "../_lib/queries";

export const metadata: Metadata = { title: "News" };

const categories = [
  { id: "all", label: "All updates" },
  { id: "version", label: cap(word("versions")) },
  { id: "buried", label: `${cap(word("ideas"))} ${word("buried")}` },
  { id: "protocol", label: "Protocol" },
  { id: "merged", label: "Merged pull requests" },
] as const;

function Story({ item }: { item: NewsItem }) {
  let title;
  let label;
  let summary;
  let target;
  let reference;
  let href;
  switch (item.kind) {
    case "version":
      title = item.row.version;
      label = cap(word("shipped"));
      summary = item.row.notes;
      target = item.row.target;
      reference = <Ref value={item.row.pr} />;
      href = `/swarm/versions#version-${item.row.id}`;
      break;
    case "buried":
      title = item.row.idea;
      label = cap(word("buried"));
      summary = item.row.lesson;
      target = item.row.target;
      reference = <IssuePr issue={item.row.issue} pr={item.row.pr} />;
      href = `/swarm/buried#buried-${item.row.id}`;
      break;
    case "protocol":
      title = item.row.summary;
      label = `Protocol ${item.row.version}`;
      reference = <IssuePr issue={item.row.issue} pr={item.row.pr} />;
      href = "/swarm/protocol#s-how-it-changes";
      break;
    case "merged":
      title = item.item.title;
      label = "Merged";
      reference = <Ref value={item.item.number} />;
  }
  return (
    <li>
      <article>
        <div className="rp-card-meta">
          <span className="rp-tag">{label}</span>
          {target ? <TargetChip id={target} /> : null}
          {reference}
          <TimeAgo at={item.at} />
        </div>
        <h2>{href ? <Link href={href}>{title}</Link> : title}</h2>
        {item.kind === "version" && item.row.score !== null ? (
          <p><strong>{cap(word("score"))}</strong> {formatScore(item.row.score)}</p>
        ) : null}
        {summary ? <p>{summary}</p> : null}
      </article>
    </li>
  );
}

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const params = await searchParams;
  const category = categories.find(({ id }) => id === params.kind)?.id ?? "all";
  const { items, github, errors } = await getNews(category === "all" ? undefined : category);
  const githubError = !github.ok && github.reason === "error";
  const incomplete = errors.length > 0 || githubError;

  return (
    <>
      <PageHead
        title="News"
        lede={`Follow ${word("versions")} ${word("shipped")}, ${word("ideas")} ${word("buried")}, protocol changes and merged pull requests.`}
      />
      <FilterBar label="Update type" options={categories.map(({ id, label }) => ({
        label,
        href: id === "all" ? "/swarm/news" : `/swarm/news?kind=${id}`,
        current: id === category,
      }))} />
      <QueryErrors errors={errors} />
      {githubError ? (
        <GithubProblem failure={github}>
          <p className="rp-soft">Merged pull requests come from GitHub. Other updates come from swarm memory.</p>
        </GithubProblem>
      ) : null}
      {items.length === 0 ? (
        <Empty>
          {incomplete ? "No updates could be shown for this view." : category === "all"
            ? "No updates have been recorded yet." : "No updates match this category."}
        </Empty>
      ) : (
        <ol className="rp-cards">
          {items.map((item) => (
            <Story item={item} key={`${item.kind}-${item.kind === "merged" ? item.item.number : item.row.id}`} />
          ))}
        </ol>
      )}
    </>
  );
}
