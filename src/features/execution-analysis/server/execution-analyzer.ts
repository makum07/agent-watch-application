import type { Session, Agent } from '@/types/session';
import type { ExecutionFinding, ExecutionFacts } from '@/types/analytics';
import { estimateAgentCost } from '@/lib/pricing/pricebank';
import { getDatabase } from '@/lib/db/database';
import { getWslDistro } from '@/lib/sources';
import type { StreamEntry } from '@/types/feedback';
import { runClaudeCliOneShot } from '@/lib/services/claude-cli';
import {
  translateStreamEvent,
  createStreamLogger,
  extractJsonFence,
  extractResolvedModel,
  extractCliSessionId,
} from '@/lib/stream-entries';
import { createCycleBroadcaster } from '@/lib/services/cli-stream-log';
import { sanitizeClaudeCliModel } from '@/lib/claude-models';

function agentDisplayName(agent: Agent): string {
  if (agent.description) return agent.description.slice(0, 60);
  return agent.subagentType || agent.type;
}

function totalToolCalls(agent: Agent): number {
  return agent.toolCalls.reduce((s, t) => s + t.count, 0);
}

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatCostUsd(usd: number): string {
  if (usd < 0.01) return `$${(usd * 100).toFixed(2)}¢`;
  return `$${usd.toFixed(4)}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
}

export interface PromptToolCall {
  name: string;
  inputSummary: string;
  isError: boolean;
  errorMessage?: string;
  durationMs: number | null;
}

export interface AnalysisPromptData {
  session: Session;
  projectDir: string;
  externalSkillDirs?: string[];
  facts?: ExecutionFacts;
  agentJsonlPaths?: Map<string, string>;
  agentJsonlStats?: Map<string, { lines: number; sizeBytes: number }>;
  agentToolTimelines?: Map<string, PromptToolCall[]>;
  artifacts?: Array<Record<string, unknown>>;
  feedbackItems?: Array<Record<string, unknown>>;
  improvementCycles?: Array<Record<string, unknown>>;
  skillDefinitionPaths?: Map<string, string>;
  agentDefinitionPaths?: Map<string, string>;
  priorExecutionAnalyses?: Array<{
    cycleNumber: number;
    createdAt: string;
    status: string;
    executionFindings: Array<{ severity: string; title: string }> | null;
  }>;
}

export function generateExecutionAnalysisPrompt(
  data: AnalysisPromptData,
): string {
  const {
    session,
    projectDir,
    facts,
    agentJsonlPaths,
    agentJsonlStats,
    agentToolTimelines,
    artifacts,
    feedbackItems,
    improvementCycles,
    skillDefinitionPaths,
    agentDefinitionPaths,
    priorExecutionAnalyses,
  } = data;
  const lines: string[] = [];

  const agentMap = new Map(session.agents.map((a) => [a.id, a]));
  const root = session.agents.find((a) => a.parentId === null);

  // ── Purpose ─────────────────────────────────────────────────────────

  lines.push(`# Session Analysis — ${session.project}\n`);
  lines.push(
    `You are analyzing a completed multi-agent session running as Claude Code inside \`${projectDir}\`. Your goal is to surface specific observations the user can quickly review and add as feedback — not to produce a comprehensive report.\n`,
  );
  lines.push(
    `Analyze agents independently in the order listed under **Agents** below. For each agent, read its definition and conversation, then judge it against three independent lenses, in order: **What Counts as a Finding** (did its process comply with its definition — from tool calls and actions?), **Outcome Quality** (was what it actually produced adequate — read from the deliverable's own content, not the process that made it?), and **Enhancement Opportunities** (could the definition ask for more, generalizably, beyond fixing what's already reported?). A clean result on one lens doesn't excuse the others — an agent can pass all three, one, or none. Do not use evidence from another agent to judge the current agent.\n`,
  );

  // ── Session metadata ─────────────────────────────────────────────────

  lines.push(`## Session\n`);
  lines.push(`| | |`);
  lines.push(`|---|---|`);
  lines.push(`| Project | ${session.project} |`);
  lines.push(`| Status | ${session.status} |`);
  lines.push(`| Created | ${formatDate(session.created)} |`);
  lines.push(`| Agents | ${session.totalAgents} |`);
  lines.push(`| Primary model | ${session.primaryModel} |`);
  lines.push(`| Wall clock | ${formatMs(session.duration.wallClock)} |`);
  lines.push(`| Agent time | ${formatMs(session.duration.agentTime)} |`);
  lines.push(
    `| Parallelism | ${session.duration.parallelismFactor.toFixed(2)}x |`,
  );
  lines.push(`| Total cost | ${formatCostUsd(session.estimatedCost.total)} |`);
  lines.push(`| Total tokens | ${fmtTokens(session.totalTokens)} |`);

  if (facts) {
    const s = facts.summary;
    const errored = facts.agentFacts.filter(
      (a) => a.status === 'errored',
    ).length;
    lines.push(
      `| Success rate | ${s.totalAgents > 0 ? (((s.totalAgents - errored) / s.totalAgents) * 100).toFixed(0) : 0}% |`,
    );
    lines.push(
      `| Cache efficiency | ${(s.cacheEfficiency * 100).toFixed(0)}% |`,
    );
    lines.push(
      `| Tool calls | ${s.totalToolCalls} total, ${s.totalFailedToolCalls} failed, ${s.totalDeniedToolCalls} denied |`,
    );
    lines.push(`| Max depth | ${s.maxDepth} |`);
    if (s.modelsUsed.length > 1) {
      lines.push(`| Models used | ${s.modelsUsed.join(', ')} |`);
    }
  }

  // ── What constitutes a finding worth surfacing ───────────────────────
  // Stated before the agent list, not after, so the lens is already in
  // hand when the per-agent read-definition → read-JSONL → judge loop
  // below begins.

  lines.push(`## What Counts as a Finding\n`);
  lines.push(`A finding is worth surfacing in either of these cases:\n`);
  lines.push(
    `1. **Violated instruction** — a specific instruction in a skill or agent definition was not followed, or the agent's output contradicts its defined responsibility.`,
  );
  lines.push(
    `2. **Missing guardrail** — a reasonable instruction in the definition could have prevented clearly avoidable, unproductive behavior. Report it only when one or more of these hold: the same failed action was repeated without new information; multiple tools were tried despite the same blocker remaining unchanged; the agent continued after an explicit terminal condition; the behavior consumed materially more tool calls/tokens/time without increasing progress; or the agent failed to surface a blocker that prevented completion. The absence of an instruction is itself the finding — don't require a violated rule to flag it, but don't flag ordinary inefficiency (e.g. a few exploratory searches before finding the right file) either.\n`,
  );
  lines.push(
    `Do not treat an unsuccessful task outcome as an agent or skill defect by itself. Distinguish the agent failing to follow its instructions from the agent correctly encountering an external blocker, missing input, unavailable resource, or inherently unsuccessful task — flag the former, not the latter, unless the definition lacked a reasonable guardrail for handling that situation.\n`,
  );
  lines.push(
    `The relevant definition may be the skill definition or the agent definition — identify which one actually contains the violated instruction or missing guardrail rather than attributing it to whichever is more convenient.\n`,
  );
  lines.push(
    `For each one, establish a chain from definition to proposed change: which instruction was violated or which guardrail is missing (name the definition file) → what the agent actually did (cite from the JSONL) → the impact, if the deviation likely affected the result or cost significant time/tokens → the specific change that would close the gap. A finding that skips a link in this chain — asserting impact without citing JSONL evidence, or proposing a change without a clear root cause — is not ready to report. "The agent should improve its error handling" is not this chain; "the agent definition says to stop after a permission denial, but the JSONL shows four subsequent attempts using different tools that produced the same denial, adding 18 seconds and 6 tool calls without changing the outcome — add an explicit stop-and-surface rule for repeated permission denials" is.\n`,
  );
  lines.push(
    `Prefer direct JSONL evidence from the agent's own actions, tool calls, and final output. Do not infer an instruction violation from metadata such as FAIL status, tool-error counts, cost, or duration alone — those flag where to look, but only the agent's actual actions and output establish what happened. A FAIL outcome does not by itself mean the agent violated its instructions, and high token usage does not by itself mean the execution was inefficient; confirm each against the JSONL before treating it as a finding.\n`,
  );
  lines.push(
    `A finding-free result means the agent's process complied — it says nothing about whether what it produced was any good or whether the definition could ask for more. The three lenses below use different evidence and are not a hierarchy of severity: judge Outcome Quality and Enhancement Opportunities on their own terms before moving on.\n`,
  );

  // ── Outcome quality — a second, separate lens ────────────────────────
  // Compliance and quality are different questions, and so is the evidence
  // each draws on: a finding above is established from tool calls and
  // actions (process). This lens is established from the deliverable's own
  // content (product) — reading the artifact or final message directly,
  // not inferring quality from whether the tool calls that produced it
  // succeeded. Without that split, a recovered tool error reads as
  // "content evidence" too, and the same incident gets reported twice.

  lines.push(`## Outcome Quality (a second, independent lens)\n`);
  lines.push(
    `A deliverable that was produced without any tool call failing, and looks complete at a glance, is not evidence that it's actually adequate — do not let that conclude the analysis. Apply this lens to every agent, including ones with no finding above, and read the content critically rather than checking for the mere presence of an answer.\n`,
  );
  lines.push(
    `This lens is about content, not process: read what the agent actually produced — the artifact(s) it wrote (see Artifacts below), its final message, or the records it created in an external system — and judge that content against what the task needed to accomplish. A tool call succeeding or failing is not, by itself, evidence here either way: a run with clean tool calls can still under-deliver, and a run that recovered from failed tool calls can still deliver something complete and correct.\n`,
  );
  lines.push(
    `Read the deliverable against the task's own material and ask: does it address everything the ticket, spec, or prior output actually called for? Is there a specific requirement, claim, or case visible in that material which the output omits, gets wrong, or handles superficially? Would someone relying on this output as-is need to go back and fix or fill in something the task itself already made visible?\n`,
  );
  lines.push(
    `A deliverable can fall short by being unclear as well as by being incomplete. If the source material the agent worked from draws a distinction that matters — a primary item versus the related or supporting ones the agent also pulled in, a cause versus its effects, a requirement versus a nice-to-have — and the output blurs or drops that distinction, that is a content gap, not a formatting choice.\n`,
  );
  lines.push(
    `Report an outcome finding only when the deliverable's own content, read directly, shows a shortfall against something the ticket, spec, or prior output plainly called for — not a shortfall inferred from how the agent got there. Judge the boundary with subjective preference by consequence, not taste: if the ambiguity or omission could cause whoever relies on this output to act on the wrong thing or misjudge which is which, it's a gap; if it's purely how you'd have formatted it with no such consequence, it isn't. Do not flag a gap that depended on information the agent had no way to know.\n`,
  );
  lines.push(
    `If the only evidence you have is a tool-call error already covered above, it belongs there, not here — do not relabel a process failure as a content gap just because the agent eventually recovered from it.\n`,
  );

  // ── Enhancement opportunities — a third, separate lens ────────────────
  // Findings above fire on process, outcome quality fires on product. This
  // section is for the remaining, generalizable question: independent of
  // whether this run had a problem, does the definition need to ask for
  // more so every future run benefits — not "add a check for the thing
  // that just failed," which is simply that finding's fix restated. The
  // failure mode this guards against isn't a missed bug — it's the model
  // reasoning "the agent complied and the result was fine, so there's
  // nothing left to say" and skipping this lens's investigation entirely.

  lines.push(`## Enhancement Opportunities (a third, independent lens)\n`);
  lines.push(
    `A compliant execution with an adequate result is not evidence that the definition is optimal — do not let that conclude the analysis. Apply this lens to every agent regardless of what the two lenses above found, and treat the current definition as something that can itself be improved.\n`,
  );
  lines.push(
    `For an agent that complied and produced an adequate result, still ask: what did this session actually show the agent encounter — context, related information, a decision point — that the current instructions never asked it to use, check, or account for? Did the agent investigate as broadly as its assigned responsibility called for, or only as narrowly as the instructions happened to specify? Look beyond what the agent was explicitly asked to do: if the session exposed useful information, an available relationship, a tool, a validation opportunity, or a decision point that the current definition never told the agent to use, that latent capability is itself the opportunity, whether or not this run's result already looked fine.\n`,
  );
  lines.push(
    `A generalizable improvement is not required to be a small addition — some of what this evidence points to may call for restructuring how the agent approaches its task, not just inserting a sentence. Judge the size of the fix by what the evidence supports, not by a preference for minimal changes.\n`,
  );
  lines.push(
    `Before writing one, check whether its evidence already produced a finding or outcome gap above for this same agent. If it did, this entry only earns its place if it goes beyond that incident's fix — a broader instruction that prevents a class of similar problems, not the same fix restated as "add an instruction to...". Reporting a finding for a wrong parameter name, then an enhancement opportunity that says "validate parameter names before calling," is the same fix twice — skip the second one.\n`,
  );
  lines.push(
    `Every opportunity must be grounded in this session's own evidence: name the specific instruction the definition currently gives, cite the specific evidence in this session showing what that instruction leaves out or falls short on, and state the specific, generalizable addition that evidence — not general best practice — justifies. Generalizable means it strengthens the agent's responsibility as a whole, not just the exact task or ticket from this session. "The definition could be more thorough" fails this because it names no instruction and cites no evidence.\n`,
  );
  lines.push(
    `What kind of gap the evidence points to is not fixed — it depends entirely on what this agent's definition and transcript actually contain. Do not search for a particular kind of gap; read the definition and the transcript, and let whatever gap is actually there emerge from that reading. Only after that reading genuinely turns up nothing — not because the agent complied — say so and report none.\n`,
  );

  // ── AgentWatch supplementary data ────────────────────────────────────
  // Not in session JSONLs — use as clues, not primary evidence. Surfaced
  // before the agent list so it's already known while judging each one,
  // rather than discovered afterward.

  lines.push(`## Prior Context\n`);
  lines.push(
    `This data is from AgentWatch — not in session JSONLs. Use as supplementary clues; an empty subsection below means there is genuinely nothing recorded, not that it was left out.\n`,
  );

  if (priorExecutionAnalyses && priorExecutionAnalyses.length > 0) {
    lines.push(
      `**Prior AI analyses of this session (${priorExecutionAnalyses.length}):**`,
    );
    lines.push(
      `Check whether this session's own evidence still shows the problem behind each finding below. If it does, the finding was never acted on or didn't hold — say so rather than re-deriving it as if it were new. Restate a prior finding only when this pass shows something new about whether it still applies.`,
    );
    for (const cycle of priorExecutionAnalyses) {
      const recs = cycle.executionFindings;
      const recSummary =
        recs && recs.length > 0
          ? recs.map((r) => `[${r.severity}] ${r.title}`).join('; ')
          : 'no findings';
      lines.push(
        `- Cycle #${cycle.cycleNumber} (${cycle.status}, ${formatDate(cycle.createdAt)}): ${recSummary}`,
      );
    }
    lines.push('');
  } else {
    lines.push(
      `**Prior AI analyses:** None — this is the first AI analysis of this session.\n`,
    );
  }

  if (feedbackItems && feedbackItems.length > 0) {
    lines.push(
      `**Feedback already recorded (${feedbackItems.length}) — do not duplicate:**`,
    );
    for (const fb of feedbackItems) {
      lines.push(
        `- [${fb.category}] ${fb.text} *(${fb.agent_name || 'unknown'})*`,
      );
    }
    lines.push('');
  } else {
    lines.push(`**Feedback already recorded:** None.\n`);
  }

  if (improvementCycles && improvementCycles.length > 0) {
    // Collapse near-identical prompt previews (e.g. re-runs on the same
    // feedback with no new observations) so repeats don't pad this
    // section with copies that add no signal.
    const seenPreviews = new Set<string>();
    const dedupedCycles = improvementCycles.filter((cycle) => {
      const p =
        (cycle.generated_prompt as string | undefined)?.slice(0, 200) ?? '';
      const key = p || `#${cycle.cycle_number}`;
      if (seenPreviews.has(key)) return false;
      seenPreviews.add(key);
      return true;
    });
    const omitted = improvementCycles.length - dedupedCycles.length;

    lines.push(
      `**Prior improvement cycles (${dedupedCycles.length}${omitted > 0 ? `, ${omitted} duplicate preview(s) omitted` : ''}):**`,
    );
    lines.push(
      `If a cycle below addressed an issue and this session shows the same failure pattern anyway, that is a regression worth flagging as high severity — do not suppress it just because it resembles something "already addressed." Only skip re-recommending fixes that are visibly absent from this session's failures.`,
    );
    for (const cycle of dedupedCycles) {
      const p = cycle.generated_prompt as string | undefined;
      lines.push(
        `- Cycle #${cycle.cycle_number} (${cycle.status})${p ? ': ' + p.slice(0, 200) + (p.length > 200 ? '…' : '') : ''}`,
      );
    }
    lines.push('');
  } else {
    lines.push(
      `**Prior improvement cycles:** None recorded for this session's skills.\n`,
    );
  }

  // ── Execution tree ───────────────────────────────────────────────────
  // Each agent is listed with its definition path and JSONL path inline,
  // so the read-definition → read-JSONL → compare flow is self-contained
  // per agent. Flags (⚑) mark agents that warrant closer investigation.

  lines.push(`\n## Agents\n`);
  lines.push(
    `Evaluate the agents below in order, finishing one completely — read, judge, note or move on — before opening any file for the next. Flags (⚑) mark agents worth prioritizing if you're short on time, but every agent still gets read and judged.\n`,
  );

  // Pre-compute analytics to flag inline
  const costRanked = facts
    ? [...facts.costBreakdown.byAgent].sort((a, b) => b.cost - a.cost)
    : [];
  const topCostIds = new Set(
    costRanked
      .slice(0, 3)
      .filter((a) => a.cost > 0)
      .map((a) => a.agentId),
  );
  const criticalPathIds = new Set(
    (facts?.criticalPath ?? []).map((n) => n.agentId),
  );
  const failedAgentCategories = new Map<string, string[]>();
  if (facts) {
    for (const cat of facts.failedToolCategories) {
      for (const id of cat.agentIds) {
        const cats = failedAgentCategories.get(id) || [];
        if (!cats.includes(cat.category)) cats.push(cat.category);
        failedAgentCategories.set(id, cats);
      }
    }
  }

  // Build external definition directories set (for read-access note)
  const definitionDirs = new Set<string>();
  if (skillDefinitionPaths && skillDefinitionPaths.size > 0) {
    for (const skillPath of skillDefinitionPaths.values()) {
      if (!skillPath) continue;
      const dir = skillPath.replace(/[\\/][^\\/]+$/, '');
      const normalized = dir
        .replace(/[\\/]\.claude[\\/]skills$/, '')
        .replace(/[\\/]\.claude[\\/]agents$/, '');
      if (normalized && normalized.toLowerCase() !== projectDir.toLowerCase()) {
        definitionDirs.add(normalized);
      }
    }
  }

  function renderAgent(agent: Agent, indent: string): void {
    const cost = estimateAgentCost(agent.tokenUsage, agent.model);
    const tc = totalToolCalls(agent);
    const status =
      agent.status === 'completed' &&
      agent.errorToolCount === 0 &&
      agent.deniedToolCount === 0
        ? 'OK'
        : agent.status === 'errored'
          ? 'FAIL'
          : agent.status;

    const flags: string[] = [];
    if (agent.status === 'errored') flags.push('errored');
    if (agent.errorToolCount > 0)
      flags.push(`${agent.errorToolCount} tool errors`);
    if (agent.deniedToolCount > 0)
      flags.push(`${agent.deniedToolCount} tool denials`);
    if (topCostIds.has(agent.id)) flags.push('top cost');
    if (criticalPathIds.has(agent.id)) flags.push('critical path');
    const failCats = failedAgentCategories.get(agent.id);
    if (failCats) flags.push(`failures: ${failCats.join(', ')}`);
    const flagStr = flags.length > 0 ? ` ⚑ ${flags.join(' | ')}` : '';

    lines.push(`${indent}**${agentDisplayName(agent)}** [${status}]${flagStr}`);
    lines.push(
      `${indent}  type: ${agent.subagentType || agent.type} | model: ${agent.model} | id: ${agent.id}`,
    );
    lines.push(
      `${indent}  ${formatMs(agent.durationMs)} | ${formatCostUsd(cost)} | ${fmtTokens(agent.tokenUsage.input)}in / ${fmtTokens(agent.tokenUsage.output)}out / ${fmtTokens(agent.tokenUsage.cacheRead)}cache`,
    );

    // Definition paths inline — what to read before evaluating this agent
    for (const si of agent.skillInvocations) {
      const defPath = skillDefinitionPaths?.get(si.skill);
      if (defPath) lines.push(`${indent}  skill definition: \`${defPath}\``);
      else
        lines.push(`${indent}  skill: ${si.skill} — find in .claude/skills/`);
    }
    if (agent.subagentType && agent.subagentType !== 'fork') {
      const agentDefPath = agentDefinitionPaths?.get(agent.subagentType);
      if (agentDefPath)
        lines.push(`${indent}  agent definition: \`${agentDefPath}\``);
      else
        lines.push(
          `${indent}  agent definition: ${agent.subagentType} — find in .claude/agents/`,
        );
    }

    // JSONL path — primary evidence for what the agent actually did. Line
    // count and size are surfaced upfront so the model can pick a sane
    // offset/limit on the first Read instead of discovering the Read tool's
    // 256KB/25k-token caps by trial-and-error shrinking.
    const jsonlPath = agentJsonlPaths?.get(agent.id);
    if (jsonlPath) {
      const stat = agentJsonlStats?.get(agent.id);
      let statSuffix = '';
      if (stat) {
        const kb = Math.round(stat.sizeBytes / 1024);
        const exceedsCap = stat.sizeBytes > 256 * 1024;
        statSuffix = ` (${stat.lines.toLocaleString()} lines, ${kb}KB${exceedsCap ? ' — exceeds the 256KB whole-file Read limit; start with offset/limit rather than a full read' : ''})`;
      }
      lines.push(`${indent}  conversation: \`${jsonlPath}\`${statSuffix}`);
    }

    // Tool summary — compact unless failures exist
    let timeline = agentToolTimelines?.get(agent.id);
    if (timeline && agent.subagentType === 'fork' && agent.parentId) {
      const parentTimeline = agentToolTimelines?.get(agent.parentId);
      if (
        parentTimeline &&
        parentTimeline.length === timeline.length &&
        parentTimeline.every(
          (t, i) =>
            t.name === timeline![i].name && t.isError === timeline![i].isError,
        )
      ) {
        lines.push(
          `${indent}  tools: (same as parent — fork inherits context)`,
        );
        timeline = undefined;
      }
    }
    const hasFailures = timeline && timeline.some((t) => t.isError);

    if (timeline && hasFailures) {
      const WINDOW = 5;
      const includeIdx = new Set<number>();
      for (let i = 0; i < timeline.length; i++) {
        if (timeline[i].isError) {
          for (
            let j = Math.max(0, i - WINDOW);
            j <= Math.min(timeline.length - 1, i + WINDOW);
            j++
          ) {
            includeIdx.add(j);
          }
        }
      }

      // Repeated identical failures (same tool, same input, same error — a
      // stuck retry loop) are the main source of bloat once a session has
      // many of them. Print the first occurrence in full and collapse the
      // rest to a short back-reference instead of repeating the same block.
      const errorSignature = (t: PromptToolCall) =>
        `${t.name}::${t.inputSummary}::${t.errorMessage ?? ''}`;
      const errorFirstIdx = new Map<string, number>();
      const errorTotal = new Map<string, number>();
      for (let i = 0; i < timeline.length; i++) {
        const t = timeline[i];
        if (!t.isError) continue;
        const sig = errorSignature(t);
        errorTotal.set(sig, (errorTotal.get(sig) ?? 0) + 1);
        if (!errorFirstIdx.has(sig)) errorFirstIdx.set(sig, i);
      }
      const errorSeenCount = new Map<string, number>();

      const failCount = timeline.filter((t) => t.isError).length;
      lines.push(
        `${indent}  tool calls (${timeline.length} total, ${failCount} failed — context around failures):`,
      );
      let lastPrinted = -1;
      for (let i = 0; i < timeline.length; i++) {
        if (!includeIdx.has(i)) continue;
        if (lastPrinted !== -1 && i > lastPrinted + 1) {
          lines.push(`${indent}    … (${i - lastPrinted - 1} calls omitted)`);
        }
        const t = timeline[i];
        const dur = t.durationMs != null ? ` (${formatMs(t.durationMs)})` : '';
        const marker = t.isError ? '✗' : '→';

        if (t.isError) {
          const sig = errorSignature(t);
          const total = errorTotal.get(sig) ?? 1;
          const seen = (errorSeenCount.get(sig) ?? 0) + 1;
          errorSeenCount.set(sig, seen);
          if (total > 1 && seen > 1) {
            lines.push(
              `${indent}    ${i + 1}. ${marker} ${t.name}${dur} — same error as #${errorFirstIdx.get(sig)! + 1} (${seen}/${total})`,
            );
            lastPrinted = i;
            continue;
          }
        }

        lines.push(
          `${indent}    ${i + 1}. ${marker} ${t.name}${dur} ${t.inputSummary}`,
        );
        if (t.isError && t.errorMessage) {
          lines.push(`${indent}       error: ${t.errorMessage}`);
        }
        lastPrinted = i;
      }
      if (lastPrinted < timeline.length - 1) {
        lines.push(
          `${indent}    … (${timeline.length - 1 - lastPrinted} calls omitted)`,
        );
      }
    } else if (tc > 0) {
      const toolSummary = [...agent.toolCalls]
        .sort((a, b) => b.count - a.count)
        .map((t) => `${t.name}(${t.count})`)
        .join(', ');
      lines.push(`${indent}  tools(${tc}): ${toolSummary}`);
    }

    lines.push(
      `${indent}  → read the definition(s) and conversation above, judge against the criteria, then continue.`,
    );
    lines.push('');
    for (const childId of agent.children) {
      const child = agentMap.get(childId);
      if (child) renderAgent(child, indent + '  ');
    }
  }

  if (root) renderAgent(root, '');

  if (definitionDirs.size > 0) {
    lines.push(
      `**External definition directories** (read access granted — use absolute paths):`,
    );
    for (const dir of definitionDirs) lines.push(`- \`${dir}\``);
    lines.push('');
  }

  // ── Artifacts ───────────────────────────────────────────────────────

  if (artifacts && artifacts.length > 0) {
    const uniqueArtifacts = new Map<
      string,
      { type: string; agentName: string }
    >();
    for (const art of artifacts) {
      const fp = art.file_path as string;
      const agentName = art.agent_id
        ? session.agents
            .find((a) => a.id === art.agent_id)
            ?.description?.slice(0, 40) || (art.agent_id as string).slice(0, 12)
        : 'unknown';
      uniqueArtifacts.set(fp, { type: art.type as string, agentName });
    }
    lines.push(`## Artifacts (${uniqueArtifacts.size} files produced)\n`);
    let count = 0;
    for (const [fp, { type, agentName }] of uniqueArtifacts) {
      if (count >= 40) {
        lines.push(`…and ${uniqueArtifacts.size - 40} more`);
        break;
      }
      lines.push(`- \`${fp}\` (${type}) — ${agentName}`);
      count++;
    }
    lines.push('');
  } else {
    lines.push(`## Artifacts\n`);
    lines.push(`None recorded for this session.\n`);
  }

  // ── Output ───────────────────────────────────────────────────────────

  lines.push(`## Output\n`);
  lines.push(
    `Language: write every finding, and every field value in the JSON below, in plain, everyday language that anyone reading this report can follow — regardless of their technical background or how familiar they are with this session's specific agents or tools. Labels like "root cause", "observation", and "evidence" describe how you organize your reasoning — they are not words to drop into the text as if they explain themselves. Describe what actually happened in plain, specific terms rather than naming the abstract category it falls into. Simplifying the language must not mean dropping specifics — keep every timestamp, tool call, count, and concrete detail the finding already requires; say the same true, specific thing in plain words, not a vaguer version of it.\n`,
  );
  lines.push(
    `Write one short observation per finding — specific enough that the user can immediately decide whether to add it as feedback. Group by agent. Each observation should name the instruction that was not followed, describe what actually happened, and state whether it mattered.\n`,
  );
  lines.push(
    `Prefer the smallest number of high-confidence findings that materially matter. Do not report multiple findings for the same underlying root cause unless they require materially different fixes — when several observations are manifestations of the same definition-level problem, consolidate them into one finding and cite the strongest evidence.\n`,
  );
  lines.push(`If no meaningful deviations were found, say so directly.\n`);
  lines.push(
    `Do not make any changes to files. This is a read-only analysis report — findings and recommendations are for the user to review and act on, not for you to apply.\n`,
  );
  lines.push(
    `Every entry across \`executionFindings\`, \`outcomeFindings\`, and \`enhancementOpportunities\` needs the same agent-attribution judgment: does it trace to one specific agent's run, or does it span multiple agents / the orchestration as a whole? This is about attribution, not where the eventual fix lives — an item whose fix touches a shared skill or agent definition file is still agent-scoped if the observation describes one named agent's run. On \`executionFindings\`, the \`category\` field (prompt/agent_type/workflow/permissions/cost/skill_design) says what kind of fix is needed and is independent of this — \`category: "skill_design"\` does NOT by itself mean omit \`agentId\`.\n`,
  );
  lines.push(
    `- Test: does the observation name one specific agent (by its role in the tree above, e.g. "the gtc-zephyr-creation agent" or "the Orchestrator") whose actual behavior during this run is what's being described? If yes, set \`agentId\` even if the fix is to edit a definition file other runs also use.\n`,
  );
  lines.push(
    `- When agent-scoped, set \`agentId\` to the exact \`id: ...\` value printed for that agent in the tree above — copy it character-for-character, in full; never shorten, abbreviate, paraphrase, or invent it. If you're not certain of the exact id, omit \`agentId\` rather than guess, since a wrong id is worse than none. An \`agentId\` requires \`feedbackText\` and \`feedbackCategory\` too — \`feedbackText\` is a concise, ready-to-paste reviewer note in the way a reviewer would phrase it by hand, not a concatenation of the other fields, and \`feedbackCategory\` is the single closest match from: missing_context, incorrect_assumption, hallucinated_conclusion, weak_validation, missing_edge_case, missing_artifact, missing_code_exploration, missing_test_coverage, workflow_improvement, agent_definition_gap, skill_definition_gap, tool_misuse, inefficient_execution, prompt_ambiguity, other.\n`,
  );
  lines.push(
    `- Only omit \`agentId\` (and \`feedbackText\`/\`feedbackCategory\`) when the item genuinely has no single agent to point to — it spans multiple agents' interactions or describes the architecture as a whole. Do not omit them merely because the fix touches a definition file.\n`,
  );
  lines.push(`End with:\n`);
  lines.push('```json');
  lines.push(
    `{"executionFindings": [{"severity": "high|medium|low", "title": "...", "category": "prompt|agent_type|workflow|permissions|cost|skill_design", "agentId": "set only if attributable to one agent", "observation": "...", "rootCause": "...", "evidence": ["..."], "confidence": "high|medium|low", "recommendation": "...", "feedbackText": "required if agentId is set, otherwise omit", "feedbackCategory": "required if agentId is set, otherwise omit — one of the categories listed above"}], "outcomeFindings": [{"agentId": "set only if attributable to one agent", "title": "...", "whatWasExpected": "what the task needed to accomplish, grounded in evidence the agent itself had", "whatWasProduced": "the deliverable's own content — quote or closely describe the actual artifact/message/record, not the tool calls that created it", "gap": "the specific, evidenced shortfall between the two", "evidence": ["..."], "confidence": "high|medium|low", "feedbackText": "required if agentId is set, otherwise omit", "feedbackCategory": "required if agentId is set, otherwise omit — one of the categories listed above"}], "enhancementOpportunities": [{"agentId": "set only if attributable to one agent", "title": "...", "currentInstruction": "the exact instruction, workflow step, or responsibility that's missing or insufficient — quote it verbatim when practical, otherwise closely paraphrase", "observation": "what this session's transcript shows that the current instruction misses, and how this differs from any finding/outcome gap already reported for this agent", "suggestedEnhancement": "the specific, generalizable addition or change to the definition", "expectedBenefit": "why this session's evidence suggests it would produce a better result", "evidence": ["..."], "confidence": "high|medium|low", "feedbackText": "required if agentId is set, otherwise omit", "feedbackCategory": "required if agentId is set, otherwise omit — one of the categories listed above"}]}`,
  );
  lines.push(
    `\`evidence\` is a list of the specific, citable data points behind the finding — a definition instruction, a JSONL tool call or timestamp, a duration or count — not a single sentence restating the observation.`,
  );
  lines.push('```');

  return lines.join('\n');
}

