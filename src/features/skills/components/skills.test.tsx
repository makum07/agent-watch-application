import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSocket } from '@/testing/fake-socket';
import { buildSkill, db } from '@/testing/mocks/db';
import { http, HttpResponse } from 'msw';
import { server } from '@/testing/mocks/server';
import {
  act,
  fireEvent,
  renderApp,
  screen,
  waitFor,
  within,
} from '@/testing/test-utils';
import type { SkillAnalysisCycle } from '@/types/skills';
import { useSkillAnalysisRunStore } from '../stores/skill-analysis-run-store';
import { AnalysisHistory } from './analysis-history';
import { SkillDetail } from './skill-detail';
import { SkillsDashboard } from './skills-dashboard';

const initialRunState = useSkillAnalysisRunStore.getState();

beforeEach(() => {
  vi.stubGlobal('WebSocket', FakeSocket);
  FakeSocket.reset();
  useSkillAnalysisRunStore.setState(initialRunState, true);
  db.skills = [
    buildSkill(),
    buildSkill({
      id: 'skill-2',
      name: 'deploy',
      project: '/home/dev/projects/infra',
      totalExecutions: 9,
    }),
  ];
});
afterEach(() => vi.unstubAllGlobals());

function pushEvent(event: Record<string, unknown>) {
  act(() => FakeSocket.broadcast(event));
}

describe('skills dashboard', () => {
  it('lists skills most used first and narrows them to a project', async () => {
    const { user } = renderApp(
      <SkillsDashboard sourceSwitcher={null} search={null} />,
    );

    const names = await screen.findAllByText(/^\/(code-review|deploy)$/);
    expect(names.map((n) => n.textContent)).toEqual([
      '/deploy',
      '/code-review',
    ]);

    await user.click(screen.getByRole('button', { name: /infra/ }));
    expect(screen.queryByText('/code-review')).not.toBeInTheDocument();
    // A project's shared documents appear once it is picked.
    expect(await screen.findByText('Project Documents')).toBeInTheDocument();
  });

  it('syncs the registry and reloads the list', async () => {
    const { user } = renderApp(
      <SkillsDashboard sourceSwitcher={null} search={null} />,
    );
    await screen.findByText('/deploy');
    db.skills.push(buildSkill({ id: 'skill-3', name: 'triage' }));

    await user.click(screen.getByRole('button', { name: 'Sync' }));
    expect(await screen.findByText('/triage')).toBeInTheDocument();
  });

  it('shows why the skills could not load', async () => {
    server.use(
      http.get('*/api/v2/skills', () =>
        HttpResponse.json({ error: 'database is locked' }, { status: 500 }),
      ),
    );
    renderApp(<SkillsDashboard sourceSwitcher={null} search={null} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'database is locked',
    );
  });
});

describe('skill detail', () => {
  it('saves self-healing settings', async () => {
    const { user } = renderApp(<SkillDetail skillId="skill-1" search={null} />);

    await user.click(
      await screen.findByRole('switch', { name: 'Self-healing' }),
    );
    await user.click(screen.getByRole('radio', { name: /Analysis \+ Fix/ }));
    await user.click(
      screen.getByRole('button', { name: /Save Configuration/ }),
    );

    await waitFor(() =>
      expect(db.skills[0]).toMatchObject({
        selfHealingEnabled: true,
        selfHealingMode: 'analysis_and_fix',
        selfHealingThreshold: 5,
      }),
    );
    // The refetched settings reset the form, so there is nothing left to save.
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /Save Configuration/ }),
      ).not.toBeInTheDocument(),
    );
  });

  it('uploads, views and removes a skill document, and shows upload errors', async () => {
    const { user } = renderApp(<SkillDetail skillId="skill-1" search={null} />);
    const skillDocs = (await screen.findByText('Skill Documents')).closest(
      'div.rounded-lg',
    ) as HTMLElement;
    const input = within(skillDocs).getByLabelText('Document file');

    await user.upload(
      input,
      new File(['Always run the linter'], 'rules.md', {
        type: 'text/markdown',
      }),
    );
    await user.click(await within(skillDocs).findByText('rules.md'));
    expect(
      await screen.findByText('Always run the linter'),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(within(skillDocs).getByTitle('Remove'));
    await waitFor(() =>
      expect(within(skillDocs).queryByText('rules.md')).not.toBeInTheDocument(),
    );

    // The picker only offers supported types; a dropped-in file can still be anything.
    fireEvent.change(input, {
      target: {
        files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })],
      },
    });
    expect(
      await within(skillDocs).findByText(/Unsupported file type: notes.pdf/),
    ).toBeInTheDocument();
  });

  it('shows an error for a skill that does not exist', async () => {
    renderApp(<SkillDetail skillId="missing" search={null} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Skill not found',
    );
  });
});

