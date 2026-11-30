import type { Metadata } from "next";

import { SkillSources } from "../_components/learn";
import { Gate, PageHead, RelatedLinks, SectionContents, sectionHeadingId } from "../_components/states";
import { getSkills, getSwarmContext } from "../_lib/queries";

export const metadata: Metadata = { title: "Skills" };

export default async function SkillsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const selected = typeof params.file === "string" ? params.file : undefined;
  const context = await getSwarmContext();
  if (context.state !== "ok") return <Gate context={context} />;
  const { repo, folders, file } = await getSkills(selected);

  return (
    <>
      <PageHead
        title="Skills"
        lede="Coding-agent skills maintained in this repository. Browse their source by installation directory."
      />
      {repo ? (
        <>
          <SectionContents
            sections={folders.map(({ label }) => ({ id: sectionHeadingId(label), label }))}
          />
          <SkillSources route="/swarm/skills" folders={folders} file={file} />
        </>
      ) : null}
      <RelatedLinks links={[
        { href: "/swarm/protocol", label: "Read the protocol" },
        { href: "/swarm/targets", label: "Explore targets" },
        { href: "/swarm/sessions", label: "See past sessions" },
      ]} />
    </>
  );
}