export function updateExecutionAnalysisCycle(
  cycleId: string,
  updates: {
    status?: string;
    analysisResponse?: string | null;
    executionFindings?: ExecutionFinding[] | null;
    outcomeFindings?:
      import('@/types/analytics').ExecutionOutcomeFinding[] | null;
    enhancementOpportunities?:
      import('@/types/analytics').ExecutionEnhancementOpportunity[] | null;
    streamEntries?: StreamEntry[] | null;
    model?: string | null;
    cliSessionId?: string | null;
  },
  sourceId?: string,
): void {
  const db = getDatabase(sourceId);
  const sets: string[] = [];
  const values: unknown[] = [];

  if (updates.status !== undefined) {
    sets.push('status = ?');
    values.push(updates.status);
    if (
      updates.status === 'completed' ||
      updates.status === 'failed' ||
      updates.status === 'cancelled'
    ) {
      sets.push('completed_at = ?');
      values.push(Date.now());
    }
  }
  if (updates.analysisResponse !== undefined) {
    sets.push('analysis_response = ?');
    values.push(updates.analysisResponse);
  }
  if (updates.executionFindings !== undefined) {
    sets.push('execution_findings = ?');
    values.push(
      updates.executionFindings
        ? JSON.stringify(updates.executionFindings)
        : null,
    );
  }
  if (updates.outcomeFindings !== undefined) {
    sets.push('outcome_findings = ?');
    values.push(
      updates.outcomeFindings ? JSON.stringify(updates.outcomeFindings) : null,
    );
  }
  if (updates.enhancementOpportunities !== undefined) {
    sets.push('enhancement_opportunities = ?');
    values.push(
      updates.enhancementOpportunities
        ? JSON.stringify(updates.enhancementOpportunities)
        : null,
    );
  }
  if (updates.streamEntries !== undefined) {
    sets.push('stream_entries = ?');
    values.push(
      updates.streamEntries ? JSON.stringify(updates.streamEntries) : null,
    );
  }
  if (updates.model !== undefined) {
    sets.push('model = ?');
    values.push(updates.model);
  }
  if (updates.cliSessionId !== undefined) {
    sets.push('cli_session_id = ?');
    values.push(updates.cliSessionId);
  }

  if (sets.length === 0) return;
  values.push(cycleId);
  db.prepare(
    `UPDATE execution_analysis_cycles SET ${sets.join(', ')} WHERE id = ?`,
  ).run(...values);
}

