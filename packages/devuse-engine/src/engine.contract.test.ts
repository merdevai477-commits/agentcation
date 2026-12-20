import { describe, expect, it, vi } from 'vitest';
import {
  createDevuseEngine,
  VLM_UNAVAILABLE_MESSAGE,
  type EngineEvent,
} from './engine';
import type { PipelineRunResult } from './commandPipeline';

function makeBaseResult(overrides: Partial<PipelineRunResult> = {}): PipelineRunResult {
  return {
    handled: true,
    ok: true,
    summary: 'Opened Notepad.',
    parsed: {
      intent: 'open_app',
      raw: 'افتح المفكرة',
      confidence: 1,
      slots: { app: 'notepad' },
    },
    plan: {
      id: 'plan-1',
      rawText: 'افتح المفكرة',
      tasks: [{ id: 't1', tool: 'open_app', label: 'Open Notepad', args: { query: 'notepad' } }],
    },
    taskResults: [],
    telemetry: {
      rawText: 'افتح المفكرة',
      intent: 'open_app',
      t_parse: 1,
      t_arming: 0,
      t_plan: 1,
      t_resolve: 1,
      t_launch: 1,
      t_verify: 1,
      t_foreground: 1,
      t_total: 6,
      route: 'index',
      attempt: 1,
      confidence: 1,
      llmCalled: false,
      vlmCalled: false,
      ok: true,
    },
    ...overrides,
  };
}

async function collect(iter: AsyncIterable<EngineEvent>): Promise<EngineEvent[]> {
  const out: EngineEvent[] = [];
  for await (const ev of iter) {
    out.push(ev);
  }
  return out;
}

