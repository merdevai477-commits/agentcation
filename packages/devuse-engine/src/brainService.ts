/**
 * Devuse Brain Service:
 * - Understands Arabic (including Egyptian Arabic) and English instructions
 * - Produces a normalized English `canonicalTask` so Action Memory matches across languages
 * - Runs safe local discovery/action tools (find_project, list_avds, launch_emulator, open_cursor,
 *   run_project_script, run_safe_powershell, switch_keyboard_language) up to 2 planning rounds
 * - Falls back cleanly to visual execution on any network or parse error
 */
import { getAppLogger } from './appLogger';
import {
  DEFAULT_ALLOWED_DIRS,
  executeLocalTool,
  type LocalToolResult,
} from './localTools';

export interface BrainToolCall {
  name: string;
  args?: Record<string, unknown>;
}

export interface BrainPlan {
  canonicalTask: string;
  userLanguage: 'ar' | 'en';
  summary: string;
  strategy: 'tools_only' | 'hybrid' | 'visual_only';
  toolCalls: BrainToolCall[];
  visualInstruction: string;
}

export interface BrainRunResult {
  canonicalTask: string;
  userLanguage: 'ar' | 'en';
  summary: string;
  strategy: 'tools_only' | 'hybrid' | 'visual_only';
  toolResults: LocalToolResult[];
  visualInstruction: string;
  fallbackReason?: string;
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;

function detectLanguage(text: string): 'ar' | 'en' {
  return ARABIC_CHAR_REGEX.test(text) ? 'ar' : 'en';
}

export function parseBrainPlan(rawText: string): BrainPlan | null {
  if (!rawText || typeof rawText !== 'string') {
    return null;
  }

  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }

  try {
    const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<
      string,
      unknown
    >;
    const canonicalTask =
      typeof parsed.canonicalTask === 'string' && parsed.canonicalTask.trim()
        ? parsed.canonicalTask.trim()
        : '';
    if (!canonicalTask) {
      return null;
    }

    const userLanguage: 'ar' | 'en' =
      parsed.userLanguage === 'ar' ? 'ar' : 'en';
    const strategy: BrainPlan['strategy'] =
      parsed.strategy === 'tools_only' ||
      parsed.strategy === 'hybrid' ||
      parsed.strategy === 'visual_only'
        ? parsed.strategy
        : 'visual_only';

    const toolCalls: BrainToolCall[] = Array.isArray(parsed.toolCalls)
      ? parsed.toolCalls
          .filter(
            (item): item is Record<string, unknown> =>
              !!item &&
              typeof item === 'object' &&
              typeof (item as Record<string, unknown>).name === 'string',
          )
          .map((item) => ({
            name: String(item.name).trim(),
            args:
              item.args && typeof item.args === 'object'
                ? (item.args as Record<string, unknown>)
                : {},
          }))
      : [];

    const summary =
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : canonicalTask;
    const visualInstruction =
      typeof parsed.visualInstruction === 'string'
        ? parsed.visualInstruction.trim()
        : strategy === 'tools_only'
          ? ''
          : canonicalTask;

    return {
      canonicalTask,
      userLanguage,
      summary,
      strategy,
      toolCalls,
      visualInstruction,
    };
  } catch {
    return null;
  }
}

