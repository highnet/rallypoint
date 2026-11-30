import type { Metadata } from "next";
import Link from "next/link";

import { CopyBlock, Empty, Gate, GithubProblem, PageHead, Section } from "../_components/states";
import { buildSkillPrompts } from "../_lib/protocol";
import { swarmConfig } from "../swarm.config";
import { getSkills, getSwarmContext } from "../_lib/queries";

export const metadata: Metadata = { title: "Skills" };

/**
 * The open file's anchor, unique per file. With Cache Components a page you
 * left can stay mounted, hidden, so two `?file=` views may share the
 * document; a fixed `#file` could then scroll to the hidden one.
 */
function fileAnchor(path: string): string {
  return `file-${path.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

export default async function SkillsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const selected = typeof params.file === "string" ? params.file : undefined;
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { repo, folders, file, branch } = await getSkills(selected);
  const installedPaths = folders.flatMap(({ entries }) => entries.map(({ path }) => path));
  const prompts = repo && branch ? buildSkillPrompts(repo, branch, installedPaths, swarmConfig.targets) : [];
  // One banner for the whole page: the three folders fail for the same reason.
  const firstError = folders.find((folder) => folder.error)?.error ?? null;

  return (
    <>
      <PageHead
        title="Skills"
        lede="The role prompts, skills and playbooks the swarm works from, read from the repository. The improver tunes these; the referee, review and merge rules stay frozen."
      />
      {firstError ? (
        <GithubProblem failure={firstError}>
          <p className="rp-soft">These files are read from the repository, so nothing below can be listed until then.</p>
        </GithubProblem>
      ) : null}
      {!repo ? null : (
        <>
          <Section title="Start a session" lede="Choose a role and paste its prompt into a fresh agent session.">
            {prompts.length === 0 ? (
              <Empty>{branch ? "No operational skills were found." : "The repository’s default branch is unavailable."}</Empty>
            ) : (
              <ul className="rp-prompts">
                {prompts.map((prompt) => (
                  <li key={prompt.id}>
                    <h3>{prompt.title}</h3>
                    <p className="rp-soft">{prompt.when}</p>
                    <CopyBlock
                      id={`rp-skill-prompt-${prompt.id}`}
                      label={`Copy prompt: ${prompt.title}`}
                      buttonText="Copy prompt"
                      tabIndex={0}
                      text={prompt.text}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          {folders.map((folder) => (
            <Section key={folder.path} lede={<code>{folder.path}/</code>} title={folder.label}>
              {folder.error ? (
                <p className="rp-soft">Not read: GitHub refused the request (see above). This is not an empty folder.</p>
              ) : folder.entries.length === 0 ? (
                <Empty>No files here yet.</Empty>
              ) : (
                <ul className="rp-list rp-files">
                  {folder.entries.map((entry) => (
                    <li key={entry.path}>
                      <Link
                        aria-current={file?.path === entry.path ? "true" : undefined}
                        className="rp-mono"
                        href={`/swarm/skills?file=${encodeURIComponent(entry.path)}#${fileAnchor(entry.path)}`}
                      >
                        {entry.name}
                      </Link>{" "}
                      <a className="rp-soft" href={entry.url} rel="noreferrer" target="_blank">
                        on GitHub
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          ))}
          {file ? (
            <Section id={fileAnchor(file.path)} title={file.path}>
              {file.error ? (
                <GithubProblem failure={file.error} />
              ) : file.text === null ? null : (
                <CopyBlock
                  className="rp-file"
                  id={`${fileAnchor(file.path)}-text`}
                  label={`Copy source: ${file.path}`}
                  buttonText="Copy source"
                  tabIndex={0}
                  text={file.text}
                />
              )}
            </Section>
          ) : null}
        </>
      )}
    </>
  );
}
