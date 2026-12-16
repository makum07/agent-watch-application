/** Where an agent sits in its session's context flow: who delegated to it and who used its output. */
export interface AgentContextEntry {
  round: number | null;
  delegatedBy: string[];
  consumedBy: string[];
}
