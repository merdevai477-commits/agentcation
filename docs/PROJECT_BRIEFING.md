# Agentication × Devuse — Project Briefing

> **Document Purpose:** Read-only technical knowledge transfer for an AI advisor/assistant that cannot inspect the repository. Every statement reflects the actual codebase at commit `3b389d5` (Desktop `v0.1.15`, plus two uncommitted local bugfixes in `packages/devuse-engine/src/typingTools.ts` and `packages/devuse-engine/src/winInput.ts`). No secrets, tokens, emails, or user-specific paths are included.

---

## 1. Product in One Page & Verification of Current Beliefs

### What It Is & Who Uses It
**Agentication** is a Next.js 16 + Clerk SaaS platform (`https://agintication.com`) offering two workspace tracks: **Dev Doctor** (engineering/incident operations) and **Dev Business** (WhatsApp/Instagram/Messenger AI support). **Devuse** is the native Windows computer-use workspace embedded inside both dashboards at `/dashboard/devuse`, powered by **Agentication Desktop** (Electron `34.1.1`) and an in-repo TypeScript automation engine (`@devuse/engine`).

Users interact in natural Arabic (Egyptian colloquial, Fusha, Gulf/Levantine), Arabizi (Franco), or English to launch apps, open websites in a chosen Chrome profile, run multi-step workflows (e.g., open Figma → maximize → wait for load → double-click project `90plus`), send keyboard shortcuts in VS Code/Cursor/Word/Excel, type Arabic/English text, ask questions in ChatGPT/Claude/Gemini, arrange windows side-by-side, inspect/diagnose the screen, and trigger commands remotely from their phone.

### End-to-End User Journey
1. **Website → Install:** User downloads `Agentication-Setup-<version>.exe` (NSIS x64 installer, published on GitHub Releases) from `agintication.com`.
2. **Sign-In:** Desktop opens the remote web app (`https://agintication.com`) in an isolated Electron `BrowserWindow`. Google/Clerk sign-in runs via the system browser and returns via custom protocol `agentcation://auth-callback`, establishing a Clerk session cookie inside Electron's `defaultSession`.
3. **Devuse Chat (`/dashboard/devuse`):** User switches to **Computer** mode (defaulted automatically when desktop bridge or remote PC relay is online) or opens the floating **Quick-Chat** overlay anywhere on Windows (`Ctrl+Shift+U` / `Ctrl+Shift+Space`).
4. **Command Execution:** Main window minimizes so the desktop/target app is unobstructed; a native frameless **Dynamic Island** (bottom-center) and subtle fullscreen click-through **Screen Water-Flow Halo** appear with a mandatory **3-second arming countdown** (`Cancel` button + global `Ctrl+Shift+X` emergency stop).
5. **Result:** Live step events stream to both the chat UI (plan card, step rows, outcome badges, screenshots, clarification questions) and the native Island; final summary displays for ~4 seconds before the Island compacts.

### Verification of the Assistant's 8 Current Beliefs

