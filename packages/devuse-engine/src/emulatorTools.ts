/**
 * Devuse v0.2 — Android Emulator Control:
 * - Resolves Android SDK (emulator.exe + adb.exe)
 * - Lists AVDs and fuzzy-matches Arabic/Arabized/English device names ("بيكسل 7" -> Pixel_7a)
 * - Asks on ambiguity instead of guessing
 * - Prevents duplicate emulator instances
 * - Verifies boot via `adb devices` + `sys.boot_completed` (up to 120s with progress)
 * - Supports `restart_emulator` (`adb emu kill` -> wait gone -> relaunch, optional `-no-snapshot-load`)
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { assertVisibleAndActive } from './visibilityGate';

const execFileAsync = promisify(execFile);

export interface AndroidSdkPaths {
  sdkRoot: string | null;
  emulatorExe: string | null;
  adbExe: string | null;
}

export interface AvdMatchResult {
  matched: string | null;
  ambiguous: boolean;
  candidates: string[];
  score: number;
}

export interface EmulatorControlResult {
  ok: boolean;
  avd?: string;
  serial?: string;
  booted: boolean;
  ambiguous?: boolean;
  candidates?: string[];
  summary: string;
  reason?: string;
}

export function resolveAndroidSdkPaths(): AndroidSdkPaths {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : undefined,
    'C:\\Android\\Sdk',
  ].filter((p): p is string => Boolean(p && p.trim()));

  for (const root of candidates) {
    if (!fs.existsSync(root)) continue;
    const emulatorExe = path.join(root, 'emulator', 'emulator.exe');
    const adbExe = path.join(root, 'platform-tools', 'adb.exe');
    if (fs.existsSync(emulatorExe) || fs.existsSync(adbExe)) {
      return {
        sdkRoot: root,
        emulatorExe: fs.existsSync(emulatorExe) ? emulatorExe : null,
        adbExe: fs.existsSync(adbExe) ? adbExe : null,
      };
    }
  }
  return { sdkRoot: null, emulatorExe: null, adbExe: null };
}

/**
 * Normalize Arabic/Arabized emulator queries into ASCII tokens for AVD matching.
 * Example: "بيكسل ٧ برو" -> "pixel 7 pro", "بيكسل 7 ايه" -> "pixel 7 a"
 */
export function normalizeAvdQuery(raw: string): string {
  const arabicDigits: Record<string, string> = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  };
  const replaced = (raw || '')
    .replace(/[٠-٩]/g, (d) => arabicDigits[d] ?? d)
    .toLowerCase()
    .replace(/بيكسل|بكسل|بكسيل/g, ' pixel ')
    .replace(/برو/g, ' pro ')
    .replace(/ميني/g, ' mini ')
    .replace(/الترا|ألترا/g, ' ultra ')
    .replace(/ايه|إيه|أيه/g, ' a ')
    .replace(/تابلت|تاب/g, ' tablet ')
    .replace(/جالاكسي|جلاكسي/g, ' galaxy ')
    .replace(/نيكسس|نكسس/g, ' nexus ')
    .replace(/جوجل|غوغل/g, ' ')
    .replace(/الايموليتور|الإيميوليتور|ايموليتور|إيميوليتور|اموليتور|محاكي|المحاكي|اندرويد|أندرويد|emulator|avd|android/g, ' ')
    .replace(/[-_./\\]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return replaced;
}

/**
 * Fuzzy-match a spoken Arabic/English device name against available AVDs.
 * Never silently picks when multiple AVDs match equally well.
 */
