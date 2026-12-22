/**
 * Devuse v0.2 — Multi-Ecosystem Project Index (.git, package.json, pubspec.yaml,
 * gradle, *.sln, Cargo.toml, pyproject.toml) under user-approved roots ONLY,
 * with Arabic/Arabized fuzzy matching and multi-IDE opening (`open_project`).
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { isPathAllowed } from './localTools';
import { normalizeIdeFamily, type IdeFamily } from './ideTerminal';

const execFileAsync = promisify(execFile);

export type ProjectKind = 'node' | 'flutter' | 'gradle' | 'dotnet' | 'rust' | 'python' | 'git';

export interface IndexedProject {
  name: string;
  path: string;
  kinds: ProjectKind[];
  score: number;
}

export interface ProjectSearchResult {
  matches: IndexedProject[];
  ambiguous: boolean;
  scannedRoots: string[];
}

export interface OpenProjectResult {
  ok: boolean;
  project?: IndexedProject;
  editor?: IdeFamily;
  ambiguous?: boolean;
  candidates?: string[];
  summary: string;
  reason?: string;
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'dist',
  'build',
  '.venv',
  'venv',
  '__pycache__',
  'target',
  '.turbo',
  '.gradle',
  'bin',
  'obj',
]);

const ARABIC_PROJECT_MAP: Array<[RegExp, string]> = [
  [/فوتبول|فوت\s*بول|كرة|كورة/g, ' football '],
  [/اب|أب|تطبيق/g, ' app '],
  [/ايجنتكيشن|ايجينتكيشن|اجنتكيشن/g, ' agentcation '],
  [/ديف\s*يوز|ديفيوز/g, ' devuse '],
  [/بلس|بلاس/g, ' plus '],
  [/ويب|موقع/g, ' web '],
  [/موبايل/g, ' mobile '],
  [/سيرفر|باك\s*اند/g, ' server '],
  [/داشبورد/g, ' dashboard '],
];

export function normalizeProjectQuery(raw: string): string {
  const arabicDigits: Record<string, string> = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  };
  let text = (raw || '').replace(/[٠-٩]/g, (d) => arabicDigits[d] ?? d).toLowerCase();
  for (const [re, rep] of ARABIC_PROJECT_MAP) {
    text = text.replace(re, rep);
  }
  return text
    .replace(/[-_./\\]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectProjectKinds(dirPath: string, files: string[]): ProjectKind[] {
  const set = new Set(files.map((f) => f.toLowerCase()));
  const kinds: ProjectKind[] = [];
  if (set.has('package.json')) kinds.push('node');
  if (set.has('pubspec.yaml')) kinds.push('flutter');
  if (set.has('build.gradle') || set.has('build.gradle.kts') || set.has('settings.gradle')) {
    kinds.push('gradle');
  }
  if (files.some((f) => f.toLowerCase().endsWith('.sln') || f.toLowerCase().endsWith('.csproj'))) {
    kinds.push('dotnet');
  }
  if (set.has('cargo.toml')) kinds.push('rust');
  if (set.has('pyproject.toml') || set.has('requirements.txt')) kinds.push('python');
  if (set.has('.git')) kinds.push('git');
  return kinds;
}

/**
 * Scan user-approved project roots (max depth 3) for multi-ecosystem projects
 * and rank them by fuzzy Arabic/Arabized/English match quality.
 */
