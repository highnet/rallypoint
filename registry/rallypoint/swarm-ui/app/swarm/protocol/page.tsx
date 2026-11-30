import type { Metadata } from "next";

import { IssuePr, Verdict } from "../_components/chips";
import { SessionPrompts, SkillSources } from "../_components/learn";
import { LoopPromptBuilder } from '../_components/loop-prompt-builder';
import { RoleTag } from "../_components/role";
import { Empty, Figures, Gate, PageHead, QueryErrors, Section, TimeAgo, SectionContents, RelatedLinks } from "../_components/states";
import { cap, formatMinutes, formatNumber, formatPercent, word } from "../_lib/format";
import { buildSkillPrompts, CONDUCTOR_SKILL, ROLE_ORDER, RULES } from "../_lib/protocol";
import { getProtocol, getProtocolSkills, getSwarmContext } from "../_lib/queries";
import { swarmConfig } from "../swarm.config";

export const metadata: Metadata = { title: "Protocol" };

export default async function ProtocolPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { file: selected } = await searchParams;
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const [data, { repo, branch, folders, file }] = await Promise.all([
    getProtocol(context.settings),
    getProtocolSkills(typeof selected === "string" ? selected : undefined),
  ]);
  const paths = folders.flatMap(({ entries }) => entries.map(({ path }) => path));
  const prompts = repo && branch ? buildSkillPrompts(repo, branch, paths, swarmConfig.targets, true) : [];
  const showLoopBuilder = repo && branch && paths.includes(CONDUCTOR_SKILL);
  const m = data.metrics;

  return (
    <>
      <PageHead
        title="Protocol"
        lede="The rules the swarm works by, and how it changes them. Each session does one job, another agent checks every change, and each session leaves a retro for the next improvement."
      />
      <SectionContents sections={[
        { id: "prompts", label: "Start a session" },
        { id: "s-rules-that-do-not-bend", label: "Rules" },
        { id: "s-roles-in-the-order-a-session-takes-them", label: "Roles" },
        { id: "s-how-it-is-doing", label: "Health" },
        { id: "s-how-it-changes", label: "Changes" },
        ...(repo ? [{ id: "protocol-files", label: "Rallypoint source" }] : []),
      ]} />
      <QueryErrors errors={data.errors} />

      <div id="prompts">
        <SessionPrompts
          prefix="rp-protocol-prompt"
          prompts={prompts}
          sectionId="s-start-a-session"
          unavailable="Session prompts require the installed skills and the repository’s default branch."
        />
      </div>

      {showLoopBuilder && (
        <Section
          id="loop-prompt"
          title="Leave it running"
          lede="Configure a loop and paste its prompt into Claude Code. Stop the loop to halt dispatches. Running sessions can finish their jobs."
        >
          <LoopPromptBuilder repo={repo} branch={branch} targets={swarmConfig.targets.map(({ id, name }) => ({ id, name }))} />
        </Section>
      )}

      <Section title="Rules that do not bend">
        <ol className="rp-steps">
          {RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
      </Section>

      <Section title="Roles, in the order a session takes them">
        <ol className="rp-roles">
          {ROLE_ORDER.map((step) => (
            <li key={step.role}>
              <RoleTag role={step.role} />
              <span>{step.when}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="How it is doing">
        <Figures
          items={[
            { label: "Protocol version", value: <code>{data.protocolVersion ?? "—"}</code> },
            { label: "Ship rate", value: formatPercent(m?.ship_rate) },
            { label: "Claim → close (median)", value: formatMinutes(m?.median_claim_to_close_minutes) },
            { label: `Progress notes per ${word("session")}`, value: formatNumber(m?.progress_per_session) },
            { label: "Retros since the last change", value: formatNumber(m?.retros_since_change) },
          ]}
        />
      </Section>

      <Section
        title="How it changes"
        lede="The improver turns retros into one protocol change at a time. Each is kept or reverted on the metrics."
      >
        {data.changes.length === 0 ? (
          <Empty>
            No protocol changes yet. Once enough retros pile up, the improver proposes one with{" "}
            <code>npx rallypoint swarm protocol change</code>, and it is kept or reverted on measured results.
          </Empty>
        ) : (
          <table className="rp-table rp-reflow">
            <thead>
              <tr>
                <th scope="col">Version</th>
                <th scope="col">Change</th>
                <th scope="col">Issue / PR</th>
                <th scope="col">Outcome</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {data.changes.map((change) => (
                <tr key={change.id}>
                  <td className="rp-mono" data-label="Version">
                    {change.version}
                  </td>
                  <td data-label="Change">{change.summary}</td>
                  <td data-label="Issue / PR">
                    <IssuePr issue={change.issue} pr={change.pr} />
                  </td>
                  <td data-label="Outcome">
                    <Verdict labels={["kept", "reverted"]} passed={change.kept} />
                  </td>
                  <td data-label="When">
                    <TimeAgo at={change.created_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <p className="rp-soft">{cap(word("sessions"))} working now: {formatNumber(m?.sessions_working)}</p>
      {repo ? (
        <Section id="protocol-files" title="Rallypoint source">
          <SkillSources route="/swarm/protocol" folders={folders} file={file} />
        </Section>
      ) : null}
      <RelatedLinks links={[
        { href: "/swarm/skills", label: "Browse repository skills" },
        { href: "/swarm/rallypoint", label: "See the delivery board" },
        { href: "/swarm/sessions", label: "Read session retros" },
      ]} />
    </>
  );
}