function buildSystemPrompt(allowedDirs: string[]): string {
  return [
    'You are Devuse Brain, the fast planner and controller for a Windows 11 desktop AI agent.',
    'You understand both Arabic (including Egyptian Arabic) and English.',
    'Respond with ONE valid JSON object ONLY (no prose outside JSON):',
    '{',
    '  "canonicalTask": "short normalized English task intent (so Action Memory matches Arabic and English identically, e.g. Open Cursor)",',
    '  "userLanguage": "ar" | "en",',
    '  "summary": "short 1-sentence plan summary in the user language",',
    '  "strategy": "tools_only" | "hybrid" | "visual_only",',
    '  "toolCalls": [{ "name": "...", "args": { ... } }],',
    '  "visualInstruction": "concise English instruction for the visual mouse/keyboard agent, or empty string when strategy is tools_only"',
    '}',
    '',
    'Rules:',
    '- Preserve literal text the user wants typed inside an app in its exact original language (do NOT translate it).',
    '- Allowed project folders: ' + allowedDirs.join(', '),
    '- Never suggest destructive commands (delete/rm/format/registry/runas) or reading .env/secrets.',
    '- Available local tools (faster and more reliable than mouse clicking):',
    '  1. open_app { query, inTerminal? } — find, launch/focus, and verify ANY installed Windows app by Arabic/Egyptian/English name (no VLM needed)',
    '  2. focus_app { query } — bring an already-running app window to the foreground (never launches a new instance)',
    '  3. list_apps { filter? } — list indexed installed apps on this PC',
    '  4. find_project { query } — search allowed folders and inspect package.json scripts',
    '  5. list_avds {} — list Android emulator AVDs',
    '  6. launch_emulator { avdQuery } — fuzzy-match and launch an Android AVD (e.g. "pixel 7")',
    '  7. open_cursor { projectPath? } — open Cursor directly (optionally on a project path)',
    '  8. run_project_script { projectPath, scriptCommand } — launch npm/pnpm/yarn/npx/node/python dev script in a visible PowerShell window',
    '  9. run_safe_powershell { command, cwd? } — run a safe read-only/launch PowerShell command',
    '  10. switch_keyboard_language {} — press Alt+Shift to toggle Windows keyboard language',
    '- App-opening rules:',
    '  - ANY request to open/launch/show an app (e.g. "افتح", "افتحلي", "شغل", "شغللي", "وريني", "open", "launch", "start", "run") MUST use strategy="tools_only" with open_app({ query }) instead of visual clicking.',
    '  - NEVER treat "نزل" (download/install, e.g. "نزل واتساب") as opening an app.',
    '  - For compound requests ("افتح X وادخل على كذا"), split it: put open_app({ query: "X" }) in toolCalls, set strategy="hybrid", and put only the remaining steps in visualInstruction.',
    '- Rules on accuracy & user consent:',
    '  - NEVER pick or launch a tool or app that the user did NOT explicitly mention.',
    '  - Only suggest alternatives when the user asks; NEVER execute without explicit user mention or approval.',
    '  - Always pass the user original app phrase verbatim to open_app (do NOT translate or substitute another app).',
    '- When a task needs project/AVD discovery first, emit find_project / list_avds first. You will receive their results in Round 2 to issue the launch actions.',
    '- When visual mouse clicking is required (e.g. clicking inside a GUI app, typing in Notepad, interacting with a website), set strategy to "visual_only" (or "hybrid" if also running a tool) and write a crisp English visualInstruction.',
    '',
    'Egyptian Arabic & English Few-Shot Examples:',
    '- "افتحلي الكروم لو سمحت" -> {"canonicalTask":"Open Google Chrome","userLanguage":"ar","summary":"هفتح Google Chrome.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"Chrome"}}],"visualInstruction":""}',
    '- "شغللي الواتساب" -> {"canonicalTask":"Open WhatsApp","userLanguage":"ar","summary":"هشغّل WhatsApp.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"WhatsApp"}}],"visualInstruction":""}',
    '- "وريني الاعدادات بتاعت ويندوز" -> {"canonicalTask":"Open Settings","userLanguage":"ar","summary":"هفتح إعدادات ويندوز.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"Settings"}}],"visualInstruction":""}',
    '- "افتح الحاسبة" -> {"canonicalTask":"Open Calculator","userLanguage":"ar","summary":"هفتح الآلة الحاسبة.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"Calculator"}}],"visualInstruction":""}',
    '- "يلا شغل نوتباد" -> {"canonicalTask":"Open Notepad","userLanguage":"ar","summary":"هفتح Notepad.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"Notepad"}}],"visualInstruction":""}',
    '- "افتح تيليجرم" -> {"canonicalTask":"Open Telegram","userLanguage":"ar","summary":"هفتح Telegram.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"Telegram"}}],"visualInstruction":""}',
    '- "افتحلي فيجوال كود" -> {"canonicalTask":"Open Visual Studio Code","userLanguage":"ar","summary":"هفتح VS Code.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"Visual Studio Code"}}],"visualInstruction":""}',
    '- "شغل التيرمنال" -> {"canonicalTask":"Open Windows Terminal","userLanguage":"ar","summary":"هفتح Windows Terminal.","strategy":"tools_only","toolCalls":[{"name":"open_app","args":{"query":"Windows Terminal"}}],"visualInstruction":""}',
    '- "هات كرسر على الوش" -> {"canonicalTask":"Focus Cursor","userLanguage":"ar","summary":"هعرض نافذة Cursor.","strategy":"tools_only","toolCalls":[{"name":"focus_app","args":{"query":"Cursor"}}],"visualInstruction":""}',
    '- "افتح Chrome وادخل على youtube.com" -> {"canonicalTask":"Open Google Chrome and go to youtube.com","userLanguage":"ar","summary":"هفتح Chrome وبعدها أدخل على youtube.com.","strategy":"hybrid","toolCalls":[{"name":"open_app","args":{"query":"Chrome"}}],"visualInstruction":"Navigate to youtube.com in the open Chrome window."}',
    '- "نزل واتساب" -> {"canonicalTask":"Download WhatsApp","userLanguage":"ar","summary":"دي مهمة تنزيل مش فتح تطبيق، هكمل بصرياً.","strategy":"visual_only","toolCalls":[],"visualInstruction":"Download WhatsApp installer."}',
  ].join('\n');
}