export function scanProjectsInAllowedRoots(
  query: string,
  allowedDirs: readonly string[],
): ProjectSearchResult {
  const normQ = normalizeProjectQuery(query);
  const qCompact = normQ.replace(/\s+/g, '');
  const qTokens = normQ.split(' ').filter((t) => t.length > 0 && t !== 'project');

  const matches: IndexedProject[] = [];
  const scannedRoots: string[] = [];

  const scan = (dirPath: string, depth: number) => {
    if (depth > 3) return;
    let dirents: fs.Dirent[];
    try {
      dirents = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch {
      return;
    }

    const names = dirents.map((d) => d.name);
    const kinds = detectProjectKinds(dirPath, names);

    if (depth > 0 && kinds.length > 0) {
      const folderName = path.basename(dirPath);
      const normName = normalizeProjectQuery(folderName);
      const nameCompact = normName.replace(/\s+/g, '');
      let score = 0;

      if (!normQ) {
        score = 10;
      } else {
        if (nameCompact === qCompact) score += 120;
        else if (nameCompact.includes(qCompact) || qCompact.includes(nameCompact)) score += 75;
        for (const tok of qTokens) {
          if (normName.split(' ').includes(tok)) score += 28;
          else if (nameCompact.includes(tok)) score += 16;
        }
      }

      if (score > 0) {
        matches.push({ name: folderName, path: path.resolve(dirPath), kinds, score });
      }
    }

    for (const d of dirents) {
      if (!d.isDirectory()) continue;
      if (SKIP_DIRS.has(d.name.toLowerCase())) continue;
      const child = path.join(dirPath, d.name);
      if (!isPathAllowed(child, [...allowedDirs])) continue;
      scan(child, depth + 1);
    }
  };

  for (const root of allowedDirs) {
    const resolved = path.resolve(root);
    if (!fs.existsSync(resolved)) continue;
    scannedRoots.push(resolved);
    scan(resolved, 0);
  }

  matches.sort((a, b) => b.score - a.score);
  const top = matches[0];
  const second = matches[1];
  const ambiguous = Boolean(
    top && second && top.score - second.score <= 10 && top.path.toLowerCase() !== second.path.toLowerCase(),
  );

  return { matches: matches.slice(0, 8), ambiguous, scannedRoots };
}

async function resolveEditorExe(editor: IdeFamily): Promise<string | null> {
  const local = process.env.LOCALAPPDATA ?? '';
  const prog = process.env.ProgramFiles ?? 'C:\\Program Files';
  const candidatesByEditor: Record<IdeFamily, { paths: string[]; cmd: string }> = {
    cursor: {
      paths: [path.join(local, 'Programs', 'cursor', 'Cursor.exe')],
      cmd: 'cursor',
    },
    vscode: {
      paths: [
        path.join(local, 'Programs', 'Microsoft VS Code', 'Code.exe'),
        path.join(prog, 'Microsoft VS Code', 'Code.exe'),
      ],
      cmd: 'code',
    },
    antigravity: {
      paths: [path.join(local, 'Programs', 'Antigravity', 'Antigravity.exe')],
      cmd: 'antigravity',
    },
    android_studio: {
      paths: [path.join(prog, 'Android', 'Android Studio', 'bin', 'studio64.exe')],
      cmd: 'studio64',
    },
    visual_studio: {
      paths: [
        path.join(prog, 'Microsoft Visual Studio', '2022', 'Community', 'Common7', 'IDE', 'devenv.exe'),
      ],
      cmd: 'devenv',
    },
  };

  const spec = candidatesByEditor[editor];
  for (const p of spec.paths) {
    if (p && fs.existsSync(p)) return p;
  }
  try {
    const { stdout } = await execFileAsync('where.exe', [spec.cmd], { timeout: 4000 });
    const first = stdout.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
    return first ?? null;
  } catch {
    return null;
  }
}

export async function openProjectInEditor(opts: {
  query: string;
  editor?: string;
  allowedProjectDirs: readonly string[];
}): Promise<OpenProjectResult> {
  if (opts.allowedProjectDirs.length === 0) {
    return {
      ok: false,
      reason: 'no_allowed_roots',
      summary: 'لم يتم تحديد مجلدات مشاريع مسموحة في إعدادات Devuse بعد.',
    };
  }

  const found = scanProjectsInAllowedRoots(opts.query, opts.allowedProjectDirs);
  if (found.matches.length === 0) {
    return {
      ok: false,
      reason: 'not_found',
      summary: `المشروع "${opts.query}" غير موجود في مجلدات المشاريع المسموحة.`,
    };
  }
  if (found.ambiguous) {
    const candidates = found.matches.slice(0, 4).map((m) => m.name);
    return {
      ok: false,
      ambiguous: true,
      candidates,
      reason: 'ambiguous_project',
      summary: `لقيت أكتر من مشروع قريب — تقصد أنهي واحد: ${candidates.join(' أو ')}؟`,
    };
  }

  const project = found.matches[0];
  const editor: IdeFamily = normalizeIdeFamily(opts.editor) ?? 'cursor';
  const exe = await resolveEditorExe(editor);
  if (!exe) {
    return {
      ok: false,
      project,
      editor,
      reason: 'editor_not_found',
      summary: `تعذر العثور على محرر ${editor} لفتح مشروع "${project.name}".`,
    };
  }

  try {
    const child = spawn(exe, [project.path], {
      detached: true,
      stdio: 'ignore',
      shell: exe.toLowerCase().endsWith('.cmd'),
      windowsHide: false,
    });
    child.unref();
    return {
      ok: true,
      project,
      editor,
      summary: `تم فتح مشروع "${project.name}" (${project.kinds.join(', ')}) في ${editor}.`,
    };
  } catch (err) {
    return {
      ok: false,
      project,
      editor,
      reason: 'spawn_failed',
      summary: err instanceof Error ? err.message : 'تعذر فتح المشروع.',
    };
  }
}
