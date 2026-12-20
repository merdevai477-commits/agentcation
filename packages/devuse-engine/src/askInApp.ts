import { openWebUrl } from './appLauncher';
import { describeScreen } from './describeScreen';
import { runInPsWorker } from './psWorker';
import { pressKeys, typeText } from './typingTools';
import { assertRiskyActionConfirmed, assertVisibleAndActive } from './visibilityGate';
import { focusWindowByTitleRegex } from './winInput';

export type AiDestination = 'chatgpt' | 'claude' | 'gemini' | 'other';

export interface AskInAppOptions {
  targetApp: string;
  question: string;
  readReply?: boolean;
  preferWeb?: boolean;
  baseURL?: string;
  apiKey?: string;
  describeModelName?: string;
}

export interface AskInAppResult {
  ok: boolean;
  destination: AiDestination;
  pathUsed: 'url_query' | 'uia_type' | 'type_fallback' | 'vlm_fallback';
  replyMethod?: 'describe_screen' | 'clipboard';
  replyText?: string;
  url?: string;
  summary: string;
  reason?: string;
}

export interface AskInAppDeps {
  openUrl(url: string): Promise<{ ok: boolean }>;
  focusDesktopApp(app: string): Promise<{ ok: boolean; title?: string }>;
  focusInputViaUia(windowTitleHint?: string): Promise<boolean>;
  typeQuestion(q: string): Promise<{ ok: boolean }>;
  sendEnter(): Promise<{ ok: boolean }>;
  waitForStable(ms: number): Promise<void>;
  readReplyViaDescribe(target: string): Promise<{ ok: boolean; summary: string }>;
  assertRisky(desc: string): void;
}

const AI_QUERY_TEMPLATES: Record<Exclude<AiDestination, 'other'>, (encodedQ: string) => string> = {
  chatgpt: (q) => `https://chatgpt.com/?q=${q}`,
  claude: (q) => `https://claude.ai/new?q=${q}`,
  gemini: (q) => `https://gemini.google.com/app?q=${q}`,
};

export function classifyAiDestination(targetApp: string): AiDestination {
  const n = (targetApp || '').toLowerCase();
  if (/chatgpt|شات\s*جي\s*بي\s*تي|جي\s*بي\s*تي|gpt/.test(n)) return 'chatgpt';
  if (/claude|كلود/.test(n)) return 'claude';
  if (/gemini|جيميني|جيمني/.test(n)) return 'gemini';
  return 'other';
}