export function matchAvdFuzzy(spokenQuery: string, avds: readonly string[]): AvdMatchResult {
  if (avds.length === 0) {
    return { matched: null, ambiguous: false, candidates: [], score: 0 };
  }
  const normQ = normalizeAvdQuery(spokenQuery);
  if (!normQ) {
    if (avds.length === 1) {
      return { matched: avds[0], ambiguous: false, candidates: [avds[0]], score: 50 };
    }
    return { matched: null, ambiguous: true, candidates: [...avds].slice(0, 6), score: 0 };
  }

  const qCompact = normQ.replace(/\s+/g, '');
  const qTokens = normQ.split(' ').filter(Boolean);

  const scored = avds.map((avd) => {
    const normAvd = avd.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const avdCompact = normAvd.replace(/\s+/g, '');
    let score = 0;
    if (avdCompact === qCompact) score += 120;
    if (avdCompact.includes(qCompact)) score += 70;
    for (const tok of qTokens) {
      if (normAvd.split(' ').includes(tok)) score += 30;
      else if (avdCompact.includes(tok)) score += 18;
    }
    // Bonus when numeric version (e.g. "7" or "9") matches cleanly
    const qNums = qTokens.filter((t) => /^\d+$/.test(t));
    for (const num of qNums) {
      if (new RegExp(`(^|[^0-9])${num}(a|[^0-9]|$)`).test(avdCompact)) score += 35;
      else score -= 25;
    }
    return { avd, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  if (!top || top.score <= 0) {
    return { matched: null, ambiguous: avds.length > 1, candidates: [...avds].slice(0, 6), score: 0 };
  }
  const runnerUp = scored[1];
  if (runnerUp && runnerUp.score > 0 && top.score - runnerUp.score <= 10) {
    const tied = scored.filter((s) => top.score - s.score <= 10).map((s) => s.avd);
    return { matched: null, ambiguous: true, candidates: tied.slice(0, 6), score: top.score };
  }
  return { matched: top.avd, ambiguous: false, candidates: [top.avd], score: top.score };
}

export async function listInstalledAvds(emulatorExe: string): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(emulatorExe, ['-list-avds'], { timeout: 8000 });
    return stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function listRunningEmulatorSerials(adbExe: string): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync(adbExe, ['devices'], { timeout: 8000 });
    return stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('emulator-') && /\b(device|offline)\b/.test(l))
      .map((l) => l.split(/\s+/)[0]);
  } catch {
    return [];
  }
}

export async function getRunningAvdName(adbExe: string, serial: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(adbExe, ['-s', serial, 'emu', 'avd', 'name'], {
      timeout: 5000,
    });
    const first = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && l.toUpperCase() !== 'OK');
    return first ?? null;
  } catch {
    return null;
  }
}

async function isEmulatorBootCompleted(adbExe: string, serial: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      adbExe,
      ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'],
      { timeout: 5000 },
    );
    return stdout.trim() === '1';
  } catch {
    return false;
  }
}

async function waitForBoot(
  adbExe: string,
  targetAvd: string,
  timeoutMs: number,
  onProgress?: (elapsedMs: number) => void,
  signal?: AbortSignal,
): Promise<{ booted: boolean; serial?: string }> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (signal?.aborted) return { booted: false };
    const serials = await listRunningEmulatorSerials(adbExe);
    for (const serial of serials) {
      const name = await getRunningAvdName(adbExe, serial);
      if (name && name.toLowerCase() === targetAvd.toLowerCase()) {
        if (await isEmulatorBootCompleted(adbExe, serial)) {
          return { booted: true, serial };
        }
      }
    }
    onProgress?.(Date.now() - started);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 2500);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  }
  return { booted: false };
}

