import { randomUUID } from 'crypto';
import { and, count, desc, eq, gte, max, ne, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { improvementCycles } from '@/lib/db/schema/feedback';
import { stripNul } from '@/lib/db/write-helpers';
import type {
  FileChange,
  ImprovementCycle,
  StreamEntry,
} from '@/types/feedback';

// The stored improvement cycles of a session: one row per run of the
// improvement loop, numbered per session.

type CycleRow = typeof improvementCycles.$inferSelect;

function mapCycle(row: CycleRow): ImprovementCycle {
  return {
    id: row.id,
    sessionId: row.sessionId,
    cycleNumber: row.cycleNumber,
    feedbackIds: (row.feedbackIds ?? []) as string[],
    generatedPrompt: row.generatedPrompt,
    claudeResponse: row.claudeResponse,
    status: row.status as ImprovementCycle['status'],
    createdAt: new Date(row.createdAt).toISOString(),
    completedAt: row.completedAt
      ? new Date(row.completedAt).toISOString()
      : null,
    snapshotSize: row.jsonlSnapshotSize ?? null,
    fileChanges: (row.fileChanges as FileChange[] | null) ?? null,
    streamEntries: (row.streamEntries as StreamEntry[] | null) ?? null,
    permissionMode: (row.permissionMode ??
      'approve') as ImprovementCycle['permissionMode'],
  };
}

function inSession(sessionId: string, cycleId: string) {
  return and(
    eq(improvementCycles.id, cycleId),
    eq(improvementCycles.sessionId, sessionId),
  );
}

/** A session's cycles, newest first. */
export async function listImprovementCycles(
  sessionId: string,
): Promise<ImprovementCycle[]> {
  const rows = await getDb()
    .select()
    .from(improvementCycles)
    .where(eq(improvementCycles.sessionId, sessionId))
    .orderBy(desc(improvementCycles.createdAt));
  return rows.map(mapCycle);
}

/** The cycle, or null when the session has no cycle with this id. */
export async function getImprovementCycle(
  sessionId: string,
  cycleId: string,
): Promise<ImprovementCycle | null> {
  const [row] = await getDb()
    .select()
    .from(improvementCycles)
    .where(inSession(sessionId, cycleId));
  return row ? mapCycle(row) : null;
}

/** Whether a cycle of this session is still applying. */
export async function hasApplyingCycle(sessionId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: improvementCycles.id })
    .from(improvementCycles)
    .where(
      and(
        eq(improvementCycles.sessionId, sessionId),
        eq(improvementCycles.status, 'applying'),
      ),
    )
    .limit(1);
  return !!row;
}

export interface NewImprovementCycle {
  feedbackIds: string[];
  prompt: string;
  snapshotSize: number | null;
  permissionMode: ImprovementCycle['permissionMode'];
}

/**
 * Records a new cycle in the 'applying' state, numbered after the session's
 * last one. Returns null when another cycle of the session is still
 * applying: its pre-run `git stash` snapshots the whole working tree, so an
 * overlapping cycle would stash away the first one's edits. The check, the
 * number and the insert hold a per-session lock, so two requests at once
 * can neither both start nor share a number.
 */
export async function startImprovementCycle(
  sessionId: string,
  input: NewImprovementCycle,
): Promise<ImprovementCycle | null> {
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`improvement-cycle:${sessionId}`}))`,
    );
    const [active] = await tx
      .select({ id: improvementCycles.id })
      .from(improvementCycles)
      .where(
        and(
          eq(improvementCycles.sessionId, sessionId),
          eq(improvementCycles.status, 'applying'),
        ),
      )
      .limit(1);
    if (active) return null;

    const [last] = await tx
      .select({ n: max(improvementCycles.cycleNumber) })
      .from(improvementCycles)
      .where(eq(improvementCycles.sessionId, sessionId));
    const [row] = await tx
      .insert(improvementCycles)
      .values({
        id: randomUUID(),
        sessionId,
        cycleNumber: (last?.n ?? 0) + 1,
        feedbackIds: input.feedbackIds,
        generatedPrompt: stripNul(input.prompt),
        status: 'applying',
        jsonlSnapshotSize: input.snapshotSize,
        permissionMode: input.permissionMode,
        createdAt: Date.now(),
      })
      .returning();
    return mapCycle(row);
  });
}

/** Stores the outcome of a finished run. */
export async function finishImprovementCycle(
  cycleId: string,
  outcome: {
    status: string;
    response: string;
    fileChanges: FileChange[];
    streamEntries: StreamEntry[];
  },
): Promise<void> {
  await getDb()
    .update(improvementCycles)
    .set(
      stripNul({
        claudeResponse: outcome.response,
        status: outcome.status,
        completedAt: Date.now(),
        fileChanges: outcome.fileChanges.length ? outcome.fileChanges : null,
        streamEntries: outcome.streamEntries.length
          ? outcome.streamEntries
          : null,
      }),
    )
    .where(eq(improvementCycles.id, cycleId));
}

export async function failImprovementCycle(
  cycleId: string,
  error: string,
): Promise<void> {
  await getDb()
    .update(improvementCycles)
    .set({
      claudeResponse: stripNul(error),
      status: 'failed',
      completedAt: Date.now(),
    })
    .where(eq(improvementCycles.id, cycleId));
}

/**
 * How many cycles from this number on (inclusive) are not rewound yet. Each
 * cycle adds one conversation turn, so this is also how many times rewind
 * has to call Claude Code's /rewind.
 */
export async function countCyclesToRewind(
  sessionId: string,
  fromCycleNumber: number,
): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(improvementCycles)
    .where(
      and(
        eq(improvementCycles.sessionId, sessionId),
        gte(improvementCycles.cycleNumber, fromCycleNumber),
        ne(improvementCycles.status, 'rewound'),
      ),
    );
  return row?.n ?? 0;
}

/** Marks the cycle with this number and every later one as rewound. */
export async function markCyclesRewound(
  sessionId: string,
  fromCycleNumber: number,
): Promise<void> {
  await getDb()
    .update(improvementCycles)
    .set({ status: 'rewound' })
    .where(
      and(
        eq(improvementCycles.sessionId, sessionId),
        gte(improvementCycles.cycleNumber, fromCycleNumber),
      ),
    );
}

/** Returns false when the session has no cycle with this id. */
export async function deleteImprovementCycle(
  sessionId: string,
  cycleId: string,
): Promise<boolean> {
  const deleted = await getDb()
    .delete(improvementCycles)
    .where(inSession(sessionId, cycleId))
    .returning({ id: improvementCycles.id });
  return deleted.length > 0;
}

export async function deleteRewoundCycles(sessionId: string): Promise<void> {
  await getDb()
    .delete(improvementCycles)
    .where(
      and(
        eq(improvementCycles.sessionId, sessionId),
        eq(improvementCycles.status, 'rewound'),
      ),
    );
}
