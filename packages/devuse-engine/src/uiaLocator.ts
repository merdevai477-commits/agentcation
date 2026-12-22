/**
 * Devuse v0.2 — Windows UI Automation (Accessibility Tree) Pixel Locator.
 *
 * Queries the foreground window's native UIA tree for interactive controls
 * (Button, ListItem, TabItem, MenuItem, Hyperlink, TreeItem, Edit, Text)
 * matching `targetLabel` and returns exact normalized screen coordinates
 * with ZERO server/vision calls.
 */
import { runInPsWorker } from './psWorker';

export interface UiaLocateResult {
  found: boolean;
  xNorm?: number;
  yNorm?: number;
  label?: string;
  controlType?: string;
  score?: number;
}

export function scoreUiaCandidate(query: string, candidateName: string): number {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  const c = candidateName.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q || !c) return 0;
  if (c === q) return 100;
  if (c.startsWith(q) || q.startsWith(c)) return 85;
  if (c.includes(q)) return 75;
  const qTokens = q.split(' ').filter((t) => t.length >= 2);
  if (qTokens.length === 0) return 0;
  let hits = 0;
  for (const t of qTokens) {
    if (c.includes(t)) hits += 1;
  }
  const ratio = hits / qTokens.length;
  return ratio >= 0.75 ? Math.round(ratio * 70) : 0;
}

/**
 * Inspect the foreground window's UIA tree for an interactive control matching `targetLabel`.
 * Returns exact pixel center normalized to [0..1] relative to primary screen bounds.
 */
export async function locateElementViaUia(targetLabel: string): Promise<UiaLocateResult> {
  const cleanTarget = (targetLabel || '').trim().slice(0, 100);
  if (!cleanTarget) return { found: false };

  const script = [
    'Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms -ErrorAction SilentlyContinue',
    '$fg=[DevuseWin.Native]::GetForegroundWindow()',
    'if($fg -eq [IntPtr]::Zero){ @{items=@();w=0;h=0}|ConvertTo-Json -Compress } else { $sb=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $root=[System.Windows.Automation.AutomationElement]::FromHandle($fg); $cond=[System.Windows.Automation.Condition]::TrueCondition; $els=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond); $items=@(); $limit=0; foreach($el in $els){ if($limit -ge 180){ break }; try { $name=[string]$el.Current.Name; if(-not $name -or $name.Length -gt 120){ continue }; $ct=$el.Current.ControlType.ProgrammaticName; if($ct -notmatch "(Button|ListItem|TabItem|MenuItem|Hyperlink|TreeItem|Edit|Text|CheckBox|RadioButton)$"){ continue }; $r=$el.Current.BoundingRectangle; if($r.Width -lt 4 -or $r.Height -lt 4 -or [double]::IsInfinity($r.X) -or [double]::IsInfinity($r.Y)){ continue }; $cx=$r.X + ($r.Width / 2); $cy=$r.Y + ($r.Height / 2); if($cx -lt $sb.X -or $cy -lt $sb.Y -or $cx -gt ($sb.X + $sb.Width) -or $cy -gt ($sb.Y + $sb.Height)){ continue }; $items+=@{name=$name;ct=$ct;cx=[int]$cx;cy=[int]$cy}; $limit++ } catch {} }; @{items=$items;x=[int]$sb.X;y=[int]$sb.Y;w=[int]$sb.Width;h=[int]$sb.Height}|ConvertTo-Json -Compress -Depth 3 }',
  ].join('; ');

  try {
    const out = await runInPsWorker(script, 4500);
    if (!out) return { found: false };
    const parsed = JSON.parse(out) as {
      items?: Array<{ name?: string; ct?: string; cx?: number; cy?: number }>;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
    };
    const w = parsed.w ?? 0;
    const h = parsed.h ?? 0;
    const ox = parsed.x ?? 0;
    const oy = parsed.y ?? 0;
    if (w <= 0 || h <= 0 || !Array.isArray(parsed.items)) return { found: false };

    let best: { item: { name: string; ct: string; cx: number; cy: number }; score: number } | null = null;
    for (const raw of parsed.items) {
      if (!raw.name || typeof raw.cx !== 'number' || typeof raw.cy !== 'number') continue;
      const sc = scoreUiaCandidate(cleanTarget, raw.name);
      if (sc >= 70 && (!best || sc > best.score)) {
        best = {
          item: { name: raw.name, ct: raw.ct ?? 'Control', cx: raw.cx, cy: raw.cy },
          score: sc,
        };
      }
    }
    if (!best) return { found: false };

    const xNorm = Math.max(0, Math.min(1, (best.item.cx - ox) / w));
    const yNorm = Math.max(0, Math.min(1, (best.item.cy - oy) / h));
    return {
      found: true,
      xNorm,
      yNorm,
      label: best.item.name,
      controlType: best.item.ct,
      score: best.score,
    };
  } catch {
    return { found: false };
  }
}
