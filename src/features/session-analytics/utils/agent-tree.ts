import { getAgentDisplay } from '@/lib/agent-display';
import type { Agent } from '@/types/session';

// Pure helpers for the agent sidebar's tree: subtree totals, depth colors, labels.

/** Flat chronological list of subagents (no artificial bucketing — just start order). */
export function timelineAgents(agents: Agent[]): Agent[] {
  return agents
    .filter((a) => a.type !== 'orchestrator')
    .sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
    );
}

export function getSubtreeTokens(
  agent: Agent,
  agentMap: Map<string, Agent>,
): number {
  let total = agent.tokenUsage.total;
  for (const childId of agent.children) {
    const child = agentMap.get(childId);
    if (child) total += getSubtreeTokens(child, agentMap);
  }
  return total;
}

export function getSubtreeAgentCount(
  agent: Agent,
  agentMap: Map<string, Agent>,
): number {
  let count = 0;
  for (const childId of agent.children) {
    const child = agentMap.get(childId);
    if (child) count += 1 + getSubtreeAgentCount(child, agentMap);
  }
  return count;
}

const DEPTH_COLORS = [
  'var(--aw-blue)', // depth 0 — blue (orchestrator)
  'var(--aw-purple)', // depth 1 — purple
  'var(--aw-green-bright)', // depth 2 — green
  'var(--aw-orange)', // depth 3 — orange
  'var(--aw-red-light)', // depth 4+ — salmon
];

export function getDepthColor(depth: number): string {
  return DEPTH_COLORS[Math.min(depth, DEPTH_COLORS.length - 1)];
}

export function getParentLabel(parent: Agent): string {
  if (parent.type === 'orchestrator') return 'Orchestrator';
  // Use the parent's resolved identity (agent name) — not its task description
  const { name } = getAgentDisplay(parent);
  return name.length > 28 ? name.slice(0, 27) + '…' : name;
}