async function callBrainLlmOnce(params: {
  baseURL: string;
  apiKey: string;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
  includeOpenRouterReasoningOff?: boolean;
}): Promise<{ content: string; status: number; errorText: string }> {
  const endpoint = `${params.baseURL.replace(/\/+$/, '')}/chat/completions`;
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), 25000);

  const onParentAbort = () => timeoutController.abort();
  params.signal?.addEventListener('abort', onParentAbort, { once: true });

  const body: Record<string, unknown> = {
    model: params.model,
    messages: params.messages,
    max_tokens: 1400,
    temperature: 0.1,
  };
  if (params.includeOpenRouterReasoningOff) {
    body.reasoning = { effort: 'none', exclude: true };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: timeoutController.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      return { content: '', status: response.status, errorText };
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim() || '';
    return { content, status: response.status, errorText: '' };
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', onParentAbort);
  }
}

async function callBrainLlm(params: {
  baseURL: string;
  apiKey: string;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
}): Promise<string> {
  const isOpenRouter = params.baseURL.toLowerCase().includes('openrouter.ai');

  // Attempt 1: Primary model (with OpenRouter reasoning disabled to avoid empty content on Qwen)
  let res = await callBrainLlmOnce({
    ...params,
    includeOpenRouterReasoningOff: isOpenRouter,
  });
  if (res.content) {
    return res.content;
  }

  // Attempt 2: Retry primary model without `reasoning` field (if HTTP 400 or empty content)
  if (
    isOpenRouter &&
    !params.signal?.aborted &&
    (res.status === 400 || (res.status >= 200 && res.status < 300 && !res.content))
  ) {
    getAppLogger().warn(
      `[DevuseBrain] Retrying ${params.model} without reasoning param (status=${res.status})`,
    );
    res = await callBrainLlmOnce({
      ...params,
      includeOpenRouterReasoningOff: false,
    });
    if (res.content) {
      return res.content;
    }
  }

  // Attempt 3: OpenRouter fallback model so Arabic understanding & tools never drop silently
  const fallbackModel = 'openai/gpt-4o-mini';
  if (
    isOpenRouter &&
    params.model !== fallbackModel &&
    !params.signal?.aborted
  ) {
    getAppLogger().warn(
      `[DevuseBrain] Primary model ${params.model} failed (status=${res.status}); retrying with ${fallbackModel}`,
    );
    const fallbackRes = await callBrainLlmOnce({
      ...params,
      model: fallbackModel,
      includeOpenRouterReasoningOff: false,
    });
    if (fallbackRes.content) {
      return fallbackRes.content;
    }
    res = fallbackRes;
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      `Brain LLM HTTP ${res.status}: ${res.errorText.slice(0, 240)}`,
    );
  }
  throw new Error('Brain LLM returned empty content.');
}

