"use client";

import { DeliveryQueue } from "@/registry/rallypoint/ui/queue";
import { githubFleet } from "@/registry/rallypoint/ui/fleet";
import type { Pull } from "@/registry/rallypoint/ui/delivery";
import { useState } from "react";
import styles from "./vienna-flow-example.module.css";

// Fictional sample data: no repository or customer records are loaded.
const pulls: Pull[] = [
  { number: 12, title: "Improve the template catalog", url: "#flow-example", owner: "owner", branch: "agent/12-catalog", head: "a12bc34", created: "2026-01-08", merged: null, draft: false, held: false, review: "Changes requested", checks: "Passed" },
  { number: 11, title: "Clarify project recovery", url: "#flow-example", owner: "owner", branch: "agent/11-recovery", head: "b23cd45", created: "2026-01-07", merged: "2026-01-08", draft: false, held: false, review: "Approved", checks: "Passed" },
];
const work = githubFleet([
  { pr: 12, branch: "", stage: "review", label: "Catalog · review feedback", agent: "Reviewer · checking changes" },
  { pr: 11, branch: "", stage: "merged", label: "Recovery · merged", agent: "Owner · checks passed" },
], pulls);

export function ViennaFlowExample() {
  const [selected, setSelected] = useState(12);
  const active = work.find((item) => item.pr === selected)!;
  return (
    <div className={styles.example} id="flow-example">
      <p className={styles.caption}>Illustrative sample data · no sign-in required</p>
      <div className={styles.graph} aria-label="Sample fleet graph">
        <p className={styles.root}>main <span>integration branch</span></p>
        <ul>{work.map((item) => <li key={item.pr}><button type="button" aria-pressed={selected === item.pr} onClick={() => setSelected(item.pr)}>{item.label}</button><code>{item.branch}</code></li>)}</ul>
        <p aria-live="polite"><strong>{active.agent}</strong> · Status: {active.stage}</p>
      </div>
      <h3>Delivery queue</h3>
      <DeliveryQueue pulls={pulls} />
    </div>
  );
}
