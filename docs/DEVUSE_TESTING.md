# Devuse Server-Side Brain — Local & Staging Testing Guide

## (a) Run the Server Locally

1. Copy `.env.example` to `.env.local` and configure the server-only Devuse Brain variables:
   - `DEVUSE_ENABLED=true`
   - `DEVUSE_BRAIN_PROVIDER=openrouter` (or `openai`)
   - `DEVUSE_BRAIN_MODEL=openai/gpt-4o-mini`
   - `DEVUSE_BRAIN_FALLBACK_MODEL=` (optional)
   - `DEVUSE_BRAIN_API_KEY=<your-server-only-key>` (never put this in `desktop/` or `NEXT_PUBLIC_*`)
   - `DEVUSE_MAX_OUTPUT_TOKENS=800`
   - `DEVUSE_DAILY_SPEND_CAP=5.0`
2. Start the Next.js server:
   ```bash
   npm run dev
   ```
3. Before building the desktop app (`npm run desktop:build:win` or `npm run desktop:test`), rebuild and sync the shared engine tarball:
   ```bash
   npm --prefix desktop run sync:engine
   ```

## (b) Run Desktop App in Dev Mode (`http://localhost:3000`)

`http://localhost:3000` is allowed **only** when `!app.isPackaged` (`desktop/src/devuse-security.ts`):

```bash
npm run desktop:dev
```

Sign in with your Google/Clerk account inside the Electron window, then open `/dashboard/devuse` and switch to **Computer** mode.

## (c) Point a Non-Packaged Desktop Build at a Preview Deployment

For testing against a Vercel/Railway preview URL in **non-packaged** dev mode only (`!app.isPackaged`), set both `DESKTOP_SERVER_URL` and `DEVUSE_STAGING_ORIGIN` before launching Electron:

```powershell
$env:DESKTOP_SERVER_URL = "https://your-preview.up.railway.app"
$env:DEVUSE_STAGING_ORIGIN = "https://your-preview.up.railway.app"
npm run desktop:dev
```

> **Security note:** `DEVUSE_STAGING_ORIGIN` and `DESKTOP_SERVER_URL` are ignored by `isTrustedDevuseOrigin` when `app.isPackaged === true` (packaged builds strictly accept `https://agintication.com` only).

## (d) Manual Test Checklist

1. `"افتح كرسر"` → opens Cursor, and the server log shows **ZERO** `/api/devuse/brain` gateway calls.
2. A command the local parser cannot handle → **one** gateway call → valid plan → executes with the 3-second countdown and native island.
3. Stop the server → the same unparsed command shows `"Brain unavailable"` / `"تعذر الاتصال بالخادم"` while `"افتح كرسر"` still works locally.
4. Set `DEVUSE_ENABLED=false` → clear disabled message in chat and island.
5. Inspect server logs → metadata only (`userId`, `taskType`, `model`, token counts, `latencyMs`, `status`); **no** command text anywhere.
6. Inspect the installer / app bundle (`desktop/release/win-unpacked`) → **no** provider API key or provider URL (`openrouter.ai` / `api.openai.com`).
7. Press `Ctrl+Shift+X` mid-command → stops execution and cleans up agent-spawned child processes immediately.
