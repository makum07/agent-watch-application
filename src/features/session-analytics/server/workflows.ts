import { eq } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { sessionOwnedBy } from '@/lib/db/ownership';
import { agents, conversations } from '@/lib/db/schema/sessions';
import { agentIndexOrder } from '@/lib/services/session-ingester';
import { parseJsonlFile } from '@/lib/parser/jsonl-parser';
import { extractWorkflowMeta, assignAgentsToPhases } from './workflow-parser';
import type { WorkflowInfo } from './workflow-parser';

/** The workflow scripts a session ran, with their phases mapped to agents; empty unless the session is `userId`'s. */
export async function listSessionWorkflows(
  userId: string,
  id: string,
): Promise<WorkflowInfo[]> {
  // Find all agents and their JSONL paths for this session
  const agentRows = await getDb()
    .select({
      id: agents.id,
      type: agents.type,
      description: agents.description,
      jsonl_path: agents.jsonlPath,
      start_time: agents.startTime,
    })
    .from(agents)
    .innerJoin(conversations, sessionOwnedBy(userId, agents.sessionId))
    .where(eq(agents.sessionId, id))
    .orderBy(...agentIndexOrder);

  const workflows: WorkflowInfo[] = [];

  for (const agent of agentRows) {
    if (!agent.jsonl_path) continue;

    // Parse messages to find Workflow tool_use blocks
    const parsed = parseJsonlFile(agent.jsonl_path);

    for (const msg of parsed.messages) {
      if (msg.role !== 'assistant') continue;

      for (const block of msg.content) {
        if (block.type !== 'tool_use') continue;
        if (block.name !== 'Workflow') continue;

        const script = (block.input as Record<string, unknown>).script as
          string | undefined;
        if (!script) continue;

        const { name, description, phaseNames } = extractWorkflowMeta(script);

        // Find child agents spawned after this tool_use (heuristic: children of this agent)
        const childAgents = agentRows
          .filter((a) => {
            // Find agents that are workflow subagents and started around when this workflow ran
            return a.type !== 'orchestrator' && a.start_time != null;
          })
          .map((a) => ({
            id: a.id,
            description: a.description,
            startTime: a.start_time
              ? new Date(a.start_time).toISOString()
              : new Date().toISOString(),
          }));

        const phases = assignAgentsToPhases(childAgents, phaseNames);

        workflows.push({
          agentId: agent.id,
          name,
          description,
          phases,
        });

        // Only handle the first Workflow call per agent
        break;
      }
    }
  }

  return workflows;
}
