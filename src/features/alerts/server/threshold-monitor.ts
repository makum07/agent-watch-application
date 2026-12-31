import fs from 'fs';
import path from 'path';
import { getSources } from '@/lib/sources';
import { getWsServer } from '@/lib/websocket/ws-server';
import { getPreference } from '@/lib/services/preferences';
import { computeCostFromJsonl } from '@/lib/session-cost';
import { fmtCost, fmtDuration, fmtTokens, stripTags } from '../utils/format';
import {
  markNotifiedInTeams,
  recordBreach,
  resolveEndedSessionAlerts,
  sessionsOwnedByOthers,
  type Breach,
} from './alert-store';
import { env } from '@/config/env';
import { getLocalUserId } from '@/lib/auth/local-user';

const ACTIVE_WINDOW_MS = 6 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = env.ALERT_CHECK_INTERVAL_MS;

async function getThresholds(userId: string) {
  const costThreshold = await getPreference(userId, 'alertCostThreshold');
  const durationHours = await getPreference(
    userId,
    'alertDurationThresholdHours',
  );
  return { costThreshold, durationThresholdMs: durationHours * 3_600_000 };
}

let intervalHandle: ReturnType<typeof setInterval> | null = null;
// A check reads every active session's JSONL; when that takes longer than
// the interval, the next tick is skipped instead of running alongside it.
let checking = false;

export async function startThresholdMonitor() {
  if (intervalHandle) return;

  // The thresholds are the local user's preferences; with nobody signed in
  // yet, there is nothing to check until someone does.
  const userId = getLocalUserId();
  const parts: string[] = [];
  if (userId) {
    const { costThreshold, durationThresholdMs } = await getThresholds(userId);
    parts.push(`cost: $${costThreshold}`);
    if (durationThresholdMs > 0)
      parts.push(`duration: ${durationThresholdMs / 3_600_000}h`);
    else parts.push('duration: disabled');
  } else {
    parts.push('waiting for the first sign-in');
  }
  parts.push(`interval: ${CHECK_INTERVAL_MS / 1000}s`);
  console.log(`> Threshold monitor started (${parts.join(', ')})`);

  setTimeout(() => void checkThresholds(), 5_000);
  intervalHandle = setInterval(() => void checkThresholds(), CHECK_INTERVAL_MS);
}

export function stopThresholdMonitor() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

interface BreachingSession {
  sessionId: string;
  source: string;
  project: string;
  title: string;
  thresholdType: 'cost' | 'duration';
  thresholdValue: number;
  actualValue: number;
  cost: number;
  tokens: number;
  durationMs: number;
}

async function checkThresholds() {
  if (checking) return;
  // Alerts belong to this machine's user (ADR-0008, ADR-0009); until someone
  // has signed in here, there is nobody to file them for.
  const userId = getLocalUserId();
  if (!userId) return;
  checking = true;
  try {
    const { costThreshold, durationThresholdMs } = await getThresholds(userId);
    if (costThreshold <= 0 && durationThresholdMs <= 0) return;

    const sources = getSources();
    const now = Date.now();
    const activeSessionIds = new Set<string>();
    const breaches: Breach[] = [];

    for (const source of sources) {
      const projectsDir = path.join(source.path, 'projects');
      if (!fs.existsSync(projectsDir)) continue;

      let projectDirs: string[];
      try {
        projectDirs = fs.readdirSync(projectsDir);
      } catch {
        continue;
      }

      for (const proj of projectDirs) {
        const projPath = path.join(projectsDir, proj);
        let files: string[];
        try {
          files = fs.readdirSync(projPath).filter((f) => f.endsWith('.jsonl'));
        } catch {
          continue;
        }

        for (const file of files) {
          const filePath = path.join(projPath, file);
          let stat: fs.Stats;
          try {
            stat = fs.statSync(filePath);
          } catch {
            continue;
          }

          if (now - stat.mtimeMs > ACTIVE_WINDOW_MS) continue;

          const sessionId = file.replace('.jsonl', '');
          const result = computeCostFromJsonl(filePath);

          if (!result.isActive) continue;
          activeSessionIds.add(sessionId);

          const projectName = proj.replace(/^-/, '').replace(/-/g, '/');
          const displayName =
            projectName.split('/').filter(Boolean).pop() ?? proj;
          const session = {
            sessionId,
            source: source.label,
            project: displayName,
            title: result.title || displayName,
            sessionCost: result.cost,
            sessionTokens: result.tokens,
            sessionDurationMs: result.durationMs,
          };

          if (costThreshold > 0 && result.cost >= costThreshold) {
            breaches.push({
              ...session,
              thresholdType: 'cost',
              thresholdValue: costThreshold,
              actualValue: result.cost,
            });
          }
          if (
            durationThresholdMs > 0 &&
            result.durationMs >= durationThresholdMs
          ) {
            breaches.push({
              ...session,
              thresholdType: 'duration',
              thresholdValue: durationThresholdMs,
              actualValue: result.durationMs,
            });
          }
        }
      }
    }

    // A session another user on this machine indexed is theirs, not the
    // local user's: leave it alone.
    const othersSessions = await sessionsOwnedByOthers(
      userId,
      breaches.map((b) => b.sessionId),
    );

    const wss = getWsServer();
    const toNotify: BreachingSession[] = [];
    for (const breach of breaches) {
      if (othersSessions.has(breach.sessionId)) continue;
      const result = await recordBreach(userId, breach);
      // A dismissed alert stays quiet in Teams too, until the session ends.
      if (result.outcome === 'dismissed') continue;
      wss?.sendToUser(userId, {
        type:
          result.outcome === 'created'
            ? 'threshold_alert_created'
            : 'threshold_alert_updated',
        alert: result.alert,
      });
      toNotify.push({
        sessionId: breach.sessionId,
        source: breach.source,
        project: breach.project,
        title: breach.title,
        thresholdType: breach.thresholdType,
        thresholdValue: breach.thresholdValue,
        actualValue: breach.actualValue,
        cost: breach.sessionCost,
        tokens: breach.sessionTokens,
        durationMs: breach.sessionDurationMs,
      });
    }

    for (const alert of await resolveEndedSessionAlerts(userId, [
      ...activeSessionIds,
    ])) {
      wss?.sendToUser(userId, { type: 'threshold_alert_updated', alert });
    }

    if (toNotify.length > 0) {
      await sendConsolidatedTeamsNotification(
        userId,
        toNotify,
        costThreshold,
        durationThresholdMs,
      );
    }
  } catch (err) {
    console.error('Threshold monitor error:', err);
  } finally {
    checking = false;
  }
}