| # | Current Belief | Verdict | Correction / Ground Truth |
|---|---|---|---|
| 1 | Devuse engine merged into Agentication repo (Electron `34.1.1`, engine package inside `desktop/`), no separate tarball repo anymore. | **PARTLY** | Merged into the Agentication repo on Electron `34.1.1` with no separate tarball repo — **but** the engine source lives at `<repo>/packages/devuse-engine/` (NOT inside `desktop/`). `desktop/scripts/sync-engine.mjs` compiles it and copies `package.json` + `dist/` into `desktop/node_modules/@devuse/engine` before `tsc` and `electron-builder`. |
| 2 | Commands run locally through one pipeline: parse → plan → execute → verify → learn. Simple commands like `"افتح كرسر"` make ZERO server calls. | **CORRECT** | Simple commands (`"افتح كرسر"`, `"افتح كرسر وريل واي وشات جي بي تي"`) execute locally via `runCommandPipeline` with **0** gateway calls (verified by integration test). Multi-step sequential/in-app commands containing words like `"بعدها"`, `"في التطبيق ده"`, `"هنا"`, or `"ثلاث نقرات"` now bypass the local regex parser and go directly to the Brain. |
| 3 | A "Brain" on the Agentication server (`POST /api/devuse/brain`) handles unparsed commands; provider is OpenRouter; model chosen by server env var; plans validated on server and client; server does not store request content. | **CORRECT** | All true. In addition to `taskType: 'plan'`, the same endpoint now also serves `taskType: 'describe'` (screen diagnosis), `taskType: 'locate'` (visual element coordinates + loading/error/auth state), and `taskType: 'recover'` (self-healing recovery plan). Content-blind logging logs metadata only (userId, taskType, model, tokens, latency, status). |
| 4 | All learned/personal data stays local in user's app data folder; shared generic knowledge (aliases, web services, launch heuristics) is bundled in the app. | **CORRECT** | Local data lives in `<userData>/devuse/` (`app-index.json`, `app-locations.json`, `action-memory.json`, `learned-guides.json`, `settings.json`, `secrets.json`). `aliases.ar.json` (459 keys) and `web-services.json` (46 entries) are bundled and `asarUnpack`-ed. |
| 5 | Devuse chat in `/dashboard` has Computer mode; native island shows 3s countdown, steps, questions, confirmations, Stop; tray icon; `Ctrl+Shift+X` emergency stop; disabled in plain browser. | **PARTLY** | True for desktop UI, Island, Tray, and `Ctrl+Shift+X`. **Important correction:** In a plain/mobile browser, Computer mode is **NOT always disabled** — if the user's Windows desktop app is online and signed into the same Clerk account with Remote Control enabled (default `true`), Computer mode activates automatically via the Mobile-to-Desktop Relay (`/api/devuse/relay/*`) and shows a green `متصل (PC)` badge. It is only disabled when no desktop is online. |
| 6 | `describe_screen` is disabled in this version; visual (UI-TARS/VLM) mouse control is not included; `ask_in_app` and typing tools (Arabic/English) exist. | **INCORRECT** | **Both `describe_screen` AND visual mouse control ARE active in v0.1.15** (using the server-side Brain vision models `openai/gpt-4o-mini` → fallback `google/gemini-2.5-flash` via OpenRouter, gated behind a one-time native Liquid Glass vision consent modal). Specifically: `describe_screen` captures a `1600×900` JPEG and returns an Arabic/English diagnosis; `click_on_screen` locates targets visually and performs single/double/triple/right clicks via `@computer-use/nut-js`; `scroll` scrolls via nut-js; and a 1-pass vision **Self-Healing Recovery** (`taskType: 'recover'`) runs on step failure. The old UI-TARS continuous VLM agent loop (`GUIAgent`) is indeed NOT included. |
| 7 | Google sign-in works in the app; trials/quotas/entitlements and per-account profiles are NOT built. | **CORRECT** | Clerk/Google sign-in works via deep link. No billing quotas, trials, entitlements, or per-account local data separation exist. (Chrome Google *browser* profile selection IS built so opening Chrome/URLs uses the user's chosen Chrome profile.) |
| 8 | Owner built a remote path: a command sent from the phone executes on the desktop. | **CORRECT** | Built and active via HTTP polling relay (`/api/devuse/relay/{status,command,desktop}`), plus a full-screen mobile chat UI and an **Agentication PWA** (`app/manifest.ts`) so users can install Agentication as a standalone Home-Screen app on Android/iOS. |

### Important Things the Assistant Was Missing
- **Floating Quick-Chat (`Ctrl+Shift+U` / `Ctrl+Shift+Space`):** A native Liquid Glass popup window outside the main window; double-clicking it opens Agentication on `/dashboard/devuse`.
- **Screen Water-Flow Halo (`water-flow.html`):** Fullscreen click-through glowing border shown during execution (`setContentProtection(true)` keeps both Island and Halo invisible to screenshots).
- **Native Liquid Glass Modal (`native-modal.html`):** Replaces basic OS dialogs for one-time vision consent, Chrome Google account picker (reads all profiles from Chrome `Local State`), Devuse Settings, and high-risk confirmations.
- **Interactive Clarification & Screenshot Ask-and-Learn:** Ambiguous typos trigger a polite `"تقصد ...؟"` question where replying `"آه"` executes `proposedCommand`. Unresolved failures send a screenshot asking the user what to do, execute the user's instruction, and persist it locally in `learned-guides.json`.
- **Auto-Maximize & Side-by-Side Window Tiling (`maximize_window`, `arrange_windows`):** Opens apps maximized before visual/editor actions, or tiles 2–4 windows cleanly on the primary display working area.

---

## 2. Repo and Structure Map

### High-Level Layout
- `app/` — Next.js 16 App Router pages, PWA manifest (`app/manifest.ts`), and API routes (`app/api/devuse/brain/route.ts`, `app/api/devuse/relay/{status,command,desktop}/route.ts`).
- `components/devuse/` — React 19 UI for `/dashboard/devuse` (Chat workspace, composer, message list, slide-over sidebar, PWA install banner).
- `lib/server/` — Server-only Brain gateway (`devuse-brain.ts`), Remote Relay store (`devuse-relay.ts`), and rate limiter (`rate-limit.ts`).
- `packages/devuse-engine/` — Pure TypeScript computer-use engine (`@devuse/engine`). Zero React or renderer imports; Electron/host capabilities injected via `EngineAdapters`.
- `desktop/` — Electron `34.1.1` app (`src/` TypeScript main/preload/services, `renderer/` local HTML windows, `scripts/` build/sync helpers, `electron-builder.yml`).
- `.github/workflows/desktop-windows.yml` — Windows CI building and publishing NSIS installers to GitHub Releases on `desktop-v*` tags.

### Key Files (~40 Core Files)

| File | Purpose |
|---|---|
| `packages/devuse-engine/src/engine.ts` | Main `createDevuseEngine()` orchestrator: single-run lock, arming countdown, local pipeline, Brain fallback, strict sequential task execution, loading retries, Self-Healing, Ask-and-Learn. |
| `packages/devuse-engine/src/adapters.ts` | Dependency-injection interfaces (`PathsAdapter`, `SettingsAdapter`, `SecretStore`, `CaptureAdapter`, `ModelAdapter`, `EngineAdapters`). |
| `packages/devuse-engine/src/commandPipeline.ts` | Local deterministic pipeline (`runCommandPipeline`): parse → plan → execute → verify → learn. |
| `packages/devuse-engine/src/commandParser.ts` | <20ms regex/dictionary parser for 13 intents across Arabic, Egyptian, Arabizi, and English. |
| `packages/devuse-engine/src/taskPlanner.ts` | Builds rule-based `TaskPlan` objects for local intents. |
| `packages/devuse-engine/src/taskExecutor.ts` | Runs `Task[]` respecting `dependsOn`, per-task retry with excluded strategies, child PID tracking & kill. |
| `packages/devuse-engine/src/appIndex.ts` | Builds/caches `app-index.json` from 6 Windows app discovery sources (24h TTL, schema v4). |
| `packages/devuse-engine/src/appResolver.ts` | Fuzzy/alias/phonetic app matcher, compound command segmenter, and web-service resolver. |
| `packages/devuse-engine/src/appLauncher.ts` | Multi-strategy Windows app & Chrome-profile URL launcher + window watcher + foreground verification. |
| `packages/devuse-engine/src/searchCascade.ts` | Fallback search cascade (PowerShell Appx/StartApps, bounded file search, Microsoft Store offer). |
| `packages/devuse-engine/src/locationMemory.ts` | Caches winning launch strategy & path per app in `app-locations.json`. |
| `packages/devuse-engine/src/actionMemory.ts` | Ported UI-TARS task/target memory store (`action-memory.json`); **not actively wired** to replay in v0.1.15. |
| `packages/devuse-engine/src/learnedGuides.ts` | Local store (`learned-guides.json`) of user-taught recovery instructions matched by token overlap. |
| `packages/devuse-engine/src/winInput.ts` | Static PowerShell Win32 P/Invoke helpers: `ensureForeground`, `waitForWindowReady`, `maximizeWindow`, `arrangeWindowsSideBySide`, `ensureAnyVisibleAppForeground`, keyboard layout switching. |
| `packages/devuse-engine/src/psWorker.ts` | Persistent hidden `powershell.exe` worker with `DevuseWin.Native` P/Invoke loaded once (eliminates ~900ms cold PS startup). |
| `packages/devuse-engine/src/typingTools.ts` | `typeText` (ASCII via nut-js under English layout; Arabic/Unicode via clipboard + `Ctrl+V` with restore) and `pressKeys` (80+ allowlisted Editor/Word/Excel/OS shortcuts). |
| `packages/devuse-engine/src/askInApp.ts` | Opens ChatGPT/Claude/Gemini via safe `https://...?q=` URLs or UIA Edit focus + typing. |
| `packages/devuse-engine/src/localTools.ts` | `findProject`, `openCursor`, `launchEmulator`, `runProjectScript` (confined to `allowedProjectDirs`). |
| `packages/devuse-engine/src/planValidator.ts` | Client-side strict validator for Brain plans (16 allowed tools, `https://` only, `allowedProjectDirs`, bounds). |
| `packages/devuse-engine/src/visibilityGate.ts` | Enforces active session, arming delay clamp, emergency stop lock, and `VisibilityUiBridge` notifications. |
| `packages/devuse-engine/src/aliases.ar.json` | Bundled Arabic/Egyptian/Arabizi alias dictionary (459 keys). |
| `packages/devuse-engine/src/web-services.json` | Bundled web-service fallback registry (46 services: ChatGPT, Figma, Railway, GitHub, etc.). |
| `desktop/src/main.ts` | Electron main entry: single-instance lock, window lifecycle, tray, `Ctrl+Shift+X` / `Ctrl+Shift+U` shortcuts, navigation guards. |
| `desktop/src/preload.ts` | Context-isolated preload exposing `window.desktop.devuse` (high-level API only). |
| `desktop/src/devuse-service.ts` | Wires `createDevuseEngine` to Electron (`desktopCapturer` 1600×900, `nut-js` click/scroll, Island, Modal, Chrome profiles, IPC handlers, Relay client). |
| `desktop/src/devuse-gateway.ts` | `GatewayBrainAdapter` calling `/api/devuse/brain` via `session.defaultSession.fetch` with request sanitizer. |
| `desktop/src/devuse-security.ts` | IPC Zod schemas, sender/mainFrame/origin validation, rate limiter (12/min), API version check (`v1`). |
| `desktop/src/devuse-island.ts` | Native frameless always-on-top Island + fullscreen click-through Water-Flow Halo (`focusable: false`, `setContentProtection(true)`). |
| `desktop/src/devuse-quick-chat.ts` | Floating Liquid Glass Quick-Chat window (`Ctrl+Shift+U`, double-click opens main app). |
| `desktop/src/devuse-modal.ts` | Native Liquid Glass modal manager (consent, settings, Chrome profile picker, confirmations). |
| `desktop/src/devuse-chrome.ts` | Reads Chrome `Local State` profiles and builds safe `--profile-directory` launch args. |
| `desktop/src/devuse-settings.ts` | `NativeDevuseSettingsStore` (`settings.json`), `SafeStorageSecretStore` (`secrets.json`), legacy data migration. |
| `desktop/src/devuse-relay-client.ts` | Polls `/api/devuse/relay/desktop` every 2.5s and forwards `EngineEvent`s back to server for mobile clients. |
| `desktop/renderer/*.html` | Local static UIs: `island.html`, `water-flow.html`, `quick-chat.html`, `native-modal.html`, `offline.html`, `splash.html`. |
| `desktop/scripts/sync-engine.mjs` | Builds `packages/devuse-engine` and materializes it into `desktop/node_modules/@devuse/engine`. |
| `lib/server/devuse-brain.ts` | Server Brain gateway: Zod schemas, system prompt, OpenRouter/OpenAI caller, vision fallback, rate limit, daily spend cap, kill switch. |
| `lib/server/devuse-relay.ts` | In-memory per-user relay buckets bridging mobile web clients and the user's online desktop. |
| `app/api/devuse/brain/route.ts` | Clerk-authenticated `POST /api/devuse/brain` Next.js route. |
| `app/api/devuse/relay/*/route.ts` | Clerk-authenticated relay routes: `status` (GET), `command` (POST), `desktop` (POST). |
| `components/devuse/devuse-workspace.tsx` | Main chat client: local Electron bridge OR remote relay polling, event reducer, typed follow-up routing. |
| `components/devuse/devuse-page.tsx` | Responsive wrapper: full-screen edge-to-edge chat on mobile (no Project/Language header), full dashboard frame on desktop. |
| `components/devuse/devuse-pwa-install.tsx` | Mobile PWA install banner & iOS Safari 2-step guide (`app/manifest.ts` → Agentication standalone app). |

### Parts Remaining Only in the Old UI-TARS Fork
- Continuous VLM GUI agent loop (`GUIAgent` / `NutJSElectronOperator` / `packages/ui-tars/action-parser`).
- Legacy UI-TARS React renderer, settings UI, and direct-to-provider OpenRouter API key configuration UI.
- T1–T5 evaluation harness.

---

## 3. Architecture and Command Lifecycle

### Text Diagram
```
[User on Desktop Webview / Quick-Chat / Mobile PWA]
        │  (IPC window.desktop.devuse.submit  OR  POST /api/devuse/relay/command)
        ▼
[Electron Main: DevuseService]  ──(assertTrustedDevuseSender + Zod + RateLimit)
        │  minimizes main window, opens Island + Water-Flow Halo
        ▼
[@devuse/engine: createDevuseEngine().submitCommand()]
        ├─► Fast checks: describe_screen? / direct visual click? / direct Chrome?
        ├─► Arming Countdown (min 3000ms enforced in main; Cancel or Ctrl+Shift+X aborts)
        ├─► Local Pipeline (runCommandPipeline) — 0 server calls for simple/compound open commands
        │     parseCommand → buildRuleTaskPlan → executeTaskPlan → openApp/openWebUrl → verify → learn
        └─► Brain Fallback (when unparsed, not_found >=3 words, or sequential/in-app phrases)
              └─► GatewayBrainAdapter ──(Clerk session cookie)──► POST /api/devuse/brain (OpenRouter)
                    └─► Server Zod validate → Client validateGatewayPlan
                    └─► Strict Sequential Chain (t1 → t2 → t3...) via executeTaskPlan
                    └─► On failure: 1-pass Vision Self-Healing (taskType: 'recover')
                    └─► If still failed: Screenshot + Ask User + Save to learned-guides.json
```

### Exact Function Chain (Desktop Chat → Execution)
1. `DevuseWorkspace.submitUserText()` → `window.desktop.devuse.submit({ id, sessionId, text, apiVersion: 1 })`
2. `preload.ts` → `ipcRenderer.invoke('devuse:submit', payload)`
3. `DevuseService.handleSubmit()` → `assertTrustedDevuseSender()` → `DevuseSubmitSchema.parse()` → `rateLimiter.tryConsume()` → `mainWin.minimize()` → `engine.submitCommand()`
4. `engine.ts`: `beginUserSession()` → arming loop (`arming` events) → `runCommandPipeline()` (or direct Brain if `prefersBrainDirectly`) → `executeTaskPlan()` → emits `EngineEvent` stream → `DevuseService` forwards to `mainWin.webContents.send('devuse:event')`, `DevuseIsland.handleEvent()`, and `DevuseRelayClient.forwardEvent()` (for remote commands).

### Three Concrete Command Traces
*(Note: Timings below are typical ranges from code logic and unit/live observations; exact live logs are not stored in the repo.)*

#### (a) `"افتح كرسر"` (Local-Only, 0 Server Calls)
- **Parsed:** `intent: 'open_app'`, `slots: { app: 'كرسر' }`, `confidence: 0.9`, `needsLlm: false`, `t_parse: <5ms`.
- **Planned:** 1 task: `open_app("كرسر")`.
- **Execution:** Arming `3000ms` → `resolveApp` maps `"كرسر"` via `aliases.ar.json` → `Cursor` → `openApp` tries `focus_existing` (if running) or `exe_spawn` (from `app-locations.json` / `app-index.json`) → `Watcher` verifies PID/window + `ensureForeground`.
- **Server calls:** **0**.
- **Typical timings:** parse ~2ms · arming 3000ms · resolve ~10ms · launch/verify ~500–2500ms · total ~3.5–5.5s.
- **Outcome:** `{ launched: true, foreground: true, ready: true, strategy: 'focus_existing' | 'exe_spawn' }`.

#### (b) `"افتح كرسر وكروم وشات جي بي تي"` (Local Compound, 0 Server Calls)
- **Parsed:** `intent: 'compound'`, segmented by `segmentAppPhrase` into 3 targets: `Cursor`, `Chrome`, `ChatGPT`.
- **Planned:** 3 tasks: `open_app("كرسر")`, `open_app("كروم")`, `open_app("شات جي بي تي")`.
- **Execution:** Arming `3000ms` → `Cursor` (`exe_spawn` / `focus_existing`), `Chrome` (`exe_spawn` with preferred profile), `ChatGPT` (desktop app if installed, else `web-services.json` fallback → `openWebUrl("https://chatgpt.com")`).
- **Server calls:** **0** (verified in `desktop/src/devuse-gateway.test.ts`).
- **Outcome:** Each step emits its own `LaunchOutcome`; ChatGPT web fallback sets `fallback: 'web'`.

#### (c) `"افتح كروم بعدها روح فيجما بعدها اضغط على مشروع 90plus"` (Brain + Vision)
- **Routing:** Contains `"بعدها"` → `prefersBrainDirectly = true` → skips local regex parser, reads `activeWindowTitle` + `recentCommands` + `learnedGuides`, calls `POST /api/devuse/brain` (`taskType: 'plan'`).
- **Brain Plan:** `t1: open_url("https://www.figma.com")` → `t2: maximize_window("chrome")` → `t3: wait(4000)` → `t4: click_on_screen("90plus")`.
- **Execution (strictly sequential `t1 → t2 → t3 → t4`):**
  1. `open_url` launches Chrome with preferred profile, auto-maximizes, waits mandatory `3200ms` settle delay.
  2. `maximize_window` ensures Chrome is `SW_MAXIMIZE`.
  3. `wait` sleeps `4000ms` (abort-aware).
  4. `click_on_screen` captures `1600×900` JPEG, calls `POST /api/devuse/brain` (`taskType: 'locate'`); if `state === 'loading'`, waits and retries up to 10 checks (~30s); on miss #2 auto-scrolls down; once `found: true`, calls `nut-js` double-click at `(xNorm, yNorm)`.
- **Server calls:** 1 `plan` + 1..N `locate` calls (verified live in user test: `open_url · maximize_window · wait · click_on_screen:double` succeeded).
- **Outcome:** `{ launched: true, foreground: true, ready: true, strategy: 'click_on_screen' }`.

---

## 4. Intents and Language Handling

### Local Deterministic Intents (`commandParser.ts` — 13 Intents)

| Intent | Example Phrasings (AR / Egyptian / Franco / EN) | Slots |
|---|---|---|
| `open_app` | `افتح كرسر`, `شغل النوت باد`, `afta7 el notepad`, `open chrome` | `app` |
| `open_url` | `افتح https://railway.app`, `افتح github.com` | `url` |
| `focus_app` | `هات كرسر على الوش`, `افتح نافذة football app`, `focus chrome` | `app`, `windowTitleRegex` |
| `open_project` | `افتح كيرسر على مشروع football app`, `open project agentcation` | `app`, `project` |
| `launch_emulator` | `شغل الايموليتور`, `launch android emulator` | `query` |
| `run_in_terminal` | `شغل npm run dev`, `run pnpm test` | `script` |
| `type_text` | `اكتب مرحبا`, `type hello world` | `text` |
| `press_keys` | `اضغط ctrl+s`, `دوس enter`, `press alt+tab` | `keys` |
| `search_web` | `ابحث عن اسعار الدهب`, `google nextjs 16` | `query` |
| `describe_screen` | `اوصف الشاشة`, `بص على الشاشة وقلي ايه المشكلة`, `describe screen` | `target`, `question` |
| `ask_in_app` | `افتح شات جي بي تي واساله عن ...`, `open chatgpt and ask ...` | `app`, `question`, `target?` |
| `compound` | `افتح كرسر وكروم وشات جي بي تي`, `افتح النوت باد واكتب مرحبا` | `steps[]`, `extraApps[]` |
| `chat` | `ايه الفرق بين X و Y؟`, `ازيك يا ديف يوز` | `query` |

### Follow-Ups, Non-Commands, and Ambiguity
- **Not a Command:** Questions (`ايه`, `ليه`, `ازاي`, `what/how/why`, trailing `?`/`؟`) and greetings route to `chat` locally or `{ notACommand: true }` from the Brain (never launch an app).
- **Follow-Ups:** `conversationContext.ts` handles short local follow-ups (`"دور عليه"`, `"افتحه على الويب"`). For Brain commands, `engine.ts` keeps a per-session ring buffer (`sessionHistory`, last 4 commands) + `activeWindowTitle` so phrases like `"افتح الترمينال في التطبيق ده"` or `"انزل تحت"` resolve in context.
- **Ambiguity & Typo Clarification:**
  - Local ambiguity (multiple matching apps/windows) emits a `question` event with up to 4 candidates.
  - Brain ambiguous typos (e.g., `"افتح كير"`) return `{ clarification: { question, options, proposedCommand } }` instead of guessing. The user can click an option OR type `"آه"` / `"ايوه"` / `"تمام"` in chat to run `proposedCommand`, or `"لا"` / `"إلغاء"` to cancel.

---

## 5. Tools Catalog

The Brain and client validator enforce an exact **16-tool allowlist** (`DEVUSE_ALLOWED_TOOLS` in `lib/server/devuse-brain.ts` and `CLIENT_ALLOWED_TOOLS` in `packages/devuse-engine/src/planValidator.ts`):

| Tool Name | Arguments | What It Really Does | File | Limits / Notes | Needs Confirm? |
|---|---|---|---|---|---|
| `open_app` | `{ query }` | Resolves alias/index/cascade and launches or focuses Windows app | `appLauncher.ts`, `commandPipeline.ts` | Auto-maximizes if followed by interactive step (unless tiling) | No |
| `focus_app` | `{ query }` | Brings already-running matching window to front; never spawns | `winInput.ts`, `appLauncher.ts` | Fails if window not running or ambiguous | No |
| `open_url` | `{ url }` | Opens URL in user's preferred Chrome profile (or default browser) | `appLauncher.ts`, `devuse-chrome.ts` | Strictly `https://` only; mandatory 3.2s settle wait if followed by action | No |
| `find_project` | `{ query }` | Searches `allowedProjectDirs` for matching project directory | `localTools.ts` | Only searches user-configured `allowedProjectDirs` | No |
| `open_cursor` | `{ project }` | Opens matching project folder in Cursor; falls back to 3-attempt visual click if not in `allowedProjectDirs` | `localTools.ts`, `engine.ts` | Path must be inside `allowedProjectDirs` when path-based | No |
| `launch_emulator` | `{ avd? }` | Starts Android AVD via `emulator.exe` (`shell: false`) | `localTools.ts` | Requires Android SDK installed locally | No |
| `run_project_script` | `{ project, script }` | Runs allowlisted `package.json` script in project dir | `localTools.ts` | Confined to `allowedProjectDirs`; **NOT** arbitrary shell | High-risk gate in `visibilityGate` |
| `ask_in_app` | `{ targetApp, question }` | Opens ChatGPT/Claude/Gemini via `https://...?q=` (with Chrome profile) or UIA focus + type | `askInApp.ts`, `engine.ts` | Non-AI apps require risky-action confirmation; does not auto-read reply yet | Only for non-AI apps |
| `type_text` | `{ text }` | Types ASCII via `nut-js` (switching to EN layout temporarily) or Arabic/Unicode via clipboard + `Ctrl+V` (restores clipboard) | `typingTools.ts` | Never logs typed text; auto-focuses top app if `no_foreground` (uncommitted fix) | No |
| `press_keys` | `{ keys: string[] }` | Presses allowlisted single keys or 2–3 key chords (80+ Editor/Word/Excel/OS shortcuts) | `typingTools.ts` | Blocks `Ctrl+Shift+X` (emergency stop) and `Alt+F4` | No |
| `describe_screen` | `{ target }` | Captures `1600×900` JPEG, sends to Brain `taskType: 'describe'`, returns Arabic/English analysis + thumbnail | `engine.ts`, `devuse-brain.ts` | Requires one-time native vision consent | One-time consent |
| `click_on_screen` | `{ target, clickType? }` | Locates element via Brain `taskType: 'locate'` (up to 10 checks for loading, auto-scrolls on miss #2), clicks via `nut-js` | `engine.ts`, `devuse-service.ts` | `clickType`: `single` / `double` (default) / `triple` / `right`; requires vision consent | One-time consent |
| `scroll` | `{ direction, amount? }` | Scrolls active window `up` or `down` (amount 1..20) via `nut-js` | `engine.ts`, `devuse-service.ts` | Requires `scrollAt` adapter | No |
| `wait` | `{ ms }` | Abort-aware sleep (`300..10000` ms) | `engine.ts` | Bounded 300–10,000ms | No |
| `wait_for_window` | `{ app, timeoutMs? }` | Polls every 350ms until matching window is visible & foreground | `winInput.ts`, `engine.ts` | Clamped 500–20,000ms | No |
| `in_app_search` | `{ query, shortcut? }` | Presses `ctrl+p` / `ctrl+k` / `ctrl+f`, types query, presses `Enter` | `engine.ts` | Relies on target app having focus | No |
| `maximize_window` | `{ app? }` | Maximizes matching or foreground window via Win32 `ShowWindow(SW_MAXIMIZE)` | `winInput.ts`, `engine.ts` | Best-effort | No |
| `arrange_windows` | `{ apps?: string[] }` | Tiles 2–4 windows side-by-side (or 2×2 grid for 4) across primary `WorkingArea` via Win32 `MoveWindow` | `winInput.ts`, `engine.ts` | Max 4 apps; uncommitted fix adds `vscode→Code` alias & restores minimized windows | No |

*Tools NOT in the Brain allowlist:* `list_apps` (index listing exists internally in `appIndex.ts` only, not exposed as a tool), arbitrary `run_shell` (intentionally excluded for safety), `switch_keyboard_layout` (handled automatically inside `typingTools.ts` via `withEnglishKeyboard`, not a standalone tool).

---

## 6. How Apps Are Found and Opened

### Active Index Sources (Packaged App)
`AppIndexService` (`appIndex.ts`, schema v4, 24h TTL, saved in `<userData>/devuse/app-index.json`) aggregates 6 static-PowerShell/Node sources (any failing source is skipped without breaking others):
1. `Get-StartApps` (UWP + classic Start apps)
2. Start Menu `.lnk` shortcuts (resolved target + args)
3. Windows Registry `App Paths` (`HKLM` + `HKCU`)
4. Registry `Uninstall` keys
5. Common CLI tools on `PATH`
6. Currently running processes with a `MainWindowHandle`

### Dictionaries & Matching
- **Bundled Aliases:** `aliases.ar.json` (**459** Arabic/Egyptian/Arabizi keys → canonical app names), unpacked outside ASAR (`asarUnpack`).
- **Bundled Web Services:** `web-services.json` (**46** services with URLs & Arabic/English synonyms: ChatGPT, Figma, Railway, GitHub, YouTube, Canva, Notion, etc.).
- **Matching Logic (`appResolver.ts`):** Exact normalized match → user aliases → `aliases.ar.json` → token/prefix/fuzzy & phonetic key (`phoneticKey`) scoring. Multi-app phrases (`"كرسر وكروم وشات جي بي تي"`) are split by `segmentAppPhrase` on Arabic/English conjunctions (`و`, `and`, `,`, `،`).
- **Stale Entries:** `isEntryTargetValid` checks `fs.existsSync` for `exe`/`lnk` targets; broken entries trigger alternative launch options (`entry.alt`) or cascade re-discovery.

### Launch Strategies (Real Order in `appLauncher.ts`)
0. **`focus_existing`** — If matching process/window is already running, restore and bring to front (prevents duplicate spawns).
1. **`uwp_appsfolder`** — `explorer.exe shell:AppsFolder\<AppID>` for UWP/Store apps.
2. **Primary Kind (`exe_spawn` / `lnk_explorer` / `protocol` / `cli_*`)** — Uses `spawn(file, args, { shell: false })`, preferring `winningStrategy` cached in `LocationMemoryService`. Chrome launches inject `--profile-directory=<chosen>` when configured.
3. **Alternatives (`entry.alt`)** — Secondary launch targets discovered during indexing.
4. **Search Cascade (`searchCascade.ts`)** — Live PowerShell StartApps lookup → bounded filesystem search → Microsoft Store offer if uninstalled.
5. **Web Fallback** — If the target matches `web-services.json` and no desktop app opened, opens the service's `https://` URL and sets `outcome.fallback = 'web'`.
6. **`shell_search`** — Win key + ASCII name + Enter (only when allowed).
7. **Hand-off** — Returns `handoffToVlm: true`, which in `engine.ts` routes to the Server Brain.

---

## 7. Verification and Outcomes

### Outcome Object & Green Checkmark Rule
Every step produces `LaunchOutcome`:
```ts
{ launched: boolean; foreground: boolean; ready: boolean; fallback?: 'web' | 'shell_search' | 'vlm'; strategy: string; reason?: string }
```
In the Chat UI (`devuse-message-list.tsx`), a green checkmark (`CheckCircle2`) is shown **only** if `launched && foreground && ready` (or no outcome object on pure utility steps). Partial launches show an amber warning (`AlertTriangle`).

### Foreground Techniques (In Order in `winInput.ts`)
1. Check `GetForegroundWindow()` + `GetWindowThreadProcessId()` — if already foreground, done.
2. `AllowSetForegroundWindow(-1)` → `ShowWindow(hwnd, 9)` (`SW_RESTORE`) → `AttachThreadInput(curTid, fgTid, true)` → `SetForegroundWindow(hwnd)` → detach + verify after 80ms.
3. Simulated `Alt` tap (`keybd_event(0x12)`) → `SetForegroundWindow(hwnd)` + verify after 80ms.
4. `SwitchToThisWindow(hwnd, true)` + verify after 100ms.

### Outcome Messages Shown in Chat & Island
- `launched && foreground && ready` → `"تم الفتح وفي المقدمة"` / `"opened and in front"`
- `launched && !foreground` → `"تم الفتح لكن لم يأتِ للمقدمة"` / `"opened but couldn't bring it to the front"`
- `fallback === 'web'` → `"تم الفتح كموقع في المتصفح لأن التطبيق غير متاح"` / `"opened as a website because the app didn't start"`
- Failed → `"فشل: <reason>"` / `"failed: <reason>"`

### Window Targeting, Minimized & Multi-Window Apps
- `focusWindowByTitleRegex` matches against `MainWindowTitle` (returns `ambiguous` if >1 window matches, prompting the user).
- Duplicate prevention: `focus_existing` runs first so opening an already-open app focuses it instead of spawning a second instance.
- Minimized apps: `ShowWindow(h, 9)` restores minimized windows. (Note: In `v0.1.15`, `arrange_windows` filtered by `IsWindowVisible` which skipped minimized windows; this is fixed locally in uncommitted `winInput.ts`.)

---

## 8. Memory and Local Data

All engine data resides locally under `<userData>/devuse/` (on Windows: `%APPDATA%\Agentication\devuse\`). Legacy files from older paths are migrated non-destructively once via `migrateLegacyDevuseData()`.

| File | Contents | Written / Read | Behavior Effect |
|---|---|---|---|
| `app-index.json` | Indexed Windows apps (`entries`), `userAliases`, last 200 `failures`, `buildHash`, `builtAt` | Built on first run & every 24h; read on every local resolve | Fast <20ms local app lookup without rescanning Windows |
| `app-locations.json` | Per-app `winningStrategy`, verified `exePath`, launch stats | Written on successful app launch; read before launching | Tries previously winning strategy first |
| `learned-guides.json` | Up to 50 `{ trigger, guidance, updatedAt }` pairs taught by user after screenshot help | Written when user answers the Ask-and-Learn prompt; read before Brain `plan` | Injects learned tip into Brain context on similar future commands |
| `settings.json` | `armingDelayMs` (clamped ≥3000ms), `allowedProjectDirs`, `language`, `visionConsentGranted`, `preferredChromeProfile`, `remoteControlEnabled` | Managed only via native Settings modal / main process | Controls arming, project sandbox, Chrome profile, vision consent, remote relay |
| `secrets.json` | Electron `safeStorage`-encrypted key/value map | Written/read by `SafeStorageSecretStore` | Holds any local encrypted secrets (no model API keys are stored in desktop builds) |
| `action-memory.json` | Ported UI-TARS `TaskMemoryEntry` / `KnownTargetEntry` / `KnownLocations` | Migrated if present; **NOT actively written/replayed** by `engine.ts` | **Fast Replay: NOT ACTIVE** in v0.1.15 (library exists in `actionMemory.ts`, unused by pipeline) |

- **Per-Account Separation:** **NOT BUILT.** All local files are per-Windows-OS-user (`app.getPath('userData')`), not segmented by Clerk account.
- **Leakage Guard:** `sanitizeOutgoingBrainRequest` in `devuse-gateway.ts` allowlists only `taskType`, `text`, `locale`, `candidates`, `recentCommands` (max 4), `activeWindowTitle`, and `clientVersion`. Sentinel tests verify local store paths/aliases/memory never leave the device.

---

## 9. Brain and Server

### Endpoint & Task Types
**`POST /api/devuse/brain`** (`app/api/devuse/brain/route.ts` → `lib/server/devuse-brain.ts`), authenticated via Clerk `auth().userId`.

| `taskType` | Request Fields | Response Shape | Models Used |
|---|---|---|---|
| `plan` | `text` (≤1200), `locale?`, `candidates?` (≤12), `recentCommands?` (≤4), `activeWindowTitle?`, `clientVersion` | `{ notACommand: true }` OR `{ clarification: { question, options, proposedCommand? } }` OR `{ tasks: PlanTask[], clarification? }` | `DEVUSE_BRAIN_MODEL` → `OPENROUTER_MODEL` → `'openai/gpt-4o-mini'` (optional `DEVUSE_BRAIN_FALLBACK_MODEL`) |
| `describe` | `text`, `imageDataUrl` (JPEG/PNG/WEBP ≤2.5MB), `locale?`, `clientVersion` | `{ ok: true, summary: string }` | `DEVUSE_VISION_MODEL` (`'openai/gpt-4o-mini'`) → fallback `'google/gemini-2.5-flash'` |
| `locate` | `text`, `imageDataUrl`, `locale?`, `clientVersion` | `{ found: true, xNorm, yNorm, label }` OR `{ found: false, state?: 'loading'\|'error'\|'auth_required'\|'not_found', errorSource?, reason }` | `DEVUSE_VISION_MODEL` → `'google/gemini-2.5-flash'` |
| `recover` | `goal`, `failedStep`, `failureReason`, `imageDataUrl`, `locale?`, `clientVersion` | `{ action: 'retry_plan', explanation, tasks (1..3) }` OR `{ action: 'abort', errorSource, explanation }` | `DEVUSE_VISION_MODEL` → `'google/gemini-2.5-flash'` |

### Server Configuration (Env Variable NAMES Only)
- `DEVUSE_BRAIN_PROVIDER` (default `'openrouter'`; supports `'openrouter'` or `'openai'`)
- `DEVUSE_BRAIN_MODEL` (falls back to `OPENROUTER_MODEL`, then `'openai/gpt-4o-mini'`)
- `DEVUSE_BRAIN_FALLBACK_MODEL` (optional second text model)
- `DEVUSE_VISION_MODEL` (default `'openai/gpt-4o-mini'`; hardcoded fallback `'google/gemini-2.5-flash'`)
- `DEVUSE_BRAIN_API_KEY` (falls back to `OPENROUTER_API_KEY`)
- `DEVUSE_MAX_OUTPUT_TOKENS` (clamped 128..2048, default `800`)
- `DEVUSE_DAILY_SPEND_CAP` (global USD circuit breaker, default `5`)
- `DEVUSE_ENABLED` (kill switch; `'false'` returns HTTP 503 `disabled`)

### Prompt, Validation, Safety & Quirks
- **Server-Owned Prompt:** `FIXED_SYSTEM_PROMPT` (tool catalog, Arabic/Egyptian/Franco few-shot examples, typo clarification rules) lives solely in `lib/server/devuse-brain.ts`. Clients can never send a model name, system prompt, or tool list.
- **No-Retention:** OpenRouter calls always include `provider: { data_collection: 'deny' }`. Non-OpenRouter providers log a one-time startup warning.
- **Double Validation & Retry:** Server validates model JSON with Zod (`BrainPlanResponseSchema`, `PlanTaskSchema`); on invalid JSON/schema, retries once before returning HTTP 502 `invalid_plan`. Desktop re-validates with `validateGatewayPlan()`.
- **Limits:** Per-user rate limit (`20 req / 60s`), request timeouts (15s plan, 20–25s vision), global daily spend cap, kill switch.
- **Content-Blind Logging:** Only `BrainMetadataLog` (`userId`, `taskType`, `model`, `promptTokens`, `completionTokens`, `latencyMs`, `status`, `errorCode`) is logged. Sentinel tests confirm command text, API keys, and base64 images never appear in logs.
- **Known Quirks:** (1) Some fast text models (e.g., `qwen/qwen3.7-flash`) returned empty vision replies — solved by routing `describe`/`locate`/`recover` exclusively to `DEVUSE_VISION_MODEL` (`openai/gpt-4o-mini` → `google/gemini-2.5-flash`). (2) `dailySpendUsd` and rate-limit windows are in-memory per server instance.

---

## 10. Vision, Typing, and `ask_in_app`

### Vision (`describe_screen`, `click_on_screen`, `recover`) — **WORKS**
- **Gating:** First visual request opens a native Liquid Glass consent modal (`visionConsentGranted` saved permanently in `settings.json`, revocable in Settings).
- **Capture:** Electron `desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1600, height: 900 } })` encoded as JPEG (quality 85). Both Island and Water-Flow Halo have `setContentProtection(true)` so they never appear in screenshots.
- **What Leaves the Device:** Only the single compressed JPEG screenshot + the short prompt/target string sent over HTTPS to `POST /api/devuse/brain` (and onward to OpenRouter with `data_collection: 'deny'`). Nothing is persisted on the server.
- **Visual Click Behavior:** Auto-maximizes the active window (unless tiling), retries up to 10 checks (~30s) when `state === 'loading'`, auto-scrolls down on miss #2, and clicks via `@computer-use/nut-js` (`double` default, or `single` / `triple` / `right`).

### Typing & Keyboard Shortcuts (`typingTools.ts`) — **WORKS (with uncommitted fix for `no_foreground`)**
- **ASCII:** Switches foreground keyboard layout to English (`0x0409`) via `withEnglishKeyboard`, types in 200-char chunks via `nut-js`, then restores the original layout.
- **Arabic / Unicode / Emoji:** Reads current Windows clipboard, writes each chunk as UTF-8 via PowerShell Base64, sends `Ctrl+V`, and restores the previous clipboard in `finally`. Never logs typed text.
- **Shortcuts:** 80+ allowlisted chords for Cursor/VS Code (`Ctrl+S`, `Ctrl+Shift+P`, `Ctrl+P`, `Ctrl+J`, `` Ctrl+` ``, `Ctrl+/`, `Alt+Shift+F`, `F2`, `F5`, `F12`), Word/Excel (`Ctrl+B/I/U`, `Alt+=`, `Ctrl+Space`, `Shift+Space`), and Windows snapping (`Win+Left/Right/Up/Down/D`). Explicitly blocks `Ctrl+Shift+X` and `Alt+F4`.

