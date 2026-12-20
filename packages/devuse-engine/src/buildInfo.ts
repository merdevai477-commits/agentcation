import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface BuildInfo {
  buildHash: string;
  commit: string;
  buildDate: string;
}

export const APP_BUILD_HASH = crypto
  .createHash('sha1')
  .update('schema=3|pwa-split|appx-merge|ar-translit|single-entry|v4')
  .digest('hex')
  .slice(0, 12);

let cachedBuildInfo: BuildInfo | null = null;

/**
 * Return the current buildHash, git commit (if available), and dist buildDate.
 */
export function getBuildInfo(): BuildInfo {
  if (cachedBuildInfo) return cachedBuildInfo;

  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 1500,
    })
      .toString('utf8')
      .trim() || 'unknown';
  } catch {
    commit = 'unknown';
  }

  let buildDate = 'dev';
  try {
    const distMain = path.resolve(__dirname, '../../dist/main/main.js');
    if (fs.existsSync(distMain)) {
      buildDate = fs.statSync(distMain).mtime.toISOString();
    }
  } catch {
    buildDate = 'dev';
  }

  cachedBuildInfo = {
    buildHash: APP_BUILD_HASH,
    commit,
    buildDate,
  };
  return cachedBuildInfo;
}
