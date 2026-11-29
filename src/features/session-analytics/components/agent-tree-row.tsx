'use client';

import type { Agent } from '@/types/session';
import { AgentRow } from './agent-row';
import {
  getSubtreeTokens,
  getSubtreeAgentCount,
  getDepthColor,
} from '../utils/agent-tree';

export function TreeNode({
  agent,
  agentMap,
  onOpen,
  collapsedNodes,
  toggleNode,
  depth,
  isLast,
  parentLineDepths,
}: {
  agent: Agent;
  agentMap: Map<string, Agent>;
  onOpen: (a: Agent) => void;
  collapsedNodes: Set<string>;
  toggleNode: (id: string) => void;
  depth: number;
  isLast: boolean;
  parentLineDepths: number[];
}) {
  const children = agent.children
    .map((id) => agentMap.get(id))
    .filter(Boolean) as Agent[];
  const hasChildren = children.length > 0;
  const isCollapsed = collapsedNodes.has(agent.id);
  const subtreeTokens = hasChildren ? getSubtreeTokens(agent, agentMap) : 0;
  const subtreeCount = hasChildren ? getSubtreeAgentCount(agent, agentMap) : 0;

  const sortedChildren = [...children].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
  );

  return (
    <div>
      {/* The agent row itself */}
      <div className="relative">
        {/* Vertical continuation lines from ancestor levels */}
        {parentLineDepths.map((d) => (
          <div
            key={d}
            className="absolute top-0 bottom-0 w-px"
            style={{
              left: 10 + d * 16,
              backgroundColor: 'var(--aw-bg-3)',
            }}
          />
        ))}

        {/* Horizontal connector to this node from parent */}
        {depth > 0 && (
          <>
            <div
              className="absolute w-px"
              style={{
                left: 10 + (depth - 1) * 16,
                top: 0,
                height: '50%',
                backgroundColor: 'var(--aw-bg-3)',
              }}
            />
            <div
              className="absolute h-px"
              style={{
                left: 10 + (depth - 1) * 16,
                top: '50%',
                width: 14,
                backgroundColor: 'var(--aw-bg-3)',
              }}
            />
          </>
        )}

        <AgentRow
          agent={agent}
          onOpen={onOpen}
          isOrchestrator={agent.type === 'orchestrator'}
          depth={depth}
          agentMap={agentMap}
          hasChildren={hasChildren}
          isCollapsed={isCollapsed}
          onToggle={() => toggleNode(agent.id)}
          subtreeTokens={subtreeTokens}
          subtreeCount={subtreeCount}
          treeMode
        />
      </div>

      {/* Children */}
      {hasChildren && !isCollapsed && (
        <div className="relative">
          {/* Continuation lines from ancestor levels */}
          {parentLineDepths.map((d) => (
            <div
              key={d}
              className="absolute top-0 bottom-0 w-px"
              style={{
                left: 10 + d * 16,
                backgroundColor: getDepthColor(d),
                opacity: 0.2,
              }}
            />
          ))}
          {/* This node's continuation line */}
          {!isLast && (
            <div
              className="absolute top-0 bottom-0 w-px"
              style={{
                left: 10 + depth * 16,
                backgroundColor: 'var(--aw-bg-3)',
              }}
            />
          )}

          {sortedChildren.map((child, i) => {
            const childIsLast = i === sortedChildren.length - 1;
            const nextLineDepths = isLast
              ? [...parentLineDepths]
              : [...parentLineDepths, depth];
            // Only add current depth's line if it's not the last child
            if (!childIsLast || sortedChildren.length > 1) {
              // The depth line is drawn per-child in the TreeNode
            }
            return (
              <TreeNode
                key={child.id}
                agent={child}
                agentMap={agentMap}
                onOpen={onOpen}
                collapsedNodes={collapsedNodes}
                toggleNode={toggleNode}
                depth={depth + 1}
                isLast={childIsLast}
                parentLineDepths={
                  isLast ? parentLineDepths : [...parentLineDepths, depth]
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
