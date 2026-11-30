import Link from "next/link";

import type { SkillFile, SkillFolder } from "../_lib/queries";
import { CopyBlock, Empty, GithubProblem, Section } from "./states";

export function SessionPrompts({
  prompts,
  prefix,
  sectionId,
  unavailable,
}: {
  prompts: Array<{ id: string; title: string; when: string; text: string }>;
  prefix: string;
  sectionId: string;
  unavailable: string;
}) {
  return (
    <Section id={sectionId} title="Start a session" lede="Choose a job and paste its prompt into a fresh coding-agent session.">
      {prompts.length === 0 ? <Empty>{unavailable}</Empty> : (
        <ul className="rp-prompts">
          {prompts.map(({ id, title, when, text }) => (
            <li key={id}>
              <h3>{title}</h3>
              <p className="rp-soft">{when}</p>
              <CopyBlock
                id={`${prefix}-${id}`}
                label={`Copy prompt: ${title}`}
                buttonText="Copy prompt"
                tabIndex={0}
                text={text}
              />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/**
 * The open file's anchor, unique per file. With Cache Components a page you
 * left can stay mounted, hidden, so two `?file=` views may share the
 * document; a fixed `#file` could then scroll to the hidden one.
 */
function fileAnchor(path: string): string {
  return `file-${path.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

export function SkillSources({
  route,
  folders,
  file,
}: { route: string; folders: SkillFolder[]; file: SkillFile | null }) {
  const firstError = folders.find((folder) => folder.error)?.error;
  return (
    <>
      {firstError ? <GithubProblem failure={firstError} /> : null}
      {folders.map((folder) => (
        <Section key={folder.path} lede={<code>{folder.path}/</code>} title={folder.label}>
          {folder.error ? (
            <p className="rp-soft">GitHub could not read all files in this folder.</p>
          ) : null}
          {folder.entries.length === 0 ? (
            folder.error ? null : <Empty>No files here yet.</Empty>
          ) : (
            <ul className="rp-list rp-files">
              {folder.entries.map((entry) => (
                <li key={entry.path}>
                  <Link
                    aria-current={file?.path === entry.path ? "true" : undefined}
                    className="rp-mono"
                    href={`${route}?file=${encodeURIComponent(entry.path)}#${fileAnchor(entry.path)}`}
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
  );
}
