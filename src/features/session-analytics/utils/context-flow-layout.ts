import type { Agent } from '@/types/session';

// Lays out the context-flow tree: node sizes, column assignment and edges.

export const NODE_W = 160;

export const NODE_H = 52;

export const H_GAP = 24;

export const V_GAP = 80;

const COL = NODE_W + H_GAP;

const ROW = NODE_H + V_GAP;

interface TreeNode {
  agentId: string;
  x: number;
  y: number;
  subtreeWidth: number;
  children: TreeNode[];
}

export function buildSubtree(
  agentId: string,
  agentMap: Map<string, Agent>,
  depth: number,
  visited: Set<string>,
): TreeNode {
  if (visited.has(agentId))
    return { agentId, x: 0, y: depth * ROW, subtreeWidth: 1, children: [] };
  visited.add(agentId);
  const agent = agentMap.get(agentId);
  const childIds = [...(agent?.children ?? [])].sort((a, b) => {
    const aAgent = agentMap.get(a);
    const bAgent = agentMap.get(b);
    const aTime = aAgent?.startTime ? new Date(aAgent.startTime).getTime() : 0;
    const bTime = bAgent?.startTime ? new Date(bAgent.startTime).getTime() : 0;
    return aTime - bTime;
  });
  const children = childIds.map((id) =>
    buildSubtree(id, agentMap, depth + 1, visited),
  );
  const subtreeWidth =
    children.length === 0
      ? 1
      : children.reduce((s, c) => s + c.subtreeWidth, 0);
  return { agentId, x: 0, y: depth * ROW, subtreeWidth, children };
}

export function assignX(node: TreeNode, startCol: number): void {
  node.x = (startCol + node.subtreeWidth / 2) * COL - NODE_W / 2;
  let col = startCol;
  for (const child of node.children) {
    assignX(child, col);
    col += child.subtreeWidth;
  }
}

export function flattenTree(node: TreeNode, out: TreeNode[] = []): TreeNode[] {
  out.push(node);
  for (const c of node.children) flattenTree(c, out);
  return out;
}

export function collectEdges(
  node: TreeNode,
): Array<{ from: TreeNode; to: TreeNode }> {
  const edges: Array<{ from: TreeNode; to: TreeNode }> = [];
  for (const c of node.children) {
    edges.push({ from: node, to: c });
    edges.push(...collectEdges(c));
  }
  return edges;
}