export async function runExecutionAnalysis(
  cycleId: string,
  sessionId: string,
  prompt: string,
  cwd?: string,
  externalSkillDirs: string[] = [],
  sourceId?: string,
  model?: string,
): Promise<void> {
  const resolvedModel = sanitizeClaudeCliModel(model);
  const broadcast = createCycleBroadcaster({ sessionId, cycleId });
  const log = createStreamLogger('ea');

  try {
    broadcast('execution_analysis_started', {});
    updateExecutionAnalysisCycle(cycleId, { status: 'analyzing' }, sourceId);

    log.push({
      kind: 'system',
      text: `Starting execution analysis for session ${sessionId.slice(0, 12)}...`,
    });

    function handleStreamEvent(event: Record<string, unknown>) {
      broadcast('execution_analysis_stream_event', { event });
      const resolvedActualModel = extractResolvedModel(event);
      const cliSessionId = extractCliSessionId(event);
      if (resolvedActualModel || cliSessionId) {
        updateExecutionAnalysisCycle(
          cycleId,
          { model: resolvedActualModel, cliSessionId },
          sourceId,
        );
      }
      for (const entry of translateStreamEvent(event)) log.push(entry);
    }

    // No timeoutMs: duration scales with agent count and response depth
    // rather than a fixed budget. The stop button (cancelJob, wired through
    // `jobId` below) is the user's control for ending a run early.
    const {
      exitCode,
      stderr,
      fullText: responseText,
      cancelled,
    } = await runClaudeCliOneShot({
      prompt,
      cwd,
      model: resolvedModel,
      permission: { mode: 'skipPermissions' },
      externalDirs: externalSkillDirs,
      wslDistro: getWslDistro(sourceId),
      onEvent: handleStreamEvent,
      jobId: cycleId,
    });

    if (cancelled) {
      log.push({ kind: 'system', text: 'Analysis stopped by user.' });
      updateExecutionAnalysisCycle(
        cycleId,
        {
          status: 'cancelled',
          analysisResponse: responseText || null,
          streamEntries: log.entries.length > 0 ? log.entries : null,
        },
        sourceId,
      );
      broadcast('execution_analysis_failed', {
        error: 'Stopped by user',
        cancelled: true,
      });
      return;
    }

    // Salvages a partial executionFindings block if the model had already
    // written one before being cut off — a non-zero exit means the run
    // didn't finish cleanly, but any usable findings it did produce
    // shouldn't be thrown away.
    const salvaged = extractJsonFence(responseText);
    const salvagedFindings =
      salvaged && Array.isArray(salvaged.executionFindings)
        ? (salvaged.executionFindings as ExecutionFinding[])
        : null;

    if (exitCode !== 0) {
      const errorDetail =
        stderr.trim() || `Process exited with code ${exitCode}`;
      log.push({
        kind: 'system',
        text: `Analysis process failed (exit code ${exitCode}): ${errorDetail.slice(0, 500)}`,
      });
      if (salvagedFindings) {
        log.push({
          kind: 'system',
          text: `Salvaged ${salvagedFindings.length} finding(s) from the partial response before the failure.`,
        });
      }
      updateExecutionAnalysisCycle(
        cycleId,
        {
          status: 'failed',
          analysisResponse: responseText || null,
          executionFindings: salvagedFindings,
          streamEntries: log.entries.length > 0 ? log.entries : null,
        },
        sourceId,
      );
      broadcast('execution_analysis_failed', {
        error: errorDetail.slice(0, 300),
      });
      return;
    }

    const fullResponse = responseText;

    if (!fullResponse.trim()) {
      const hint = stderr.trim()
        ? `stderr: ${stderr.trim().slice(0, 300)}`
        : 'No output received from Claude';
      log.push({
        kind: 'system',
        text: `Analysis produced no output. ${hint}`,
      });
      updateExecutionAnalysisCycle(
        cycleId,
        {
          status: 'failed',
          streamEntries: log.entries.length > 0 ? log.entries : null,
        },
        sourceId,
      );
      broadcast('execution_analysis_failed', {
        error: 'Analysis produced no output',
      });
      return;
    }

    let executionFindings: ExecutionFinding[] | null = null;
    const parsed = extractJsonFence(fullResponse);
    if (parsed && Array.isArray(parsed.executionFindings)) {
      executionFindings = parsed.executionFindings as ExecutionFinding[];
    }
    let outcomeFindings:
      import('@/types/analytics').ExecutionOutcomeFinding[] | null = null;
    if (parsed && Array.isArray(parsed.outcomeFindings)) {
      outcomeFindings =
        parsed.outcomeFindings as import('@/types/analytics').ExecutionOutcomeFinding[];
    }
    let enhancementOpportunities:
      import('@/types/analytics').ExecutionEnhancementOpportunity[] | null =
      null;
    if (parsed && Array.isArray(parsed.enhancementOpportunities)) {
      enhancementOpportunities =
        parsed.enhancementOpportunities as import('@/types/analytics').ExecutionEnhancementOpportunity[];
    }

    // The model is asked to copy an agent id verbatim from the prompt, but
    // free-form generation can still shorten or invent one. An id that
    // matches no real agent can never be resolved back to a name in the UI,
    // so strip the attribution rather than carry a dead id forward — the
    // finding still shows, just without the (broken) add-as-feedback action.
    if (executionFindings || outcomeFindings || enhancementOpportunities) {
      const realAgentIds = new Set(
        (
          getDatabase(sourceId)
            .prepare('SELECT id FROM agents WHERE session_id = ?')
            .all(sessionId) as { id: string }[]
        ).map((r) => r.id),
      );
      let droppedCount = 0;
      for (const rec of executionFindings ?? []) {
        if (rec.agentId && !realAgentIds.has(rec.agentId)) {
          droppedCount++;
          delete rec.agentId;
          delete rec.feedbackText;
          delete rec.feedbackCategory;
        }
      }
      for (const finding of outcomeFindings ?? []) {
        if (finding.agentId && !realAgentIds.has(finding.agentId)) {
          droppedCount++;
          delete finding.agentId;
          delete finding.feedbackText;
          delete finding.feedbackCategory;
        }
      }
      for (const opp of enhancementOpportunities ?? []) {
        if (opp.agentId && !realAgentIds.has(opp.agentId)) {
          droppedCount++;
          delete opp.agentId;
          delete opp.feedbackText;
          delete opp.feedbackCategory;
        }
      }
      if (droppedCount > 0) {
        log.push({
          kind: 'system',
          text: `Dropped agent attribution on ${droppedCount} item(s) — the model's agentId didn't match any agent in this session.`,
        });
      }
    }

    log.push({
      kind: 'system',
      text: `Analysis completed. ${executionFindings?.length ?? 0} execution findings, ${outcomeFindings?.length ?? 0} outcome findings, ${enhancementOpportunities?.length ?? 0} enhancement opportunities generated.`,
    });

    updateExecutionAnalysisCycle(
      cycleId,
      {
        status: 'completed',
        analysisResponse: fullResponse,
        executionFindings,
        outcomeFindings,
        enhancementOpportunities,
        streamEntries: log.entries.length > 0 ? log.entries : null,
      },
      sourceId,
    );

    broadcast('execution_analysis_complete', { status: 'completed' });
  } catch (err) {
    log.push({ kind: 'system', text: `Analysis failed: ${String(err)}` });

    try {
      updateExecutionAnalysisCycle(
        cycleId,
        {
          status: 'failed',
          streamEntries: log.entries.length > 0 ? log.entries : null,
        },
        sourceId,
      );
    } catch {
      try {
        getDatabase(sourceId)
          .prepare(
            'UPDATE execution_analysis_cycles SET status = ?, completed_at = ? WHERE id = ?',
          )
          .run('failed', Date.now(), cycleId);
      } catch {
        /* best effort */
      }
    }
    broadcast('execution_analysis_failed', { error: String(err) });
  }
}
