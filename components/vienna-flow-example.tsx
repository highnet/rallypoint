"use client";

import { DeliveryQueue } from "@/registry/rallypoint/ui/queue";
import { githubFleet } from "@/registry/rallypoint/ui/fleet";
import type { Pull } from "@/registry/rallypoint/ui/delivery";
import { useEffect, useRef, useState } from "react";
import { buildSwarmGraph, workNodeId, type SwarmInput, type SwarmStage } from "@/registry/rallypoint/swarm-ui/app/swarm/_graph/model";
import { createSwarmGraph, type SwarmGraphRenderer } from "@/registry/rallypoint/swarm-ui/app/swarm/_graph/render";
import styles from "./vienna-flow-example.module.css";

// Fictional sample data: no repository or customer records are loaded.
const pulls: Pull[] = [
  { number: 12, title: "Improve the template catalog", url: "#flow-example", owner: "owner", branch: "agent/12-catalog", head: "a12bc34", created: "2026-01-08", merged: null, draft: false, held: false, review: "Changes requested", checks: "Passed" },
  { number: 11, title: "Clarify project recovery", url: "#flow-example", owner: "owner", branch: "agent/11-recovery", head: "b23cd45", created: "2026-01-07", merged: "2026-01-08", draft: false, held: false, review: "Approved", checks: "Passed" },
];
const work = githubFleet([
  { id: "catalog", sector: "templates", title: "Improve the template catalog", pr: 12, branch: "", stage: "review" as SwarmStage, label: "Catalog · review feedback", agent: "Reviewer · checking changes" },
  { id: "recovery", sector: "templates", title: "Clarify project recovery", pr: 11, branch: "", stage: "merged" as SwarmStage, label: "Recovery · merged", agent: "Owner · checks passed" },
], pulls);
const graphInput: SwarmInput = {
  integrationBranch: "main", asOf: "2026-01-08T12:00:00Z",
  sectors: [{ id: "templates", label: "Templates", color: "#286b79" }],
  workItems: work,
  agents: [
    { id: "sample-owner", label: "Owner", role: "worker", status: "working", sector: "templates", workItem: "catalog", activity: "Running checks", lastSeen: "2026-01-08T11:59:00Z" },
    { id: "sample-reviewer", label: "Reviewer", role: "reviewer", status: "working", sector: "templates", workItem: "catalog", activity: "Reviewing changes", lastSeen: "2026-01-08T11:59:00Z" },
  ], events: [],
};

export function ViennaFlowExample() {
  const [selected, setSelected] = useState(12);
  const active = work.find((item) => item.pr === selected)!;
  const graphHost = useRef<HTMLDivElement>(null);
  const renderer = useRef<SwarmGraphRenderer | null>(null);
  useEffect(() => {
    if (!graphHost.current) return;
    const graph = createSwarmGraph(graphHost.current, {
      title: "Sample Flow fleet graph", reducedMotion: true, intro: "none",
      theme: { fg: "var(--ink)", fgMuted: "var(--ink-soft)", fgFaint: "var(--ink-soft)", line: "var(--rule)", lineStrong: "var(--ink-soft)", panel: "var(--paper)", panelRaised: "var(--paper-sunk)", neutral: "var(--ink-soft)" },
      onSelect: (node) => {
        if (node.workItem?.pr) setSelected(node.workItem.pr);
      },
    });
    renderer.current = graph;
    graph.update(buildSwarmGraph(graphInput, { lifetimes: null }));
    return () => { graph.destroy(); renderer.current = null; };
  }, []);
  useEffect(() => { renderer.current?.highlight(workNodeId(active.id)); }, [active.id]);
  return (
    <div className={styles.example} id="flow-example">
      <p className={styles.caption}>Illustrative sample data · no sign-in required</p>
      <div className={styles.graph} aria-label="Sample fleet graph">
        <div ref={graphHost} className={styles.canvas} />
        <p className={styles.root}>Select a sample branch</p>
        <ul>{work.map((item) => <li key={item.pr}><button type="button" aria-pressed={selected === item.pr} onClick={() => setSelected(item.pr)}>{item.label}</button><code>{item.branch}</code></li>)}</ul>
        <p aria-live="polite"><strong>{active.agent}</strong> · Status: {active.stage}</p>
      </div>
      <h3>Delivery queue</h3>
      <DeliveryQueue pulls={pulls} />
    </div>
  );
}