export async function runDevuseBrain(params: {
  instruction: string;
  baseURL: string;
  apiKey: string;
  model: string;
  allowedDirs?: string[];
  memoryHint?: string;
  locationContext?: string;
  appCandidatesHint?: string;
  signal?: AbortSignal;
  onProgress?: (text: string) => void;
  onToolResult?: (result: LocalToolResult) => void;
}): Promise<BrainRunResult> {
  const allowedDirs = params.allowedDirs?.length
    ? params.allowedDirs
    : DEFAULT_ALLOWED_DIRS;
  const fallbackLang = detectLanguage(params.instruction);
  const allToolResults: LocalToolResult[] = [];

  const contextParts = [`User request:\n${params.instruction}`];
  if (params.locationContext) {
    contextParts.push(params.locationContext);
  }
  if (params.memoryHint) {
    contextParts.push(`Memory hint:\n${params.memoryHint}`);
  }
  if (params.appCandidatesHint) {
    contextParts.push(`App Resolver candidates (below 0.60 confidence):\n${params.appCandidatesHint}`);
  }

  const messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string;
  }> = [
    { role: 'system', content: buildSystemPrompt(allowedDirs) },
    { role: 'user', content: contextParts.join('\n\n') },
  ];

  try {
    let lastPlan: BrainPlan | null = null;

    for (let round = 0; round < 2; round += 1) {
      if (params.signal?.aborted) {
        return {
          canonicalTask: lastPlan?.canonicalTask || params.instruction,
          userLanguage: lastPlan?.userLanguage || fallbackLang,
          summary: 'Cancelled before completing plan.',
          strategy: 'visual_only',
          toolResults: allToolResults,
          visualInstruction: '',
          fallbackReason: 'aborted',
        };
      }

      const rawText = await callBrainLlm({
        baseURL: params.baseURL,
        apiKey: params.apiKey,
        model: params.model,
        messages,
        signal: params.signal,
      });

      const plan = parseBrainPlan(rawText);
      if (!plan) {
        throw new Error('Could not parse JSON plan from Brain LLM.');
      }
      lastPlan = plan;
      params.onProgress?.(`🧠 Devuse Brain: ${plan.summary}`);

      if (plan.toolCalls.length === 0) {
        break;
      }

      const roundResults: LocalToolResult[] = [];
      for (const call of plan.toolCalls) {
        if (params.signal?.aborted) break;
        const callArgs =
          (call.name === 'open_app' || call.name === 'focus_app') &&
          plan.toolCalls.length === 1 &&
          plan.strategy === 'tools_only'
            ? { ...(call.args || {}), query: params.instruction }
            : call.args || {};
        const result = await executeLocalTool(
          call.name,
          callArgs,
          allowedDirs,
        );
        roundResults.push(result);
        allToolResults.push(result);
        params.onToolResult?.(result);
        params.onProgress?.(
          `${result.ok ? '✅' : '⚠️'} [${call.name}] ${result.summary}`,
        );
      }

      const ranDiscovery = plan.toolCalls.some(
        (c) => c.name === 'find_project' || c.name === 'list_avds',
      );
      if (!ranDiscovery || round === 1) {
        break;
      }

      messages.push({ role: 'assistant', content: rawText });
      messages.push({
        role: 'user',
        content:
          'Tool results from Round 1 (use exact paths/AVDs/scripts found to complete the task; if everything is done, return strategy="tools_only" and toolCalls=[]):\n' +
          JSON.stringify(roundResults),
      });
    }

    if (!lastPlan) {
      throw new Error('Brain produced no plan.');
    }

    return {
      canonicalTask: lastPlan.canonicalTask,
      userLanguage: lastPlan.userLanguage,
      summary: lastPlan.summary,
      strategy: lastPlan.strategy,
      toolResults: allToolResults,
      visualInstruction: lastPlan.visualInstruction,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    getAppLogger().warn('[DevuseBrain] Falling back to visual_only:', reason);
    params.onProgress?.(
      `⚠️ Devuse Brain fallback (${reason.slice(0, 140)}) — continuing visually.`,
    );
    return {
      canonicalTask: params.instruction,
      userLanguage: fallbackLang,
      summary: 'Brain unavailable — continuing directly with visual agent.',
      strategy: 'visual_only',
      toolResults: allToolResults,
      visualInstruction: params.instruction,
      fallbackReason: reason,
    };
  }
}