### `ask_in_app` (`askInApp.ts`) — **PARTIAL**
- **Path 1 (`url_query`, primary for AI apps):** Classifies ChatGPT (`https://chatgpt.com/?q=...`), Claude (`https://claude.ai/new?q=...`), Gemini (`https://gemini.google.com/app?q=...`), opens in the user's preferred Chrome profile, waits ≥2.2s, and presses `Enter`.
- **Path 2 (`uia_type` / `type_fallback`):** For desktop/non-AI apps, focuses window by title, attempts UI Automation `Edit` control focus, types, and presses `Enter` (non-AI apps require risky-action confirmation).
- **Limitation:** Does **not** wait for the AI model to finish generating and read the reply back into Devuse chat yet.

---

## 11. UI / UX

- **Chat Modes (`/dashboard/devuse`):** Four modes — `General Agent`, `Planner`, `Inspector` (UI preview placeholders, unchanged) and **`Computer`** (live engine). Computer mode renders: arming countdown with Cancel, plan pills, step rows (status icon, elapsed ms, strategy, outcome text), clarification question buttons (also accepts typed replies like `"آه"`), confirmation cards, screenshot thumbnails, Stop button (red square), and Describe Screen button. Full RTL/Arabic support.
- **Mobile Web & PWA:** On screens `< lg`, `devuse-page.tsx` hides the outer Project/Language topbar so the chat runs full-screen edge-to-edge (`100dvh`), with a slide-over threads drawer, horizontally scrollable mode pills, 16px input (prevents iOS Safari zoom), and a PWA install banner (`app/manifest.ts`) installing **Agentication** (`/dashboard`) as a standalone Home-Screen app.
- **Native Dynamic Island & Halo:** Frameless, transparent, always-on-top (`screen-saver` level), `focusable: false` + `showInactive()` so it never steals foreground focus from target apps. Driven strictly by main-process `EngineEvent`s. Shows countdown, current step, red-square Stop button, and ~4s completion summary.
- **Tray, Close Behavior & Shortcuts:**
  - Single-instance lock (`app.requestSingleInstanceLock()`).
  - Closing the main window hides it to the System Tray — does **not** kill a running command or the Island. Quitting cancels active runs and kills tracked child PIDs + `psWorker`.
  - Global shortcuts: **`Ctrl+Shift+X`** (Emergency Stop), **`Ctrl+Shift+U`** and **`Ctrl+Shift+Space`** (toggle Floating Quick-Chat).
