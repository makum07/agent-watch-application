'use client';

import { SplitSquareHorizontal, SplitSquareVertical } from 'lucide-react';
import { useWorkspaceStore } from '@/store/workspace-store';
import type { PaneTab } from '@/types/workspace';

export function SplitButton({
  paneId,
  tabs,
  activeTab,
}: {
  paneId: string;
  tabs: PaneTab[];
  activeTab: number;
}) {
  const { splitPane } = useWorkspaceStore();
  const currentTab = tabs[activeTab];

  const doSplit = (dir: 'horizontal' | 'vertical') => {
    const newTab: PaneTab = {
      type: 'pane' as never,
      label: 'Empty',
    } as PaneTab;
    splitPane(paneId, dir, {
      type: 'agent' as const,
      agentId: '',
      label: 'Drop agent here',
    });
  };

  return (
    <>
      <button
        onClick={() =>
          splitPane(paneId, 'horizontal', {
            type: 'agent' as const,
            agentId: '',
            label: '',
          })
        }
        className="text-[var(--aw-text-1)] hover:text-[var(--aw-text-0)] p-1 rounded hover:bg-[var(--aw-bg-2)]"
        title="Split right"
      >
        <SplitSquareHorizontal className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() =>
          splitPane(paneId, 'vertical', {
            type: 'agent' as const,
            agentId: '',
            label: '',
          })
        }
        className="text-[var(--aw-text-1)] hover:text-[var(--aw-text-0)] p-1 rounded hover:bg-[var(--aw-bg-2)]"
        title="Split down"
      >
        <SplitSquareVertical className="h-3.5 w-3.5" />
      </button>
    </>
  );
}