export async function startAndroidEmulatorVerified(opts: {
  avdQuery?: string;
  coldBoot?: boolean;
  timeoutMs?: number;
  onProgress?: (elapsedMs: number) => void;
  signal?: AbortSignal;
}): Promise<EmulatorControlResult> {
  await assertVisibleAndActive('تشغيل محاكي الأندرويد');
  const sdk = resolveAndroidSdkPaths();
  if (!sdk.emulatorExe) {
    return {
      ok: false,
      booted: false,
      reason: 'sdk_not_found',
      summary: 'لم أجد Android SDK / emulator.exe على الجهاز.',
    };
  }

  const avds = await listInstalledAvds(sdk.emulatorExe);
  if (avds.length === 0) {
    return {
      ok: false,
      booted: false,
      reason: 'no_avds',
      summary: 'لا توجد أجهزة AVD منشأة في Android Studio.',
    };
  }

  const match = matchAvdFuzzy(opts.avdQuery ?? '', avds);
  if (match.ambiguous || !match.matched) {
    return {
      ok: false,
      booted: false,
      ambiguous: true,
      candidates: match.candidates,
      reason: 'ambiguous_avd',
      summary: `تقصد أنهي جهاز إيميوليتور: ${match.candidates.join(' أو ')}؟`,
    };
  }

  const chosenAvd = match.matched;

  // Duplicate check via adb
  if (sdk.adbExe) {
    const running = await listRunningEmulatorSerials(sdk.adbExe);
    for (const serial of running) {
      const name = await getRunningAvdName(sdk.adbExe, serial);
      if (name && name.toLowerCase() === chosenAvd.toLowerCase()) {
        const booted = await isEmulatorBootCompleted(sdk.adbExe, serial);
        return {
          ok: true,
          avd: chosenAvd,
          serial,
          booted,
          summary: booted
            ? `الإيميوليتور ${chosenAvd} شغال وجاهز بالفعل (${serial}).`
            : `الإيميوليتور ${chosenAvd} قيد التشغيل بالفعل (${serial}).`,
        };
      }
    }
  }

  const args = ['-avd', chosenAvd, ...(opts.coldBoot ? ['-no-snapshot-load'] : [])];
  try {
    const child = spawn(sdk.emulatorExe, args, {
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsHide: false,
    });
    child.unref();
  } catch (err) {
    return {
      ok: false,
      avd: chosenAvd,
      booted: false,
      reason: 'spawn_failed',
      summary: err instanceof Error ? err.message : 'تعذر تشغيل emulator.exe.',
    };
  }

  if (!sdk.adbExe) {
    return {
      ok: true,
      avd: chosenAvd,
      booted: false,
      summary: `تم تشغيل ${chosenAvd} لكن adb غير متاح لتأكيد اكتمال الإقلاع.`,
    };
  }

  const boot = await waitForBoot(
    sdk.adbExe,
    chosenAvd,
    Math.min(120_000, Math.max(15_000, opts.timeoutMs ?? 120_000)),
    opts.onProgress,
    opts.signal,
  );

  return {
    ok: boot.booted,
    avd: chosenAvd,
    serial: boot.serial,
    booted: boot.booted,
    reason: boot.booted ? undefined : 'boot_timeout',
    summary: boot.booted
      ? `تم تشغيل الإيميوليتور ${chosenAvd} واكتمل الإقلاع بنجاح ✅ (${boot.serial}).`
      : `تم تشغيل ${chosenAvd} لكن لم يكتمل الإقلاع خلال الوقت المحدد.`,
  };
}

export async function restartAndroidEmulator(opts: {
  avdQuery?: string;
  coldBoot?: boolean;
  onProgress?: (elapsedMs: number) => void;
  signal?: AbortSignal;
}): Promise<EmulatorControlResult> {
  await assertVisibleAndActive('إعادة تشغيل محاكي الأندرويد');
  const sdk = resolveAndroidSdkPaths();
  if (!sdk.emulatorExe || !sdk.adbExe) {
    return {
      ok: false,
      booted: false,
      reason: 'sdk_not_found',
      summary: 'لم أجد Android SDK (emulator.exe / adb.exe) على الجهاز.',
    };
  }

  const running = await listRunningEmulatorSerials(sdk.adbExe);
  let targetSerial: string | undefined;
  let targetAvd: string | undefined;

  if (running.length > 0) {
    const runningMap: Array<{ serial: string; avd: string }> = [];
    for (const s of running) {
      const n = await getRunningAvdName(sdk.adbExe, s);
      if (n) runningMap.push({ serial: s, avd: n });
    }
    if (opts.avdQuery && runningMap.length > 0) {
      const m = matchAvdFuzzy(
        opts.avdQuery,
        runningMap.map((r) => r.avd),
      );
      if (m.matched) {
        const hit = runningMap.find((r) => r.avd === m.matched);
        targetSerial = hit?.serial;
        targetAvd = hit?.avd;
      }
    } else if (runningMap.length === 1) {
      targetSerial = runningMap[0].serial;
      targetAvd = runningMap[0].avd;
    } else if (runningMap.length > 1) {
      return {
        ok: false,
        booted: false,
        ambiguous: true,
        candidates: runningMap.map((r) => r.avd),
        reason: 'ambiguous_avd',
        summary: `في أكتر من إيميوليتور شغال — تقصد أعيد تشغيل أنهي واحد: ${runningMap.map((r) => r.avd).join(' أو ')}؟`,
      };
    }
  }

  if (targetSerial) {
    await execFileAsync(sdk.adbExe, ['-s', targetSerial, 'emu', 'kill'], { timeout: 8000 }).catch(
      () => undefined,
    );
    const killStart = Date.now();
    while (Date.now() - killStart < 25_000) {
      if (opts.signal?.aborted) {
        return { ok: false, booted: false, reason: 'aborted', summary: 'تم الإيقاف.' };
      }
      const still = await listRunningEmulatorSerials(sdk.adbExe);
      if (!still.includes(targetSerial)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  return startAndroidEmulatorVerified({
    avdQuery: targetAvd ?? opts.avdQuery,
    coldBoot: opts.coldBoot,
    onProgress: opts.onProgress,
    signal: opts.signal,
  });
}
