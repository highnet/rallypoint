import Link from "next/link";

import { CopyBlock, Empty, Section } from "./states";

type SectionLink = { id: string; label: string };

export function LearnContents({ sections }: { sections: SectionLink[] }) {
  if (sections.length === 0) return null;
  return (
    <nav aria-label="On this page" className="rp-learn-contents">
      <ul>
        {sections.map(({ id, label }) => (
          <li key={id}><a href={`#${id}`}>{label}</a></li>
        ))}
      </ul>
    </nav>
  );
}

export function LearnLinks({ links }: { links: Array<{ href: string; label: string }> }) {
  return (
    <nav aria-label="Continue exploring" className="rp-learn-contents">
      <ul>
        {links.map(({ href, label }) => (
          <li key={href}><Link href={href}>{label}</Link></li>
        ))}
      </ul>
    </nav>
  );
}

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