- **Native Settings Modal:** Accessible from Tray, Quick-Chat `⚙`, and `/dashboard/devuse` header `⚙ إعدادات Devuse`. Configures: Preferred Chrome Google account (all local profiles listed), Vision Consent toggle, Mobile Remote Control toggle, and `allowedProjectDirs`. Arming minimum (3000ms) is enforced in main and never configurable from the web page.
- **Edge States:**
  - **Plain/Mobile browser + Desktop offline:** Computer mode disabled with clear message.
  - **Unsupported `apiVersion`:** Rejected by IPC and disabled in UI.
  - **Offline / Signed out / Brain unavailable:** Clear Arabic/English messages; local commands (`"افتح كرسر"`) continue working even when the Brain server is down.

---

## 12. Remote Phone → Desktop Path

- **Components & Endpoints:**
  - Server: `lib/server/devuse-relay.ts` + 3 Clerk-authenticated routes:
    - `GET /api/devuse/relay/status?since=<seq>` (mobile/web polls every **2s** for online status + incremental `EngineEvent`s)
    - `POST /api/devuse/relay/command` (mobile/web submits `submit` / `stop` / `answer` / `confirm`; rate-limited 25/min)
    - `POST /api/devuse/relay/desktop` (desktop `DevuseRelayClient` polls every **2.5s** with `{ kind: 'poll', deviceId, deviceName }` and pushes events with `{ kind: 'event', deviceId, event }`)
