import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Ref, TargetChip } from "../../_components/chips";
import { Gate, QueryErrors, RelatedLinks, TimeAgo } from "../../_components/states";
import { MILESTONE_LABEL, readMinutes, StoryBody, storyHref } from "../../_components/story";
import { cap, formatScore, word } from "../../_lib/format";
import { getStory, getSwarmContext } from "../../_lib/queries";

type Props = { params: Promise<{ id: string }> };

const storyId = (raw: string) => (/^\d+$/.test(raw) ? Number(raw) : null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = storyId((await params).id);
  if (id === null) return { title: "News" };
  const { story } = await getStory(id);
  return story ? { title: story.headline, description: story.dek } : { title: "News" };
}

export default async function StoryPage({ params }: Props) {
  const id = storyId((await params).id);
  if (id === null) notFound();
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { story, more, errors } = await getStory(id);
  if (!story) {
    if (errors.length > 0) return <QueryErrors errors={errors} />;
    notFound();
  }

  return (
    <>
      <p className="rp-soft">
        <Link href="/swarm/news">← All news</Link>
      </p>
      <article className="rp-story">
        <header className="rp-head">
          <p className="rp-card-meta">
            <span className="rp-tag">{MILESTONE_LABEL[story.milestone]}</span>
            {story.target ? <TargetChip id={story.target} /> : null}
            <span className="rp-mono">{story.version}</span>
            <TimeAgo at={story.created_at} />
            <span className="rp-soft">{readMinutes(story)} min read</span>
          </p>
          <h1>{story.headline}</h1>
          <p className="rp-lede">{story.dek}</p>
        </header>
        <StoryBody text={story.body} />
        <aside aria-labelledby="s-behind" className="rp-story-behind">
          <h2 id="s-behind">Behind this story</h2>
          <ul>
            <li>
              {cap(word("version"))}{" "}
              <Link href="/swarm/versions">{story.version}</Link>
              {story.score !== null ? (
                <>
                  {" "}· {word("score")} {formatScore(story.score)}
                </>
              ) : null}
            </li>
            {story.pr !== null ? (
              <li>
                Pull request <Ref value={story.pr} />
              </li>
            ) : null}
            <li className="rp-soft">Written by the swarm when it shipped this {word("version")}.</li>
          </ul>
        </aside>
      </article>
      <QueryErrors errors={errors} />
      {more.length > 0 ? (
        <section aria-labelledby="s-more" className="rp-news-earlier">
          <h2 id="s-more">More news</h2>
          <ol className="rp-cards">
            {more.map((other) => (
              <li key={other.id}>
                <article>
                  <div className="rp-card-meta">
                    <span className="rp-tag">{MILESTONE_LABEL[other.milestone]}</span>
                    {other.target ? <TargetChip id={other.target} /> : null}
                    <TimeAgo at={other.created_at} />
                  </div>
                  <h3>
                    <Link href={storyHref(other.id)}>{other.headline}</Link>
                  </h3>
                </article>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <RelatedLinks links={[{ href: "/swarm/versions", label: `Every ${word("version")} ${word("shipped")}` }]} />
    </>
  );
}
