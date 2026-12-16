import type { FeedbackCategory } from '@/types/feedback';

/**
 * Records a finding as feedback on an agent. The feedback feature provides it;
 * the workspace passes it in, so this feature never imports another.
 * Resolves to whether the feedback was saved.
 */
export type AddFeedback = (input: {
  sessionId: string;
  agentId: string;
  agentName: string | null;
  category: FeedbackCategory;
  text: string;
}) => Promise<boolean>;
