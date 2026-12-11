import { activeAgents, readSignals } from '../../_rallypoint/activity';
import { githubFleet } from '../../_rallypoint/fleet';
import { readDelivery } from '../../_rallypoint/github';
import { githubRepoUrl, readGithubRepo } from '../_lib/github';
import { getFleetGraph } from '../_lib/queries';
import { swarmConfig } from '../swarm.config';
import { FleetGraph } from './fleet-graph';

export async function FlowFleet() {
  const repo = readGithubRepo() ?? '';
  const [graph, delivery, signals] = await Promise.all([
    getFleetGraph(Promise.resolve([]), true),
    readDelivery(repo, swarmConfig.integrationBranch || 'main').catch(() => null),
    readSignals(repo, Date.now()).catch(() => null),
  ]);
  const input = graph.input;
  input.workItems = githubFleet(input.workItems, delivery?.pulls ?? []);
  input.agents = activeAgents(signals ?? [], input.workItems, Date.now());
  const note = [
    graph.githubNote,
    signals
      ? 'Live agents checked in on GitHub in the last ten minutes.'
      : 'Agent check-ins unavailable.',
    !delivery && 'PR details unavailable. Showing issue labels.',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <FleetGraph
      input={input}
      note={note}
      extraSectorIds={swarmConfig.fleetSectors?.map(({ id }) => id)}
      repoUrl={githubRepoUrl()}
    />
  );
}
