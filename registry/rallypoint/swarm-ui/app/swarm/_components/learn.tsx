import { CopyBlock, Empty, Section } from "./states";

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
