import path from 'node:path';
import type { GatewayClarification, GatewayPlanTask } from './adapters';

export const CLIENT_ALLOWED_TOOLS = new Set<string>([
  'open_app',
  'focus_app',
  'open_url',
  'find_project',
  'open_cursor',
  'launch_emulator',
  'run_project_script',
  'ask_in_app',
  'type_text',
  'press_keys',
  'describe_screen',
  'click_on_screen',
  'arrange_windows',
  'wait',
  'scroll',
  'wait_for_window',
  'in_app_search',
  'maximize_window',
  'open_ide_terminal',
  'terminal_run',
  'restart_emulator',
  'start_menu_search',
  'open_project',
  'drag_on_screen',
]);

export function isPathInsideAllowedDirs(
  candidatePath: string,
  allowedDirs: readonly string[],
): boolean {
  if (allowedDirs.length === 0) return true;
  const resolved = path.resolve(candidatePath).toLowerCase();
  return allowedDirs.some((dir) => {
    const base = path.resolve(dir).toLowerCase();
    return resolved === base || resolved.startsWith(base + path.sep);
  });
}

export function validateGatewayPlan(
  plan: unknown,
  allowedProjectDirs: readonly string[] = [],
):
  | { ok: true; notACommand?: true; clarification?: GatewayClarification; tasks: GatewayPlanTask[] }
  | { ok: false; reason: string } {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
    return { ok: false, reason: 'Plan must be an object' };
  }

  const obj = plan as Record<string, unknown>;
  if (obj.notACommand === true) {
    return { ok: true, notACommand: true, tasks: [] };
  }

  if (obj.clarification && typeof obj.clarification === 'object' && !Array.isArray(obj.clarification)) {
    const c = obj.clarification as Record<string, unknown>;
    if (
      typeof c.question === 'string' &&
      c.question.trim().length > 0 &&
      Array.isArray(c.options) &&
      c.options.length >= 2 &&
      c.options.every((o) => typeof o === 'string' && o.trim().length > 0)
    ) {
      const clarification: GatewayClarification = {
        question: c.question.trim(),
        options: c.options.map((o) => String(o).trim()),
        ...(typeof c.proposedCommand === 'string' && c.proposedCommand.trim()
          ? { proposedCommand: c.proposedCommand.trim() }
          : {}),
      };
      if (!Array.isArray(obj.tasks) || obj.tasks.length === 0) {
        return { ok: true, clarification, tasks: [] };
      }
    }
  }

  if (!Array.isArray(obj.tasks) || obj.tasks.length === 0 || obj.tasks.length > 8) {
    return { ok: false, reason: 'Plan tasks must be a non-empty array (max 8)' };
  }

  const validated: GatewayPlanTask[] = [];
  for (const rawTask of obj.tasks) {
    if (!rawTask || typeof rawTask !== 'object' || Array.isArray(rawTask)) {
      return { ok: false, reason: 'Invalid task entry' };
    }
    const t = rawTask as Record<string, unknown>;
    if (typeof t.id !== 'string' || !t.id.trim()) {
      return { ok: false, reason: 'Task id missing' };
    }
    if (typeof t.tool !== 'string' || !CLIENT_ALLOWED_TOOLS.has(t.tool)) {
      return { ok: false, reason: `Disallowed tool: ${String(t.tool)}` };
    }
    if (!t.args || typeof t.args !== 'object' || Array.isArray(t.args)) {
      return { ok: false, reason: 'Task args must be an object' };
    }
    const args = t.args as Record<string, unknown>;

    if (t.tool === 'open_url') {
      if (typeof args.url !== 'string' || !args.url.startsWith('https://')) {
        return { ok: false, reason: 'open_url only allows https:// URLs' };
      }
    }
    if (t.tool === 'open_app' || t.tool === 'focus_app') {
      if (typeof args.query !== 'string' || !args.query.trim()) {
        return { ok: false, reason: `${t.tool} requires query` };
      }
    }
    if (t.tool === 'click_on_screen') {
      if (typeof args.target !== 'string' || !args.target.trim()) {
        return { ok: false, reason: 'click_on_screen requires target' };
      }
      if (
        args.clickType !== undefined &&
        args.clickType !== 'single' &&
        args.clickType !== 'double' &&
        args.clickType !== 'triple' &&
        args.clickType !== 'right' &&
        args.clickType !== 'long'
      ) {
        return { ok: false, reason: 'click_on_screen clickType must be single, double, triple, right, or long' };
      }
    }
    if (t.tool === 'scroll') {
      if (args.direction !== 'up' && args.direction !== 'down') {
        return { ok: false, reason: 'scroll direction must be up or down' };
      }
      if (
        args.amount !== undefined &&
        (typeof args.amount !== 'number' || !Number.isFinite(args.amount) || args.amount < 1 || args.amount > 20)
      ) {
        return { ok: false, reason: 'scroll amount must be between 1 and 20' };
      }
    }
    if (t.tool === 'wait_for_window') {
      if (typeof args.app !== 'string' || !args.app.trim() || args.app.length > 80) {
        return { ok: false, reason: 'wait_for_window requires app name' };
      }
    }
    if (t.tool === 'in_app_search') {
      if (typeof args.query !== 'string' || !args.query.trim() || args.query.length > 200) {
        return { ok: false, reason: 'in_app_search requires query' };
      }
      if (
        args.shortcut !== undefined &&
        args.shortcut !== 'ctrl+p' &&
        args.shortcut !== 'ctrl+k' &&
        args.shortcut !== 'ctrl+f'
      ) {
        return { ok: false, reason: 'in_app_search shortcut must be ctrl+p, ctrl+k, or ctrl+f' };
      }
    }
    if (t.tool === 'arrange_windows' && args.apps !== undefined) {
      if (
        !Array.isArray(args.apps) ||
        args.apps.length > 4 ||
        args.apps.some((a) => typeof a !== 'string' || !a.trim() || a.length > 60)
      ) {
        return { ok: false, reason: 'arrange_windows apps must be up to 4 non-empty strings' };
      }
    }
    if (t.tool === 'wait') {
      const ms = args.ms;
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 300 || ms > 10_000) {
        return { ok: false, reason: 'wait requires ms between 300 and 10000' };
      }
    }
    if (t.tool === 'terminal_run') {
      if (typeof args.command !== 'string' || !args.command.trim() || args.command.length > 400) {
        return { ok: false, reason: 'terminal_run requires command (<= 400 chars)' };
      }
    }
    if (t.tool === 'start_menu_search') {
      if (typeof args.query !== 'string' || !args.query.trim() || args.query.length > 120) {
        return { ok: false, reason: 'start_menu_search requires query' };
      }
    }
    if (t.tool === 'open_project') {
      if (typeof args.query !== 'string' || !args.query.trim() || args.query.length > 120) {
        return { ok: false, reason: 'open_project requires query' };
      }
    }
    if (t.tool === 'drag_on_screen') {
      if (
        typeof args.from !== 'string' ||
        !args.from.trim() ||
        typeof args.to !== 'string' ||
        !args.to.trim()
      ) {
        return { ok: false, reason: 'drag_on_screen requires from and to targets' };
      }
    }
    if (
      (t.tool === 'open_cursor' || t.tool === 'run_project_script') &&
      typeof args.project === 'string' &&
      (args.project.includes('\\') || args.project.includes('/'))
    ) {
      if (!isPathInsideAllowedDirs(args.project, allowedProjectDirs)) {
        return { ok: false, reason: 'Project path is outside allowedProjectDirs' };
      }
    }

    validated.push({
      id: t.id,
      tool: t.tool,
      args,
      expect: typeof t.expect === 'string' ? t.expect.slice(0, 200) : undefined,
      dependsOn: Array.isArray(t.dependsOn)
        ? t.dependsOn.filter((d): d is string => typeof d === 'string')
        : undefined,
      successCheck: typeof t.successCheck === 'string' ? t.successCheck : undefined,
      timeoutMs: typeof t.timeoutMs === 'number' ? t.timeoutMs : undefined,
      onFail:
        t.onFail === 'stop' || t.onFail === 'continue' || t.onFail === 'retry'
          ? t.onFail
          : undefined,
    });
  }

  return { ok: true, tasks: validated };
}
