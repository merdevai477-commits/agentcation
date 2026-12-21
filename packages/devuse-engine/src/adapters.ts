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
  visionConsentGranted?: boolean;
  preferredChromeProfile?: string;
  remoteControlEnabled?: boolean;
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
  capturePrimaryScreenDataUrl?(): Promise<string | undefined>;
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

export interface ModelDescribeRequest {
  taskType: 'describe';
  text: string;
  imageDataUrl: string;
  locale?: string;
  clientVersion: string;
}

export type ModelDescribeResponse =
  | { ok: true; summary: string }
  | { ok: false; error: GatewayErrorCode; message?: string };

export interface ModelLocateRequest {
  taskType: 'locate';
  text: string;
  imageDataUrl: string;
  locale?: string;
  clientVersion: string;
}

export type ModelLocateResponse =
  | {
      ok: true;
      target:
        | { found: true; xNorm: number; yNorm: number; label: string }
        | {
            found: false;
            state?: 'loading' | 'error' | 'auth_required' | 'not_found';
            errorSource?: 'agent' | 'app_or_network' | 'auth_required';
            reason: string;
          };
    }
  | { ok: false; error: GatewayErrorCode; message?: string };

export interface ModelAdapter {
  plan(req: ModelPlanRequest): Promise<ModelPlanResponse>;
  describe?(req: ModelDescribeRequest): Promise<ModelDescribeResponse>;
  locate?(req: ModelLocateRequest): Promise<ModelLocateResponse>;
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
  requestVisionConsent?: () => Promise<boolean>;
  resolveChromeProfile?: () => Promise<string | undefined>;
  openChrome?: () => Promise<{ ok: boolean; profileName?: string; reason?: string }>;
  clickAt?: (xNorm: number, yNorm: number) => Promise<{ ok: boolean; reason?: string }>;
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
