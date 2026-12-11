import type { Metadata } from "next";
import Link from "next/link";

import { TargetChip } from "../_components/chips";
import { Empty, Gate, PageHead, QueryErrors, RelatedLinks, TimeAgo } from "../_components/states";
import { MILESTONE_LABEL, readMinutes, storyHref } from "../_components/story";
import { cap, word } from "../_lib/format";
import { getNews, getSwarmContext } from "../_lib/queries";
import type { NewsRow } from "../_lib/types";

export const metadata: Metadata = { title: "News" };

const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function Meta({ story }: { story: NewsRow }) {
  return (
    <div className="rp-card-meta">
      <span className="rp-tag">{MILESTONE_LABEL[story.milestone]}</span>
      {story.target ? <TargetChip id={story.target} /> : null}
      <span className="rp-mono">{story.version}</span>
      <TimeAgo at={story.created_at} />
      <span className="rp-soft">{readMinutes(story)} min read</span>
    </div>
  );
}

/** Earlier stories, newest first, under one heading per day. */
function byDay(stories: NewsRow[]): Array<{ day: string; stories: NewsRow[] }> {
  const days: Array<{ day: string; stories: NewsRow[] }> = [];
  for (const story of stories) {
    const day = dayFormat.format(new Date(story.created_at));
    const last = days.at(-1);
    if (last?.day === day) last.stories.push(story);
    else days.push({ day, stories: [story] });
  }
  return days;
}

export default async function NewsPage() {
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { stories, errors } = await getNews();
  const [lead, ...earlier] = stories;

  return (
    <>
      <PageHead
        title="News"
        lede={`Stories the swarm writes about its own milestones: a first ${word("version")}, a new best, a goal reached, an idea that came back. Each one is tied to a ${word("version")} the referee measured and links to it.`}
      />
      <QueryErrors errors={errors} />
      {lead ? (
        <>
          <article className="rp-news-lead">
            <Meta story={lead} />
            <h2>
              <Link href={storyHref(lead.id)}>{lead.headline}</Link>
            </h2>
            <p className="rp-lede">{lead.dek}</p>
            <p>
              <Link href={storyHref(lead.id)}>Read the story</Link>
            </p>
          </article>
          {earlier.length > 0 ? (
            <section aria-labelledby="s-earlier" className="rp-news-earlier">
              <h2 id="s-earlier">Earlier</h2>
              {byDay(earlier).map(({ day, stories: list }) => (
                <div key={day}>
                  <h3 className="rp-news-day">{day}</h3>
                  <ol className="rp-cards">
                    {list.map((story) => (
                      <li key={story.id}>
                        <article>
                          <Meta story={story} />
                          <h4>
                            <Link href={storyHref(story.id)}>{story.headline}</Link>
                          </h4>
                          <p>{story.dek}</p>
                        </article>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </section>
          ) : null}
        </>
      ) : (
        <Empty>
          {errors.length > 0
            ? "No stories could be shown."
            : `No stories yet. The swarm writes one when a ${word("version")} it ships is a milestone.`}
        </Empty>
      )}
      <RelatedLinks
        links={[
          { href: "/swarm/versions", label: `Every ${word("version")} ${word("shipped")}` },
          { href: "/swarm/buried", label: `${cap(word("ideas"))} ${word("buried")}` },
          { href: "/swarm/targets", label: cap(word("targets")) },
        ]}
      />
    </>
  );
}
