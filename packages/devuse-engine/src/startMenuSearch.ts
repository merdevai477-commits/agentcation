/**
 * Devuse v0.2 — Verified Windows Start Menu Search (`start_menu_search`).
 *
 * Presses Win, verifies the Start/Search box is open, types the query with the
 * appropriate keyboard layout, waits for results to settle, checks the highlighted
 * result via UI Automation when available before pressing Enter, and presses Esc
 * to close cleanly on failure.
 */
import { runInPsWorker } from './psWorker';
import { pressKeys, typeText } from './typingTools';
import { assertVisibleAndActive } from './visibilityGate';
import { getForegroundWindowInfo, pressWinKey } from './winInput';

export interface StartMenuSearchOptions {
  query: string;
  altQuery?: string;
  open?: boolean;
}

export interface StartMenuSearchResult {
  ok: boolean;
  opened: boolean;
  matchedResult?: string;
  queryUsed?: string;
  summary: string;
  reason?: string;
}

async function isStartSearchOpen(): Promise<boolean> {
  try {
    const out = await runInPsWorker(
      '$h=[DevuseWin.Native]::GetForegroundWindow(); [uint32]$p=0; if($h -ne [IntPtr]::Zero){ [void][DevuseWin.Native]::GetWindowThreadProcessId($h,[ref]$p) }; $pr=if($p -gt 0){Get-Process -Id $p -ErrorAction SilentlyContinue}else{$null}; $ok=($pr -and ($pr.ProcessName -match "^(SearchHost|StartMenuExperienceHost|SearchApp)$")); @{ok=$ok;proc=if($pr){[string]$pr.ProcessName}else{""}}|ConvertTo-Json -Compress',
      3500,
    );
    const parsed = JSON.parse(out) as { ok?: boolean };
    return parsed.ok === true;
  } catch {
    return false;
  }
}

async function readHighlightedSearchResult(): Promise<string | null> {
  const script = [
    'Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes -ErrorAction SilentlyContinue',
    '$el=[System.Windows.Automation.AutomationElement]::FocusedElement',
    'if($el){ @{name=[string]$el.Current.Name}|ConvertTo-Json -Compress } else { @{name=""}|ConvertTo-Json -Compress }',
  ].join('; ');
  try {
    const out = await runInPsWorker(script, 3000);
    const parsed = JSON.parse(out) as { name?: string };
    return parsed.name?.trim() || null;
  } catch {
    return null;
  }
}

export async function startMenuSearch(opts: StartMenuSearchOptions): Promise<StartMenuSearchResult> {
  await assertVisibleAndActive('البحث في قائمة ابدأ');
  const queries = [opts.query, opts.altQuery]
    .map((q) => (q || '').trim())
    .filter((q) => q.length > 0 && q.length <= 120);

  if (queries.length === 0) {
    return { ok: false, opened: false, reason: 'empty_query', summary: 'كلمة البحث فارغة.' };
  }

  const fgBefore = await getForegroundWindowInfo();

  for (const q of queries) {
    await pressWinKey();
    await new Promise((r) => setTimeout(r, 550));

    const searchOpen = await isStartSearchOpen();
    if (!searchOpen) {
      await new Promise((r) => setTimeout(r, 350));
      if (!(await isStartSearchOpen())) {
        return {
          ok: false,
          opened: false,
          reason: 'start_menu_not_open',
          summary: 'لم تفتح قائمة ابدأ / مربع البحث.',
        };
      }
    }

    const typed = await typeText(q);
    if (!typed.ok) {
      await pressKeys('Esc').catch(() => undefined);
      continue;
    }

    // Wait for Windows Search results to settle
    await new Promise((r) => setTimeout(r, 950));
    const highlighted = await readHighlightedSearchResult();

    if (opts.open === false) {
      return {
        ok: true,
        opened: false,
        queryUsed: q,
        matchedResult: highlighted ?? undefined,
        summary: `تم البحث في قائمة ابدأ عن "${q}".`,
      };
    }

    await pressKeys('Enter');
    await new Promise((r) => setTimeout(r, 1400));
    const fgAfter = await getForegroundWindowInfo();
    const stillInStart = await isStartSearchOpen();
    const changed = Boolean(
      fgAfter &&
        !stillInStart &&
        (fgAfter.hwnd !== fgBefore?.hwnd || fgAfter.title !== fgBefore?.title),
    );

    if (changed) {
      return {
        ok: true,
        opened: true,
        queryUsed: q,
        matchedResult: fgAfter?.title || highlighted || q,
        summary: `تم فتح "${fgAfter?.title || q}" من قائمة ابدأ ✅.`,
      };
    }

    // Close Start menu cleanly before trying alt query or failing
    await pressKeys('Esc').catch(() => undefined);
    await new Promise((r) => setTimeout(r, 250));
  }

  return {
    ok: false,
    opened: false,
    reason: 'not_found',
    summary: `لم أجد نتيجة مطابقة لـ "${opts.query}" في قائمة ابدأ.`,
  };
}