describe('skill analysis', () => {
  it('runs an analysis, streams its progress and reloads when it completes', async () => {
    const { user } = renderApp(<AnalysisHistory skillId="skill-1" />);

    await user.click(
      await screen.findByRole('button', { name: /Quick Analysis/ }),
    );
    expect(await screen.findByText('#1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyzing/ })).toBeDisabled();
    expect(db.skillAnalysisRequests[0]).toMatchObject({
      model: expect.any(String),
    });

    const cycleId = db.skillAnalysisCycles[0].id;
    pushEvent({
      type: 'skill_analysis_stream_event',
      skillId: 'skill-1',
      cycleId,
      event: {
        type: 'system',
        subtype: 'init',
        model: 'claude-sonnet-5',
        session_id: 'cli-1',
      },
    });
    pushEvent({
      type: 'skill_analysis_stream_event',
      skillId: 'skill-1',
      cycleId,
      event: {
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Reading SKILL.md' }] },
      },
    });
    // Another skill's run is not this one's.
    pushEvent({
      type: 'skill_analysis_stream_event',
      skillId: 'skill-2',
      cycleId: 'other',
      event: {
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Elsewhere' }] },
      },
    });

    expect(await screen.findByText(/Reading SKILL.md/)).toBeInTheDocument();
    expect(screen.queryByText(/Elsewhere/)).not.toBeInTheDocument();
    expect(
      screen.getAllByTitle('Model the CLI actually ran with')[0],
    ).toHaveTextContent('claude-sonnet-5');

    db.skillAnalysisCycles[0] = {
      ...db.skillAnalysisCycles[0],
      status: 'completed',
      analysisResponse: 'The skill skips its checklist.',
    };
    pushEvent({ type: 'skill_analysis_complete', skillId: 'skill-1', cycleId });

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Quick Analysis/ }),
      ).toBeEnabled(),
    );
  });

  it('shows why a run failed, but not a stop the user asked for', async () => {
    const { user } = renderApp(<AnalysisHistory skillId="skill-1" />);
    await user.click(
      await screen.findByRole('button', { name: /Quick Analysis/ }),
    );
    await screen.findByText('#1');
    const cycleId = db.skillAnalysisCycles[0].id;

    db.skillAnalysisCycles[0].status = 'failed';
    pushEvent({
      type: 'skill_analysis_failed',
      skillId: 'skill-1',
      cycleId,
      error: 'claude exited with code 1',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'claude exited with code 1',
    );

    await user.click(screen.getByRole('button', { name: 'Dismiss error' }));
    await user.click(screen.getByRole('button', { name: /Quick Analysis/ }));
    await waitFor(() => expect(db.skillAnalysisCycles).toHaveLength(2));
    db.skillAnalysisCycles[0].status = 'cancelled';
    pushEvent({
      type: 'skill_analysis_failed',
      skillId: 'skill-1',
      cycleId: db.skillAnalysisCycles[0].id,
      error: 'Stopped by user',
      cancelled: true,
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /Quick Analysis/ }),
      ).toBeEnabled(),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('previews the prompt and runs an edited version of it', async () => {
    const { user } = renderApp(<AnalysisHistory skillId="skill-1" />);

    await user.click(
      await screen.findByRole('button', { name: /Preview Prompt/ }),
    );
    expect(
      await screen.findByText('Analyse skill skill-1'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.type(screen.getByRole('textbox'), ' Focus on step 3');
    await user.click(screen.getByRole('button', { name: /Run Analysis/ }));

    await waitFor(() =>
      expect(db.skillAnalysisRequests[0]).toMatchObject({
        customPrompt: '# Analyse skill skill-1 Focus on step 3',
      }),
    );
  });

  it('approves a fix and deletes a cycle', async () => {
    const reviewed: SkillAnalysisCycle = {
      id: 'c-review',
      skillId: 'skill-1',
      cycleNumber: 1,
      triggerType: 'manual',
      sessionsAnalyzed: [],
      feedbackAnalyzed: [],
      analysisPrompt: 'Analyse',
      analysisResponse: 'Needs a checklist',
      fixPrompt: 'Add a checklist to SKILL.md',
      recommendations: null,
      currentStatus: 'Works, but skips steps',
      growthOpportunities: null,
      phaseGrowthOpportunities: null,
      status: 'awaiting_review',
      createdAt: '2026-01-03T00:00:00.000Z',
      completedAt: '2026-01-03T00:05:00.000Z',
      streamEntries: null,
      model: null,
      cliSessionId: null,
    };
    db.skillAnalysisCycles = [reviewed];
    const { user } = renderApp(<AnalysisHistory skillId="skill-1" />);

    await user.click(
      await screen.findByRole('button', { name: /Approve & Apply/ }),
    );
    await waitFor(() =>
      expect(db.skillAnalysisCycles[0].status).toBe('applying'),
    );

    await user.click(screen.getByTitle('Delete cycle'));
    await waitFor(() => expect(db.skillAnalysisCycles).toHaveLength(0));
    expect(
      await screen.findByText('No analysis cycles yet'),
    ).toBeInTheDocument();
  });
});
