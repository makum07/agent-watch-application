import { and, eq, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { getDb } from '@/lib/db/client';
import { conversations } from '@/lib/db/schema/sessions';
import {
  skillAnalysisCycles,
  skillContextFiles,
  skillExecutions,
  skills,
} from '@/lib/db/schema/skills';

// Which skills a user can see (ADR-0009). A skill row has no owner of its
// own until skills get a scope (step 6, D-11): it is shared by everyone whose
// sessions ran it. A user sees it when one of their sessions ran it, or when
// they created an analysis cycle or a context document for it, and even then
// only their own executions, feedback, cycles and documents of it.

/**
 * The condition "`userId` can see the skill `skillId`". Pass a column, such
 * as `skills.id`, to filter a query of skills, or an id to test one skill.
 */
export function skillVisibleTo(
  userId: string,
  skillId: SQLWrapper | string,
): SQL {
  return sql`(
    EXISTS (
      SELECT 1 FROM ${skillExecutions} vis_se
      JOIN ${conversations} vis_c ON vis_c.id = vis_se.session_id
      WHERE vis_se.skill_id = ${skillId} AND vis_c.user_id = ${userId}
    )
    OR EXISTS (
      SELECT 1 FROM ${skillAnalysisCycles} vis_sac
      WHERE vis_sac.skill_id = ${skillId} AND vis_sac.user_id = ${userId}
    )
    OR EXISTS (
      SELECT 1 FROM ${skillContextFiles} vis_scf
      WHERE vis_scf.skill_id = ${skillId} AND vis_scf.user_id = ${userId}
    )
  )`;
}

/** Whether `userId` can see the skill; a skill they cannot see is not found. */
export async function isSkillVisible(
  userId: string,
  skillId: string,
): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: skills.id })
    .from(skills)
    .where(and(eq(skills.id, skillId), skillVisibleTo(userId, skills.id)))
    .limit(1);
  return !!row;
}