- **Desktop Identification & Setup:** Desktop uses Clerk's authenticated session cookie (same account as phone) and identifies itself as `win-<hostname>`. Zero extra setup required — enabled by default (`remoteControlEnabled: true`, toggleable in Devuse Settings).
- **Offline / Busy Behavior:** Online TTL is **20 seconds** (`RELAY_ONLINE_TTL_MS`). If desktop is offline, `POST /api/devuse/relay/command` returns HTTP 409 `desktop_offline`. If desktop is busy running another command, the engine emits a rejection `result` event back through the relay.
- **Reachable Tools:** Identical to local desktop Computer mode (same engine, same safety gates, same Island & 3-second countdown on the PC).
- **Architectural Caveat:** Relay buckets are stored **in-memory** (`Map<userId, UserRelayBucket>`) on the Next.js server — a server restart or multi-instance horizontal scaling without Redis/sticky sessions will drop transient online state until the desktop's next 2.5s poll.

---

## 13. Build, Run, and Configuration

- **Versions:** Electron `34.1.1` · Node `v24.11.1` (dev) · Next.js `16.5.0` · React `19` · Clerk `^7.9.17` · Desktop `v0.1.15` (tag `desktop-v0.1.15`, commit `3b389d5`) · Engine `APP_BUILD_HASH` derived from `schema=3|pwa-split|appx-merge|ar-translit|single-entry|v4` (12-char SHA1).
- **Run Dev:**
  - Web: `npm run dev` (starts Next.js on `http://localhost:3000`).
  - Desktop: `npm --prefix desktop run dev` (runs `sync:engine` → `sync:shared` → `tsc` → `electron .` with `DESKTOP_SERVER_URL=http://localhost:3000`; dev origin only allowed when `!app.isPackaged`).