function fmtTime(d: Date) {
  return (
    d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }) + ' UTC'
  );
}
function fmtDate(d: Date) {
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

async function sendConsolidatedTeamsNotification(
  userId: string,
  sessions: BreachingSession[],
  costThreshold: number,
  durationThresholdMs: number,
) {
  const webhook = await getPreference(userId, 'teamsWebhookUrl');
  if (!webhook) return;

  const publicUrl = env.AGENTWATCH_PUBLIC_URL || `http://localhost:${env.PORT}`;
  const now = new Date();
  const checkedAt = `${fmtDate(now)}  ${fmtTime(now)}`;
  const totalCost = sessions.reduce((s, x) => s + x.cost, 0);

  const thresholdParts: string[] = [];
  if (costThreshold > 0) thresholdParts.push(`cost $${costThreshold}`);
  if (durationThresholdMs > 0)
    thresholdParts.push(`duration ${durationThresholdMs / 3_600_000}h`);
  const thresholdText = thresholdParts.join(', ');

  const uniqueSessions = new Map<string, BreachingSession>();
  for (const s of sessions) {
    const existing = uniqueSessions.get(s.sessionId);
    if (!existing || s.cost > existing.cost) {
      uniqueSessions.set(s.sessionId, s);
    }
  }
  const deduped = Array.from(uniqueSessions.values());

  const cardBody: Record<string, unknown>[] = [
    {
      type: 'TextBlock',
      text: '🔴  Active Sessions Alert',
      weight: 'Bolder',
      size: 'Large',
      wrap: false,
    },
    {
      type: 'TextBlock',
      text: `Checked at ${checkedAt}  ·  threshold ${thresholdText}`,
      size: 'Small',
      isSubtle: true,
      spacing: 'None',
      wrap: false,
    },
    {
      type: 'Container',
      spacing: 'Medium',
      style: 'emphasis',
      items: [
        {
          type: 'ColumnSet',
          columns: [
            {
              type: 'Column',
              width: 'stretch',
              items: [
                {
                  type: 'TextBlock',
                  text: fmtCost(totalCost),
                  weight: 'Bolder',
                  size: 'ExtraLarge',
                  wrap: false,
                },
                {
                  type: 'TextBlock',
                  text: 'total cost',
                  size: 'Small',
                  isSubtle: true,
                  spacing: 'None',
                  wrap: false,
                },
              ],
            },
            {
              type: 'Column',
              width: 'stretch',
              items: [
                {
                  type: 'TextBlock',
                  text: String(deduped.length),
                  weight: 'Bolder',
                  size: 'ExtraLarge',
                  wrap: false,
                },
                {
                  type: 'TextBlock',
                  text:
                    deduped.length === 1 ? 'active session' : 'active sessions',
                  size: 'Small',
                  isSubtle: true,
                  spacing: 'None',
                  wrap: false,
                },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'TextBlock',
      text: '─────────────────────',
      isSubtle: true,
      spacing: 'Medium',
      wrap: false,
    },
    {
      type: 'TextBlock',
      text: 'Running sessions',
      weight: 'Bolder',
      size: 'Medium',
      spacing: 'None',
      wrap: false,
    },
  ];

  for (const s of deduped) {
    const title = stripTags(s.title) || s.project;
    const trunc = title.length > 55 ? title.slice(0, 52) + '…' : title;
    const meta = `${fmtCost(s.cost)}  ·  ${fmtTokens(s.tokens)} tokens  ·  ${fmtDuration(s.durationMs)}  ·  ${s.source}`;
    const sessionUrl = `${publicUrl}/session/${s.sessionId}/workspace`;

    cardBody.push({
      type: 'Container',
      spacing: 'Small',
      selectAction: { type: 'Action.OpenUrl', url: sessionUrl },
      style: 'emphasis',
      items: [
        {
          type: 'TextBlock',
          text: `🔗 ${trunc}`,
          weight: 'Bolder',
          size: 'Small',
          wrap: false,
          color: 'Accent',
        },
        {
          type: 'TextBlock',
          text: meta,
          size: 'Small',
          isSubtle: true,
          spacing: 'None',
          wrap: true,
        },
      ],
    });
  }

  const payload = {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.4',
    body: cardBody,
    actions: [
      {
        type: 'Action.OpenUrl',
        title: '📊 Open AgentWatch Alerts',
        url: `${publicUrl}/alerts`,
      },
    ],
  };

  try {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      await markNotifiedInTeams(
        userId,
        sessions.map((s) => s.sessionId),
      );
      console.log(
        `> Teams alert sent — ${deduped.length} session(s), total ${fmtCost(totalCost)}`,
      );
    } else {
      console.error(
        `Teams alert notification failed ${res.status}: ${await res.text()}`,
      );
    }
  } catch (err) {
    console.error('Teams alert notification error:', err);
  }
}
