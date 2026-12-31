import { isNull } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { getDb } from '@/lib/db/client';
import { executionAnalysisCycles } from '@/lib/db/schema/analysis';
import { feedbackItems, improvementCycles } from '@/lib/db/schema/feedback';
import {
  conversations,
  sessionHistory,
  workspaceSnapshots,
} from '@/lib/db/schema/sessions';
import {
  thresholdAlerts,
  unclaimedPreferences,
  userPreferences,
} from '@/lib/db/schema/settings';
import {
  projectContextFiles,
  skillAnalysisCycles,
  skillContextFiles,
  skills,
} from '@/lib/db/schema/skills';
import { getPreference } from '@/lib/services/preferences';
import { readLocalSettings } from '@/lib/local-settings';
import { signUpTestUser } from '@/testing/auth';

// The first sign-in on a machine claims the rows written before sign-in
// existed (ADR-0009). This file's database and local settings start empty,
// so its first sign-up is that first sign-in.

/** Rows as the app wrote them before this change: no owner. */
async function writeUnownedData(suffix: string, sourceId = 'default') {
  const db = getDb();
  const session = `s-${suffix}`;
  await db.insert(conversations).values({
    id: session,
    sourceId,
    project: 'proj',
    filePath: `/x/${session}.jsonl`,
  });
  await db.insert(sessionHistory).values({
    sessionId: session,
    sourceId,
    title: 'Old session',
    project: 'proj',
    firstOpened: 1,
    lastOpened: 1,
  });
  await db.insert(workspaceSnapshots).values({
    id: `w-${suffix}`,
    sessionId: session,
    savedAt: 1,
    snapshotData: {},
  });
  await db.insert(feedbackItems).values({
    id: `f-${suffix}`,
    sessionId: session,
    agentId: 'a1',
    category: 'other',
    text: 'Old note',
    createdAt: 1,
  });
  await db.insert(improvementCycles).values({
    id: `i-${suffix}`,
    sessionId: session,
    cycleNumber: 1,
    generatedPrompt: 'p',
    createdAt: 1,
  });
  await db.insert(executionAnalysisCycles).values({
    id: `e-${suffix}`,
    sessionId: session,
    cycleNumber: 1,
    analysisPrompt: 'p',
    createdAt: 1,
  });
  await db.insert(skills).values({
    id: `k-${suffix}`,
    sourceId,
    project: 'proj',
    name: `skill-${suffix}`,
    createdAt: 1,
    updatedAt: 1,
  });
  await db.insert(skillAnalysisCycles).values({
    id: `c-${suffix}`,
    skillId: `k-${suffix}`,
    cycleNumber: 1,
    analysisPrompt: 'p',
    createdAt: 1,
  });
  const document = {
    mimeType: 'text/markdown',
    fileSize: 1,
    rawPath: '/r',
    extractedText: 'x',
    createdAt: 1,
  };
  await db.insert(skillContextFiles).values({
    ...document,
    id: `d-${suffix}`,
    skillId: `k-${suffix}`,
    filename: 'skill.md',
  });
  await db.insert(projectContextFiles).values({
    ...document,
    id: `p-${suffix}`,
    sourceId,
    project: 'proj',
    filename: 'project.md',
  });
  await db.insert(thresholdAlerts).values({
    id: `t-${suffix}`,
    sessionId: session,
    source: 'Default',
    project: 'proj',
    title: 'Old alert',
    thresholdType: 'cost',
    thresholdValue: 5,
    actualValue: 6,
    createdAt: 1,
    updatedAt: 1,
    sessionCost: 6,
    sessionTokens: 1,
    sessionDurationMs: 1,
  });
}

const ownedTables = [
  conversations,
  sessionHistory,
  workspaceSnapshots,
  feedbackItems,
  improvementCycles,
  executionAnalysisCycles,
  skillAnalysisCycles,
  skillContextFiles,
  projectContextFiles,
  thresholdAlerts,
];

async function ownersOf(table: (typeof ownedTables)[number]) {
  const rows = await getDb().select({ userId: table.userId }).from(table);
  return rows.map((r) => r.userId).sort();
}

describe('the first sign-in on a machine', () => {
  it('claims every unowned row from its data sources, and the second sign-in claims nothing', async () => {
    await writeUnownedData('here');
    // A row from a data source this machine does not have stays unclaimed.
    await writeUnownedData('elsewhere', 'other-laptop');
    await getDb()
      .insert(unclaimedPreferences)
      .values({ key: 'alertCostThreshold', value: 12, updatedAt: 1 });

    const first = await signUpTestUser();
    const firstId = first.user.id;
    expect(readLocalSettings().localUserId).toBe(firstId);

    // Tables with a data source: this machine's rows only.
    for (const table of [conversations, sessionHistory, projectContextFiles]) {
      expect(await ownersOf(table)).toEqual([firstId, null]);
    }
    // Tables without one: every unowned row.
    for (const table of [
      workspaceSnapshots,
      feedbackItems,
      improvementCycles,
      executionAnalysisCycles,
      skillAnalysisCycles,
      skillContextFiles,
      thresholdAlerts,
    ]) {
      expect(await ownersOf(table)).toEqual([firstId, firstId]);
    }
    // Preferences move into the user's own.
    expect(await getPreference(firstId, 'alertCostThreshold')).toBe(12);
    expect(await getDb().select().from(unclaimedPreferences)).toEqual([]);

    // Data written while nobody owned it, after the first sign-in, is not
    // claimed by anyone who signs in later on this machine.
    await writeUnownedData('later');
    const second = await signUpTestUser();
    expect(readLocalSettings().localUserId).toBe(second.user.id);
    for (const table of ownedTables) {
      const rows = await ownersOf(table);
      expect(rows).not.toContain(second.user.id);
    }
    expect(
      await getDb()
        .select({ id: conversations.id })
        .from(conversations)
        .where(isNull(conversations.userId)),
    ).toHaveLength(2);
    expect(await getDb().select().from(userPreferences)).toHaveLength(1);

    // Nothing was lost: three rows per table, as written.
    for (const table of ownedTables) {
      expect(await getDb().select().from(table)).toHaveLength(3);
    }
  });
});