- **Tests:** `npm run test` (27 web/server tests) · `npx tsc --noEmit` · `npm run desktop:test` (35 desktop/engine tests).
- **Build Installer:** `npm --prefix desktop run dist:win` (runs `build:icons` → `build:ts` → `electron-builder --win --publish never`).
- **Native Modules & Packaging (`desktop/electron-builder.yml`):** `@computer-use/nut-js` (`^4.2.0`), `sharp` (`^0.33.3`), `zod` (`^3.25.76`). Packaged with `asar: true` and `asarUnpack` for `node_modules/@computer-use/**`, `node_modules/sharp/**`, `node_modules/@img/**`, and `node_modules/@devuse/engine/dist/*.json`.
- **CI & Deployment Flow:**
  - **Web/Server:** Pushing to `main` deploys Next.js + Brain API + Relay API + Chat UI to Railway (`https://agintication.com`).
  - **Desktop:** Pushing tag `desktop-v*` triggers `.github/workflows/desktop-windows.yml` on `windows-latest` (`npm ci` in `desktop/` only, `sync:engine`, `sync:shared`, `build:icons`, `tsc`, unit tests, NSIS build, publish to GitHub Releases). Currently **unsigned** (no Azure Trusted Signing secrets configured yet).
- **Env Var NAMES & Where Set:**
  - **Server (Railway):** `DEVUSE_BRAIN_PROVIDER`, `DEVUSE_BRAIN_MODEL`, `DEVUSE_BRAIN_FALLBACK_MODEL`, `DEVUSE_VISION_MODEL`, `DEVUSE_BRAIN_API_KEY` (or `OPENROUTER_API_KEY`), `DEVUSE_MAX_OUTPUT_TOKENS`, `DEVUSE_DAILY_SPEND_CAP`, `DEVUSE_ENABLED`, `APP_URL`, Clerk keys.
  - **Desktop Dev Only:** `DESKTOP_SERVER_URL`, `DEVUSE_STAGING_ORIGIN` (ignored in packaged builds).
  - **CI (GitHub Secrets, optional):** `GH_TOKEN` (release publish), signing secrets (not configured).

