import type { ReactNode } from "react";

import type { NewsRow } from "../_lib/types";
import { Inline } from "./states";

/** What each milestone is called on the page. */
export const MILESTONE_LABEL: Record<NewsRow["milestone"], string> = {
  first: "First version",
  record: "New best",
  goal: "Goal reached",
  comeback: "Comeback",
  other: "Milestone",
};

export const storyHref = (id: number) => `/swarm/news/${id}`;

/** About one minute per 220 words, never less than one. */
export function readMinutes(story: Pick<NewsRow, "body">): number {
  return Math.max(1, Math.round(story.body.split(/\s+/).filter(Boolean).length / 220));
}

/**
 * A story body, written by an agent in a small Markdown subset: `## ` and
 * `### ` headings, `- ` lists, paragraphs, and the inline `code`, **strong**
 * and [label](https://…) links. Nothing else is interpreted and no HTML is
 * ever rendered, so a story can never inject markup into the page.
 */
export function StoryBody({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const chunks = text.replace(/\r\n?/g, "\n").split(/\n{2,}/);
  chunks.forEach((chunk, index) => {
    const lines = chunk.split("\n").filter((line) => line.trim() !== "");
    if (lines.length === 0) return;
    const heading = /^(#{2,3})\s+(.*)$/.exec(lines[0] ?? "");
    const level = heading?.[1]?.length === 2 ? "h2" : "h3";
    const title = heading?.[2] ?? "";
    if (heading && lines.length === 1) {
      const Tag = level;
      blocks.push(<Tag key={index}><Inline text={title} /></Tag>);
      return;
    }
    if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
      blocks.push(
        <ul key={index}>
          {lines.map((line, item) => (
            <li key={item}><Inline text={line.replace(/^\s*[-*]\s+/, "")} /></li>
          ))}
        </ul>,
      );
      return;
    }
    if (heading) {
      const Tag = level;
      blocks.push(<Tag key={`${index}-h`}><Inline text={title} /></Tag>);
      blocks.push(<p key={index}><Inline text={lines.slice(1).join(" ")} /></p>);
      return;
    }
    blocks.push(<p key={index}><Inline text={lines.join(" ")} /></p>);
  });
  return <div className="rp-story-body">{blocks}</div>;
}
