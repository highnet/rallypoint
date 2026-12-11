import { DeliveryDashboard } from "../../_rallypoint/dashboard";
import { swarmConfig } from "../swarm.config";
import type { Metadata } from "next";

import { LabelChip, TargetChip } from "../_components/chips";
import { KanbanBoard, KanbanCard, KanbanLane, KanbanSearchButton, KanbanSearchInput } from "../_components/kanban";
import { Gate, GithubProblem, PageHead, RelatedLinks, TimeAgo } from "../_components/states";
import { githubRepoUrl, targetsOf } from "../_lib/github";
import { getLanes, getSwarmContext } from "../_lib/queries";

export const metadata: Metadata = { title: "Rallypoint" };

export default async function RallypointPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { lanes, github, repo } = await getLanes();
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const needle = query.toLowerCase();
  const visible = lanes.map((lane) => {
    const items = needle
      ? lane.items.filter((item) =>
        item.title.toLowerCase().includes(needle) ||
        String(item.number) === needle.replace(/^#/, "") ||
        item.labels.some(({ name }) => name.toLowerCase().includes(needle)),
      )
      : lane.items;
    return { ...lane, id: `lane-${lane.id}`, status: lane.id, count: items.length, items };
  });
  const count = visible.reduce((total, lane) => total + lane.count, 0);

  return (
    <>
      <DeliveryDashboard mode="Swarm" repo={repo ?? ""} branch={swarmConfig.integrationBranch} />
      <PageHead
        title="Rallypoint"
        lede="Track issues and pull requests from ready to merged."
      >
        {repo ? (
          <p>
            <a href={githubRepoUrl("/issues") ?? "#"} rel="noreferrer" target="_blank">
              Issues on GitHub
            </a>{" "}
            ·{" "}
            <a href={githubRepoUrl("/pulls") ?? "#"} rel="noreferrer" target="_blank">
              Pull requests
            </a>
          </p>
        ) : null}
      </PageHead>

      {!github.ok ? (
        <GithubProblem failure={github}>
          <p className="rp-soft">GitHub reads are cached for two minutes.</p>
        </GithubProblem>
      ) : (
        <>
          <div className="rp-kanban-toolbar">
            <form action="/swarm/rallypoint" className="rp-kanban-search" method="get" role="search">
              <label htmlFor="rallypoint-search">Search work</label>
              <KanbanSearchInput defaultValue={query} id="rallypoint-search" maxLength={100} name="q" placeholder="Title, #number, or label" />
              <KanbanSearchButton>Search</KanbanSearchButton>
              {query ? <a href="/swarm/rallypoint">Clear</a> : null}
            </form>
            <p className="rp-kanban-summary">
              {count} {count === 1 ? "item" : "items"}{query ? " found" : ""}
              {github.truncated ? " · 300 recently updated items scanned" : ""}
            </p>
          </div>
          {query && count === 0 ? <p className="rp-kanban-no-results">No matching issues or pull requests.</p> : null}
          <KanbanBoard label="Rallypoint workflow board" lanes={visible}>
            {visible.map((lane) => (
              <KanbanLane count={lane.count} description={lane.description} id={lane.id} key={lane.id} label={lane.label}>
                {lane.items.length === 0 ? (
                  <p className="rp-kanban-empty">{query ? "No matches in this lane." : "Nothing in this lane."}</p>
                ) : (
                  <ul className="rp-kanban-cards">
                    {lane.items.map((item) => (
                      <KanbanCard key={item.number}>
                        <span className="rp-kanban-ref">{item.isPullRequest ? "PR" : "Issue"} #{item.number}</span>
                        <a className="rp-kanban-card-title" href={item.url} rel="noreferrer" target="_blank">
                          {item.title}
                        </a>
                        <div className="rp-kanban-card-labels">
                          {targetsOf(item).map((id) => <TargetChip id={id} key={id} />)}
                          {item.labels
                            .filter((label) => !label.name.startsWith("target:"))
                            .map((label) => <LabelChip color={label.color} key={label.name} name={label.name} />)}
                        </div>
                        <div className="rp-kanban-card-time">
                          {lane.status === "merged" ? "Merged " : "Updated "}
                          <TimeAgo at={lane.status === "merged" ? item.mergedAt : item.updatedAt} />
                        </div>
                      </KanbanCard>
                    ))}
                  </ul>
                )}
              </KanbanLane>
            ))}
          </KanbanBoard>
        </>
      )}
      <RelatedLinks links={[
        { href: "/swarm/fleet", label: "See who is working" },
        { href: "/swarm/protocol", label: "Read the delivery rules" },
        { href: "/swarm/news", label: "Read the swarm's news" },
      ]} />
    </>
  );
}