---

## 14. Capabilities Summary and Limits

### (a) ما يستطيع المستخدم فعله اليوم (Plain Arabic)

**يعمل بثبات (WORKS):**
- فتح أي تطبيق ويندوز بالعربي أو العامية المصرية أو الفرانكو بدون استدعاء السيرفر (مثل: *"افتح كرسر"*، *"افتح كرسر وكروم وشات جي بي تي"*).
- فتح المواقع بحساب جوجل كروم المفضل لديك وتكبير النافذة تلقائياً، ثم النقر (دبل كليك افتراضياً أو ثلاث نقرات أو كليك يمين) على أي عنصر أو مشروع ظاهر على الشاشة (مثل: *"افتح كروم بعدها روح فيجما بعدها اضغط على مشروع 90plus"*).
- الانتظار الذكي لتحميل الصفحات والتطبيقات الثقيلة، والتمرير التلقائي (`scroll`)، والتصحيح التلقائي عند فشل خطوة، وإرسال لقطة شاشة لسؤالك وحفظ طريقتك محلياً للمرة القادمة.
- الكتابة بالعربي والإنجليزي (مع حفظ واسترجاع الحافظة) وتنفيذ +80 اختصار كيبورد في Cursor/VS Code/Word/Excel.
- وصف الشاشة وتشخيص الأخطاء بصرياً، وتوضيح هل المشكلة من Devuse أم من الموقع/الإنترنت/تسجيل الدخول.
- السؤال التوضيحي للأخطاء الإملائية الغامضة (*"تقصد كذا؟"* ← ترد `"آه"` وينفذ).
- التحكم عن بُعد من الموبايل عبر الويب أو بعد تثبيت Agentication كتطبيق PWA على شاشة الموبايل.
- الإيقاف الطارئ الفوري في أي لحظة بـ `Ctrl+Shift+X` أو زر المربع الأحمر في الأيلاند، والشات السريع العائم بـ `Ctrl+Shift+U`.

**يعمل مع ملاحظات (PARTIAL):**
- تنفيذ أوامر التيرمينال داخل VS Code/Cursor وتنظيم النوافذ جنب بعض (`arrange_windows`): كان بهما مشكلتان في `v0.1.15` (`no_foreground` بعد تصغير التطبيق، وعدم تطابق `vscode → Code` للنوافذ المصغّرة) وتم إصلاحهما محلياً وجاهزان للإصدار `v0.1.16`.
- سؤال ChatGPT/Claude/Gemini (`ask_in_app`): يفتح ويبعت السؤال، لكنه لا يقرأ الرد ويرجعه لك في الشات تلقائياً بعد.
- فتح مشاريع الكود بالاسم مباشرة: يعتمد على إعداد `allowedProjectDirs` أو وجود اسم المشروع ظاهراً على الشاشة.

**غير متاح حالياً (NOT BUILT):**
- تشغيل أوامر Shell/CMD حرة في الخلفية (ممنوع أمنياً؛ المتاح فقط سكربتات `package.json` أو الكتابة داخل تيرمينال المحرر).
- وضع المكالمة الصوتية أو الإدخال الصوتي بالموبايل.
- تعدد الحسابات المحلية، الباقات/الكوتا لكل مستخدم، توقيع المثبّت الرسمي (Code Signing)، والتشغيل التلقائي مع بدء ويندوز.

### (b) Top 10 Known Bugs / Limitations by User Impact
1. **`no_foreground` on `press_keys`/`type_text` in `v0.1.15`** after main window minimizes — *fixed locally in uncommitted `typingTools.ts` + `winInput.ts`, awaiting `v0.1.16`.*
2. **`arrange_windows` failing on `vscode` or minimized windows in `v0.1.15`** — *fixed locally in uncommitted `winInput.ts`, awaiting `v0.1.16`.*
3. **In-memory Remote Relay & Spend Cap/Rate Limit:** Server restarts or multi-replica deployments reset online desktop status and daily spend counters.
4. **`ask_in_app` does not return the AI reply** to Devuse chat (especially noticeable when controlling from mobile).
5. **Unsigned Windows `.exe`:** Triggers Windows SmartScreen "Unknown publisher" warning on new machines.
6. **No Auto-Start on Windows Login:** User must launch Agentication Desktop manually before phone remote control works.
7. **Single-pass Vision Click / Recovery:** Cannot complete deeply nested 10-step visual UI flows (no continuous VLM agent loop).
8. **Per-OS-user local storage only:** Switching Clerk accounts on the same Windows PC shares local index, settings, and learned guides.
9. **Brain latency on multi-step vision tasks:** Each `locate`/`recover` round trip takes ~2–5s depending on OpenRouter/model load.
10. **Electron 34.1.1 version pinning:** Pinned for verified native `nut-js` compatibility; upgrading to a newer Electron LTS is a separate future task.

### (c) Things Present in Code That Were Not in the Original Plan
- **Floating Quick-Chat window** (`Ctrl+Shift+U` / `Ctrl+Shift+Space`) with double-click-to-open-app.
- **Fullscreen Screen Water-Flow Halo** (`water-flow.html`).
- **Native Liquid Glass Modal** (`native-modal.html`) with full Chrome `Local State` Google account picker.
- **Mobile-to-Desktop Remote Relay** + **Agentication PWA** (`app/manifest.ts` + `devuse-pwa-install.tsx`).
- **Vision Self-Healing (`taskType: 'recover'`)**, **Screenshot Ask-and-Learn (`learnedGuides.ts`)**, **Auto-Maximize**, and **Side-by-Side Window Tiling**.

### (d) Planned Items Status

