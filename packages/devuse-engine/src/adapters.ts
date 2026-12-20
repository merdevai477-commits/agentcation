import os from 'node:os';
import path from 'node:path';
import type { AppLogger } from './appLogger';
import type { CaptureSource } from './describeScreen';
import type { VisibilityUiBridge } from './visibilityGate';

export interface PathsAdapter {
  getUserDataDir(): string;
}

export interface DevuseSettings {
  armingDelayMs: number;
  describeModelName?: string;
  vlmBaseUrl?: string;
  allowedProjectDirs: string[];
  language?: 'ar' | 'en';
}

export interface SettingsAdapter {
  getSettings(): DevuseSettings;
  updateSettings?(patch: Partial<DevuseSettings>): void;
}

export interface SecretStore {
  getSecret(key: string): Promise<string | undefined> | string | undefined;
  setSecret?(key: string, value: string): Promise<void> | void;
}

export interface CaptureAdapter {
  listSources(): Promise<CaptureSource[]>;
  captureScreen?(sourceId: string): Promise<string | undefined>;
}

export interface ConfirmAdapter {
  confirmHighRisk(action: string, risk: 'low' | 'high'): Promise<boolean>;
}

export interface ModelPlanRequest {
  taskType: 'plan';
  text: string;
  locale?: string;
  candidates?: string[];
  clientVersion: string;
}

export interface GatewayPlanTask {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  dependsOn?: string[];
  successCheck?: string;
  timeoutMs?: number;
  onFail?: 'stop' | 'continue' | 'retry';
}

export type GatewayErrorCode =
  | 'unauthenticated'
  | 'disabled'
  | 'rate_limited'
  | 'spend_cap_reached'
  | 'provider_error'
  | 'invalid_plan'
  | 'bad_request'
  | 'unreachable';

export type ModelPlanResponse =
  | {
      ok: true;
      plan:
        | { notACommand: true }
        | {
            tasks: GatewayPlanTask[];
            clarification?: { question: string; options: string[] };
          };
    }
  | { ok: false; error: GatewayErrorCode; message?: string };

export interface ModelAdapter {
  plan(req: ModelPlanRequest): Promise<ModelPlanResponse>;
}

export interface EngineAdapters {
  paths?: PathsAdapter;
  settings?: SettingsAdapter;
  secrets?: SecretStore;
  capture?: CaptureAdapter;
  visibility?: VisibilityUiBridge;
  logger?: AppLogger;
  confirm?: ConfirmAdapter;
  model?: ModelAdapter;
  clientVersion?: string;
  disableDirectProvider?: boolean;
  disableDescribeScreen?: boolean;
}

let currentPathsAdapter: PathsAdapter = {
  getUserDataDir: () => path.join(os.homedir(), '.devuse'),
};

export function setPathsAdapter(next: PathsAdapter): void {
  currentPathsAdapter = next;
}

export function getPathsAdapter(): PathsAdapter {
  return currentPathsAdapter;
}
