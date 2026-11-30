import type { Metadata } from "next";
import type { ReactNode } from "react";

import { SwarmShell } from "./_components/shell";
import { swarmConfig } from "./swarm.config";

export const metadata: Metadata = {
  title: { template: `%s · ${swarmConfig.project.name}`, default: swarmConfig.project.name },
  description: swarmConfig.project.tagline,
};

export default function SwarmLayout({ children }: { children: ReactNode }) {
  return <SwarmShell>{children}</SwarmShell>;
}