export function buildSafeQueryUrl(dest: Exclude<AiDestination, 'other'>, question: string): string | null {
  const q = (question || '').trim();
  if (!q || q.length > 1500) return null;
  const encoded = encodeURIComponent(q);
  const url = AI_QUERY_TEMPLATES[dest](encoded);
  if (!/^https:\/\/[^\s"<>|]+$/i.test(url)) return null;
  return url;
}

async function uiaFocusEditControl(titleHint?: string): Promise<boolean> {
  const hint = (titleHint || '').replace(/'/g, "''");
  const script = [
    'Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes -ErrorAction SilentlyContinue',
    '$root=[System.Windows.Automation.AutomationElement]::RootElement',
    '$cond=[System.Windows.Automation.Condition]::TrueCondition',
    hint
      ? `$wins=$root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond) | Where-Object { $_.Current.Name -match '${hint}' } | Select-Object -First 1`
      : '$wins=$null',
    '$scope=if($wins){$wins}else{$root}',
    '$editCond=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)',
    '$el=$scope.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $editCond)',
    'if($el){ try { $el.SetFocus(); @{ok=$true}|ConvertTo-Json -Compress } catch { @{ok=$false}|ConvertTo-Json -Compress } } else { @{ok=$false}|ConvertTo-Json -Compress }',
  ].join('; ');
  try {
    const out = await runInPsWorker(script, 4000);
    const parsed = JSON.parse(out) as { ok?: boolean };
    return parsed.ok === true;
  } catch {
    return false;
  }
}

export const realAskInAppDeps: AskInAppDeps = {
  openUrl: async (url) => {
    const r = await openWebUrl(url);
    return { ok: r.ok };
  },
  focusDesktopApp: async (app) => {
    const r = await focusWindowByTitleRegex(app);
    return { ok: r.ok, title: r.title };
  },
  focusInputViaUia: uiaFocusEditControl,
  typeQuestion: async (q) => {
    const r = await typeText(q);
    return { ok: r.ok };
  },
  sendEnter: async () => {
    const r = await pressKeys('Enter');
    return { ok: r.ok };
  },
  waitForStable: (ms) => new Promise((r) => setTimeout(r, ms)),
  readReplyViaDescribe: async (target) => {
    const r = await describeScreen({
      target: `app:${target}`,
      question: 'اقرأ آخر رد ظاهر في هذه المحادثة بدقة.',
    });
    return { ok: r.ok, summary: r.summary };
  },
  assertRisky: assertRiskyActionConfirmed,
};

/**
 * Phase 7: Open ChatGPT/Claude/Gemini (web or desktop), wait for readiness, input question,
 * send (with explicit confirmation required for non-AI destinations), and optionally read reply.
 */
export async function askInApp(
  opts: AskInAppOptions,
  deps: AskInAppDeps = realAskInAppDeps,
): Promise<AskInAppResult> {
  await assertVisibleAndActive(`سؤال في ${opts.targetApp}`);
  const dest = classifyAiDestination(opts.targetApp);

  // Sending to non-AI apps (chat apps with people) requires explicit confirmation
  if (dest === 'other') {
    deps.assertRisky(`send message in ${opts.targetApp}`);
  }

  let pathUsed: AskInAppResult['pathUsed'] = 'type_fallback';
  let usedUrl: string | undefined;

  if (dest !== 'other' && opts.preferWeb !== false) {
    const qUrl = buildSafeQueryUrl(dest, opts.question);
    if (qUrl) {
      const opened = await deps.openUrl(qUrl);
      if (opened.ok) {
        usedUrl = qUrl;
        pathUsed = 'url_query';
        await deps.waitForStable(500);
        await deps.sendEnter();
      }
    }
  }

  if (pathUsed !== 'url_query') {
    const desk = await deps.focusDesktopApp(opts.targetApp);
    if (!desk.ok) {
      return {
        ok: false,
        destination: dest,
        pathUsed: 'vlm_fallback',
        summary: `تعذر الوصول لنافذة ${opts.targetApp} لإرسال السؤال.`,
        reason: 'handoff_vlm',
      };
    }
    await deps.waitForStable(500);
    const uiaOk = await deps.focusInputViaUia(desk.title ?? opts.targetApp);
    pathUsed = uiaOk ? 'uia_type' : 'type_fallback';
    const typed = await deps.typeQuestion(opts.question);
    if (!typed.ok) {
      return {
        ok: false,
        destination: dest,
        pathUsed: 'vlm_fallback',
        summary: 'تعذر كتابة السؤال؛ يلزم تدخل بصري.',
        reason: 'handoff_vlm',
      };
    }
    await deps.sendEnter();
  }

  if (opts.readReply) {
    await deps.waitForStable(2000);
    const desc = await deps.readReplyViaDescribe(opts.targetApp);
    return {
      ok: desc.ok,
      destination: dest,
      pathUsed,
      replyMethod: 'describe_screen',
      replyText: desc.summary,
      url: usedUrl,
      summary: desc.ok ? desc.summary : `تم إرسال السؤال لكن تعذر قراءة الرد (${desc.summary}).`,
    };
  }

  return {
    ok: true,
    destination: dest,
    pathUsed,
    url: usedUrl,
    summary: `تم إرسال السؤال في ${opts.targetApp} (${pathUsed}).`,
  };
}