describe('DevuseEngine contract', () => {
  it('emits arming, plan, step events, and result for a normal command', async () => {
    const engine = createDevuseEngine(
      {
        settings: {
          getSettings: () => ({ armingDelayMs: 50, allowedProjectDirs: [] }),
        },
      },
      async (_text, opts) => {
        const res = makeBaseResult();
        opts?.onPlanPreview?.(res.plan!);
        opts?.onEvent?.({
          type: 'step_started',
          taskId: 't1',
          label: 'Open Notepad',
          stepIndex: 0,
          totalSteps: 1,
          attempt: 1,
          maxAttempts: 2,
          elapsedMs: 0,
        });
        opts?.onEvent?.({
          type: 'step_done',
          taskId: 't1',
          label: 'Open Notepad',
          stepIndex: 0,
          totalSteps: 1,
          attempt: 1,
          maxAttempts: 2,
          elapsedMs: 12,
          strategy: 'exe_spawn',
          ok: true,
        });
        return res;
      },
    );

    const events = await collect(
      engine.submitCommand({ id: 'cmd-1', sessionId: 's-1', text: 'افتح المفكرة' }),
    );

    expect(events.some((e) => e.type === 'arming')).toBe(true);
    expect(events.some((e) => e.type === 'plan')).toBe(true);
    expect(events.some((e) => e.type === 'step_started')).toBe(true);
    expect(events.some((e) => e.type === 'step_done')).toBe(true);
    const last = events[events.length - 1];
    expect(last).toEqual({
      type: 'result',
      id: 'cmd-1',
      ok: true,
      summary: 'Opened Notepad.',
    });
  });

  it('rejects a second concurrent submitCommand while one is running', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });

    const engine = createDevuseEngine(
      {
        settings: {
          getSettings: () => ({ armingDelayMs: 0, allowedProjectDirs: [] }),
        },
      },
      async () => {
        await gate;
        return makeBaseResult();
      },
    );

    const firstPromise = collect(
      engine.submitCommand({ id: 'cmd-a', sessionId: 's-1', text: 'open notepad' }),
    );
    await new Promise((r) => setTimeout(r, 10));

    const secondEvents = await collect(
      engine.submitCommand({ id: 'cmd-b', sessionId: 's-1', text: 'open cursor' }),
    );

    expect(secondEvents).toEqual([
      {
        type: 'result',
        id: 'cmd-b',
        ok: false,
        summary: 'A command is already running. Stop it or wait for it to finish.',
      },
    ]);

    release();
    await firstPromise;
  });

  it('returns clear failed result when pipeline hands off to VLM', async () => {
    const engine = createDevuseEngine(
      {
        settings: {
          getSettings: () => ({ armingDelayMs: 0, allowedProjectDirs: [] }),
        },
      },
      async () =>
        makeBaseResult({
          handled: false,
          ok: false,
          handoffToVlm: true,
          summary: '',
        }),
    );

    const events = await collect(
      engine.submitCommand({ id: 'cmd-vlm', sessionId: 's-1', text: 'click the blue button' }),
    );

    expect(events[events.length - 1]).toEqual({
      type: 'result',
      id: 'cmd-vlm',
      ok: false,
      summary: VLM_UNAVAILABLE_MESSAGE,
    });
  });

  it('cancels cleanly during arming countdown when stop() is called', async () => {
    const runner = vi.fn(async () => makeBaseResult());
    const engine = createDevuseEngine(
      {
        settings: {
          getSettings: () => ({ armingDelayMs: 1500, allowedProjectDirs: [] }),
        },
      },
      runner,
    );

    const eventsPromise = collect(
      engine.submitCommand({ id: 'cmd-cancel', sessionId: 's-1', text: 'افتح كرسر' }),
    );

    await new Promise((r) => setTimeout(r, 40));
    engine.stop('cmd-cancel');

    const events = await eventsPromise;
    expect(runner).not.toHaveBeenCalled();
    expect(events.some((e) => e.type === 'arming')).toBe(true);
    expect(events[events.length - 1]).toMatchObject({
      type: 'result',
      id: 'cmd-cancel',
      ok: false,
    });
  });

  it('supports ambiguous question and answer() resolution', async () => {
    const engine = createDevuseEngine(
      {
        settings: {
          getSettings: () => ({ armingDelayMs: 0, allowedProjectDirs: [] }),
        },
      },
      async (text) => {
        if (text === 'open code') {
          return makeBaseResult({
            ok: false,
            ambiguousQuestion: 'Did you mean VS Code or Cursor?',
            taskResults: [
              {
                taskId: 't1',
                ok: false,
                attempts: 1,
                strategyUsed: 'none',
                route: 'index',
                elapsedMs: 5,
                detail: 'VS Code',
              },
            ],
          });
        }
        return makeBaseResult({ ok: true, summary: `Opened ${text}` });
      },
    );

    const iter = engine.submitCommand({ id: 'cmd-q', sessionId: 's-1', text: 'open code' });
    const received: EngineEvent[] = [];

    for await (const ev of iter) {
      received.push(ev);
      if (ev.type === 'question') {
        engine.answer('cmd-q', 'VS Code');
      }
    }

    expect(received.some((e) => e.type === 'question')).toBe(true);
    expect(received[received.length - 1]).toEqual({
      type: 'result',
      id: 'cmd-q',
      ok: true,
      summary: 'Opened VS Code',
    });
  });

  it('makes ZERO gateway calls for locally handled commands like "افتح كرسر"', async () => {
    const planSpy = vi.fn(async () => ({ ok: true as const, plan: { notACommand: true as const } }));
    const engine = createDevuseEngine(
      {
        settings: { getSettings: () => ({ armingDelayMs: 0, allowedProjectDirs: [] }) },
        model: { plan: planSpy },
        disableDirectProvider: true,
        disableDescribeScreen: true,
      },
      async () => makeBaseResult({ handled: true, ok: true, summary: 'Opened Cursor.' }),
    );

    const events = await collect(
      engine.submitCommand({ id: 'cmd-local', sessionId: 's-1', text: 'افتح كرسر' }),
    );

    expect(planSpy).not.toHaveBeenCalled();
    expect(events[events.length - 1]).toMatchObject({ ok: true, summary: 'Opened Cursor.' });
  });

  it('calls gateway with minimized payload only and blocks malicious plans', async () => {
    const capturedRequests: unknown[] = [];
    const engine = createDevuseEngine(
      {
        settings: {
          getSettings: () => ({
            armingDelayMs: 0,
            allowedProjectDirs: ['C:\\allowed\\repo'],
            language: 'ar',
          }),
        },
        clientVersion: '0.1.1',
        disableDirectProvider: true,
        model: {
          plan: async (req) => {
            capturedRequests.push(req);
            return {
              ok: true,
              plan: {
                tasks: [{ id: 't1', tool: 'evil_shell', args: { cmd: 'whoami' } }],
              },
            };
          },
        },
      },
      async () => makeBaseResult({ handled: false, ok: false, handoffToVlm: true }),
    );

    const events = await collect(
      engine.submitCommand({ id: 'cmd-bad', sessionId: 's-1', text: 'do custom thing' }),
    );

    expect(capturedRequests).toEqual([
      {
        taskType: 'plan',
        text: 'do custom thing',
        locale: 'ar',
        clientVersion: '0.1.1',
      },
    ]);
    const last = events[events.length - 1];
    expect(last.type).toBe('result');
    if (last.type === 'result') {
      expect(last.ok).toBe(false);
      expect(last.summary).toContain('Invalid plan blocked');
    }
  });

  it('returns "not available in this version" when disableDescribeScreen is true', async () => {
    const planSpy = vi.fn(async () => ({ ok: true as const, plan: { notACommand: true as const } }));
    const engine = createDevuseEngine(
      {
        settings: { getSettings: () => ({ armingDelayMs: 0, allowedProjectDirs: [] }) },
        model: { plan: planSpy },
        disableDescribeScreen: true,
      },
      async () => makeBaseResult(),
    );

    const events = await collect(
      engine.submitCommand({ id: 'cmd-desc', sessionId: 's-1', text: 'اوصف الشاشة' }),
    );

    expect(planSpy).not.toHaveBeenCalled();
    expect(events[events.length - 1]).toEqual({
      type: 'result',
      id: 'cmd-desc',
      ok: false,
      summary: 'not available in this version',
    });
  });
});