| Item | Status | Notes |
|---|---|---|
| Emulator / project workflows | **PARTIAL** | `find_project`, `open_cursor`, `launch_emulator`, `run_project_script` exist; require `allowedProjectDirs` and Android SDK. |
| UIA input focusing | **PARTIAL** | Implemented in `askInApp.ts` (`uiaFocusEditControl`) for Edit controls only; not generalized across all tools. |
| Windows OCR | **NOT BUILT** | Vision relies on server-side `describe`/`locate` models instead of local Windows OCR. |
| Per-account profiles | **NOT BUILT** | Local data is per-Windows-user only (Chrome browser profile picker IS built). |
| Entitlements / quotas / trials | **NOT BUILT** | Only global daily spend cap + per-user 20/min rate limit exist. |
| Downloadable knowledge pack | **NOT BUILT** | `aliases.ar.json` and `web-services.json` are bundled inside the app. |
| Onboarding / consent | **WORKS** | One-time native Liquid Glass vision consent modal persisted in `settings.json`. |
| Kill switch / min API version | **WORKS** | `DEVUSE_ENABLED=false` kill switch on server; `DEVUSE_API_VERSION = 1` enforced on desktop IPC. |
| Telemetry without content | **WORKS** | Content-blind `BrainMetadataLog` verified by sentinel tests. |
| Auto-update / code signing | **PARTIAL** | `electron-updater` is wired (`updater.ts`); Windows code signing is **NOT BUILT** (unsigned installer). |
| Visual control | **PARTIAL** | Single-shot/retry `click_on_screen` (single/double/triple/right) + `scroll` + 1-pass `recover` **WORKS**; continuous VLM loop (`GUIAgent`) is **NOT BUILT**. |

---

## 15. Glossary & FAQ

### Glossary
- **Brain:** Server-side LLM/VLM gateway at `POST /api/devuse/brain` (OpenRouter) that turns complex/colloquial commands into validated JSON plans, locates UI elements, diagnoses screens, and proposes recovery steps.
- **Island:** Native frameless, always-on-top, non-focus-stealing Electron window (`island.html`) showing countdown, live steps, and red-square Stop button.
- **Water-Flow Halo:** Click-through fullscreen glowing border (`water-flow.html`) active while Devuse controls the desktop.
- **Arming:** Mandatory minimum 3-second countdown enforced in the Electron main process before execution begins.
- **Fast Replay:** Legacy UI-TARS action-memory replay mechanism (`actionMemory.ts`); present as code but **not active** in v0.1.15.
- **Outcome Object (`LaunchOutcome`):** `{ launched, foreground, ready, fallback?, strategy, reason? }` — UI only displays a green checkmark when `launched && foreground && ready`.
- **Learned Guides:** Local `learned-guides.json` entries saved when the user teaches Devuse how to recover from a stuck screen.
- **Relay:** Server-mediated HTTP polling bridge allowing a logged-in phone/browser to send commands to the user's online Windows desktop.

### Advisor FAQ (15 Questions)
1. **Does the desktop app contain any LLM API key?** No. All provider keys exist only in server env vars; desktop calls `/api/devuse/brain` using Clerk session cookies.
2. **Do simple commands hit the server?** No. `"افتح كرسر"` and compound app launches run locally with zero server calls.
3. **Can a webpage or model reply trigger commands silently?** No. Only explicit user submission in Computer mode calls `devuse.submit`, IPC enforces exact trusted origin + mainFrame + webContents ID, and Brain plans are Zod-validated on both server and client against a 16-tool allowlist.
4. **Why does the Island not steal focus or show up in screenshots?** Created with `focusable: false` + `showInactive()` + `setContentProtection(true)`.
5. **What stops a runaway command?** Global shortcut `Ctrl+Shift+X`, the Island's red-square Stop button, or the Chat Stop button — aborts the `AbortController`, locks `visibilityGate`, and kills tracked child PIDs + `psWorker`.
6. **Can Devuse type Arabic reliably?** Yes. Non-ASCII text is pasted via UTF-8 clipboard + `Ctrl+V` and the previous clipboard content is restored afterward.
7. **Why did multi-step commands fail before `v0.1.15`?** Brain tasks lacked `dependsOn`, causing `executeTaskPlan` to run them concurrently via `Promise.all`; `v0.1.15` chains all Brain tasks strictly sequentially.
8. **How does Devuse handle slow web pages like Figma?** Mandatory 3.2s settle wait after `open_url`, automatic window maximize, `1600×900` screenshots, and up to 10 `locate` retries (~30s) when `state === 'loading'`.
9. **What happens if a step still fails?** First, 1-pass vision Self-Healing (`taskType: 'recover'`) tries to unblock it (e.g., dismiss popup or scroll). If still failed, Devuse sends the screenshot to the user, asks what to do, executes their guidance, and saves it locally in `learned-guides.json`.
10. **How does phone control work without port forwarding?** Desktop polls `/api/devuse/relay/desktop` every 2.5s over HTTPS; phone sends commands via `/api/devuse/relay/command` and polls events every 2s.
11. **Does closing the Agentication window stop Devuse?** No — it minimizes to the System Tray so running commands, Quick-Chat, `Ctrl+Shift+X`, and mobile relay keep working.
12. **How are Chrome Google accounts handled?** `devuse-chrome.ts` reads Chrome's `Local State` `info_cache`, lets the user pick their preferred account once in a native modal, and passes `--profile-directory` on launches.
13. **What is the server's privacy posture?** Content-blind logging (metadata only) and OpenRouter `data_collection: 'deny'`; personal indexes, locations, and learned guides stay in `<userData>/devuse/`.
14. **Are there uncommitted changes right now?** Yes: two bugfixes (`typingTools.ts` auto-focusing the top app to eliminate `no_foreground`, and `winInput.ts` fixing `vscode` alias + minimized windows in `arrange_windows`) are tested locally (27/27 web, 35/35 desktop) and ready for `v0.1.16`.
15. **What are the highest-leverage next steps?** Ship `v0.1.16` (the two fixes above), add Windows Auto-Start for always-on mobile relay, add `read_reply` for `ask_in_app`, move relay/spend-cap state to Redis if scaling past 1 server replica, and configure Windows Code Signing before public launch.

---

## Executive Summary (10 Lines)
1. **Agentication × Devuse** embeds a Windows computer-use agent inside the Agentication SaaS dashboard (`/dashboard/devuse`), powered by an Electron `34.1.1` desktop app and an in-repo TypeScript engine (`packages/devuse-engine`).
2. Simple commands run locally in <20ms with **zero server calls** via a 6-source Windows app index, 459 Arabic/Egyptian aliases, and 46 web-service fallbacks.
3. Complex, colloquial, multi-step, and visual commands use a **server-side Brain** (`POST /api/devuse/brain`, OpenRouter) with zero provider keys in the desktop app, content-blind logging, and double Zod validation over a 16-tool allowlist.
4. Contrary to older specs, **vision is active** in `v0.1.15` (behind one-time native consent): `describe_screen`, loading-aware `click_on_screen` (single/double/triple/right click + auto-scroll), and 1-pass vision Self-Healing (`recover`).
5. Execution is strictly sequential (`t1 → t2 → t3`), auto-maximizes target apps before visual/editor steps, supports Arabic/English typing and 80+ Editor/Word/Excel shortcuts, and persists user-taught fixes locally in `learned-guides.json`.
6. Safety is enforced in Electron's main process: exact origin + `mainFrame` IPC checks, mandatory 3s arming countdown, non-focus-stealing protected Island/Halo, `https://`-only URLs, no shell interpolation, and `Ctrl+Shift+X` emergency stop.
7. A **Mobile-to-Desktop Relay** (`/api/devuse/relay/*`) plus a full-screen mobile chat UI and **Agentication PWA** let users control their Windows PC directly from their phone.
8. All personal/learned data stays local in `<userData>/devuse/`; per-account separation, billing quotas, Windows auto-start, `ask_in_app` reply reading, and Windows Code Signing are not yet built.
9. Live testing on `v0.1.15` confirmed Figma + `90plus` end-to-end and surfaced two bugs (`no_foreground` on `press_keys` after minimize, and `arrange_windows` missing `vscode`/minimized windows).
10. Both fixes are implemented and verified locally (27/27 web tests, 35/35 desktop tests, 0 TypeScript errors) and ready for release as `v0.1.16` upon owner approval.
