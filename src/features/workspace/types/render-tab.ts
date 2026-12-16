import type { PaneTab } from '@/types/workspace';

/** Where a tab is shown: the route uses it to render the right feature view. */
export type TabContext = {
  sessionId: string;
  paneId: string;
  /** The pane holds only this tab, so the view can drop its own close button. */
  isSingleTab: boolean;
};

/** Renders a pane tab's content; the workspace route supplies it, mapping tab types to features. */
export type RenderTab = (tab: PaneTab, context: TabContext) => React.ReactNode;
