import type { ArtifactRow } from '@/features/agents/types/agent-artifact';
import type { AgentContextEntry } from '@/features/agents/types/agent-context';
import type { SourceStatus } from '@/features/sources/types/source-status';
import type { ParsedMessage } from '@/lib/parser/jsonl-parser';
import type { ExecutionAnalysisCycle } from '@/types/analytics';
import type { ThresholdAlert } from '@/types/events';
import type { FeedbackItem, ImprovementCycle } from '@/types/feedback';
import type { SessionHistory } from '@/types/history';
import type { SearchResult, Session } from '@/types/session';
import type { User } from '@/types/user';
import type { WorkspaceSnapshot } from '@/types/workspace';
import type {
  ProjectContextFileSummary,
  SkillAnalysisCycle,
  SkillContextFileSummary,
  SkillExecution,
  SkillSummary,
} from '@/types/skills';

// In-memory state behind the MSW handlers; reset before every test.

export type MockDb = {
  /** Accounts Better Auth's mocked routes know, with their passwords. */
  users: Array<User & { password: string }>;
  /** Whoever the browser is signed in as; null when signed out. */
  currentUser: User | null;
  sources: SourceStatus[];
  alerts: ThresholdAlert[];
  preferences: Record<string, unknown>;
  history: SessionHistory[];
  agentMessages: Record<string, ParsedMessage[]>;
  agentArtifacts: Record<string, ArtifactRow[]>;
  contextGraph: Record<string, AgentContextEntry>;
  files: Record<string, string>;
  searchResults: SearchResult[];
  analysisCycles: ExecutionAnalysisCycle[];
  /** Bodies POSTed to start an analysis, for asserting what a run was asked to do. */
  analysisRequests: Array<{ model: string; customPrompt?: string }>;
  feedbackItems: FeedbackItem[];
  improvementCycles: ImprovementCycle[];
  /** Bodies POSTed to start an improvement run. */
  improvementRequests: Array<{
    model: string;
    customPrompt?: string;
    skipPermissions?: boolean;
  }>;
  skills: SkillSummary[];
  skillExecutions: SkillExecution[];
  skillAnalysisCycles: SkillAnalysisCycle[];
  /** Bodies POSTed to start a skill analysis. */
  skillAnalysisRequests: Array<{ model: string; customPrompt?: string }>;
  skillDocuments: SkillContextFileSummary[];
  projectDocuments: ProjectContextFileSummary[];
  /** Extracted text of uploaded documents, by id. */
  documentText: Record<string, string>;
  /** Whole sessions, as GET /api/v2/sessions/:id returns them. */
  sessions: Record<string, Session>;
  workspaceSnapshots: WorkspaceSnapshot[];
};

export const testUser: User = {
  id: 'user-1',
  email: 'dev@example.com',
  name: 'Dev User',
};

function initialDb(): MockDb {
  return {
    users: [{ ...testUser, password: 'correct-horse-battery' }],
    currentUser: testUser,
    sources: [
      {
        id: 'default',
        label: 'Default',
        path: '/home/dev/.claude',
        available: true,
        removable: false,
      },
    ],
    alerts: [],
    preferences: {
      alertCostThreshold: 5,
      alertDurationThresholdHours: 0,
      teamsWebhookUrl: '',
    },
    history: [],
    agentMessages: {},
    agentArtifacts: {},
    contextGraph: {},
    files: {},
    searchResults: [],
    analysisCycles: [],
    analysisRequests: [],
    feedbackItems: [],
    improvementCycles: [],
    improvementRequests: [],
    skills: [],
    skillExecutions: [],
    skillAnalysisCycles: [],
    skillAnalysisRequests: [],
    skillDocuments: [],
    projectDocuments: [],
    documentText: {},
    sessions: {},
    workspaceSnapshots: [],
  };
}

export const db: MockDb = initialDb();

export function resetDb() {
  Object.assign(db, initialDb());
}

let alertSeq = 0;

/** A threshold alert with realistic defaults; pass only what a test cares about. */
export function buildAlert(
  overrides: Partial<ThresholdAlert> = {},
): ThresholdAlert {
  alertSeq += 1;
  const now = Date.now();
  return {
    id: `alert-${alertSeq}`,
    sessionId: `session-${alertSeq}`,
    source: 'Default',
    project: 'demo-app',
    title: `Session ${alertSeq}`,
    thresholdType: 'cost',
    thresholdValue: 5,
    actualValue: 7.5,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
    sessionCost: 7.5,
    sessionTokens: 120_000,
    sessionDurationMs: 600_000,
    ...overrides,
  };
}

/** A session history row with realistic defaults; pass only what a test cares about. */
export function buildHistory(
  overrides: Partial<SessionHistory> = {},
): SessionHistory {
  const now = new Date().toISOString();
  return {
    sessionId: '0f3c2a10-5b7e-4c1d-9a2e-3d4f5a6b7c8d',
    title: 'Add a health check endpoint',
    summary: null,
    project: '/home/dev/demo-app',
    sessionCreated: now,
    firstOpened: now,
    lastOpened: now,
    openCount: 1,
    agentCount: 1,
    artifactCount: 1,
    totalTokens: 2700,
    totalToolCalls: 1,
    durationMs: 10_000,
    primaryModel: 'claude-sonnet-5',
    estimatedCost: 0.01,
    isPinned: false,
    isFavorite: false,
    tags: [],
    notes: null,
    sourceExists: true,
    lastIndexed: now,
    ...overrides,
  };
}

/** `count` alternating user/assistant text messages, numbered from 1. */
export function buildMessages(count: number): ParsedMessage[] {
  return Array.from({ length: count }, (_, i) => ({
    index: i,
    id: `m-${i + 1}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
    content: [{ type: 'text', text: `Message ${i + 1}` }],
  }));
}

/** A skill summary with realistic defaults; pass only what a test cares about. */
export function buildSkill(
  overrides: Partial<SkillSummary> = {},
): SkillSummary {
  return {
    id: 'skill-1',
    project: '/home/dev/projects/shop',
    name: 'code-review',
    description: 'Reviews a change before merge',
    version: 1,
    selfHealingEnabled: false,
    selfHealingMode: 'analysis_only',
    selfHealingThreshold: 5,
    executionsSinceLastCycle: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    totalExecutions: 3,
    totalSessions: 2,
    totalFeedback: 0,
    avgDurationMs: 4000,
    lastExecutionAt: '2026-01-02T00:00:00.000Z',
    lastAnalysisAt: null,
    lastAnalysisStatus: null,
    ...overrides,
  };
}
