# Agentication Desktop — Manual Test Pack

Run all commands from the repository root (`c:\agenticatipon\agentcation`) unless noted otherwise.

---

## 1. Dev Sign-In on Localhost (Default Browser Handshake)

1. Start the Next.js server:
   ```powershell
   pnpm dev
   ```
2. In a second terminal, launch the Electron app:
   ```powershell
   npm run desktop:dev
   ```
3. Navigate to `/sign-in`.
   - **Expected:** The **"Continue in Browser"** banner renders on first paint (no layout flash) because of the `AgenticationDesktop/<version>` User-Agent. In Chrome/Edge directly, this banner is hidden.
4. Click **"Continue in Browser"**.
   - **Expected:** Your default browser opens `/auth/desktop-start?state=...&next=%2Fdashboard`. Complete Clerk sign-in (Google, GitHub, or email).
5. On `/auth/desktop-complete`, allow the browser prompt **"Open Agentication"** (if shown).
   - **Expected:** Electron comes to the foreground, navigates to `/auth/desktop-exchange`, redeems the ticket, strips `?ticket=...` from history, and lands signed in on `/dashboard`.

---

> **Protocol registration caveat (Dev vs. Installed):** Launching `npm run desktop:dev` registers `agentcation://` in `HKCU\Software\Classes\agentcation` pointing to `electron.exe`. If you later test the **installed** build, re-run the installed `Agentication.exe` (or re-run the installer) so Windows re-binds `agentcation://` to the installed executable.

## 2. Cold Start from Deep Link

1. Quit Agentication completely (Tray → **Quit Agentication**).
2. Run:
   ```powershell
   npm --prefix desktop run send-link -- "agentcation://open?path=/dashboard/integrations"
   ```
3. **Expected:** Electron launches cold and opens `/dashboard/integrations` directly.

---

## 3. Second-Instance Deep Link (No Duplicate Window)

1. With Agentication already running (or minimized to the Tray), run:
   ```powershell
   npm --prefix desktop run send-link -- "agentcation://open?path=/dashboard/messages"
   ```
2. **Expected:** No second window or second tray icon spawns. The existing window restores/focuses and navigates to `/dashboard/messages`.

---

## 4. Bad / Expired State & Reused / Expired Ticket

1. **Wrong state:**
   ```powershell
   npm --prefix desktop run send-link -- "agentcation://auth-callback?ticket=fake&state=wrongstate12345678"
   ```
   - **Expected:** Electron shows warning dialog *"Sign-in could not be completed"* and does **not** navigate to `/auth/desktop-exchange`.
2. **Expired state (>2 minutes):**
   - Click **"Continue in Browser"**, wait **>2 minutes** before clicking **"Open Agentication"** on `/auth/desktop-complete`.
   - **Expected:** Electron rejects the expired state with the same warning dialog.
3. **Expired or reused ticket:**
   - Open `/auth/desktop-exchange?ticket=already_used_or_expired` directly inside Electron (or replay a captured `ticket` within 2 minutes if testing in a second attempt).
   - **Expected:** Clerk rejects the ticket; `/auth/desktop-exchange` displays *"This sign-in link expired or was already used."* with a **"Try signing in again"** button, and `window.location.search` is empty.

---

## 5. Open-Redirect Payloads in `next=` and `open?path=`

1. Test via deep link:
   ```powershell
   npm --prefix desktop run send-link -- "agentcation://open?path=//evil.com"
   npm --prefix desktop run send-link -- "agentcation://open?path=https://evil.com"
   npm --prefix desktop run send-link -- "agentcation://open?path=/%2f/evil.com"
   ```
   - **Expected:** Electron navigates to `/dashboard`, never `evil.com`.
2. Test `next=` in `/auth/desktop-start`:
   - Open `http://localhost:3000/auth/desktop-start?state=abcdefghijklmnop1234&next=//evil.com` in your browser.
   - **Expected:** `redirect_url` resolves to `/auth/desktop-complete?...&next=%2Fdashboard`.

---

## 6. Offline Page, Retry & Sub-Frame Isolation

1. Stop `pnpm dev` (`Ctrl+C`), then reload Electron (`Ctrl+R` or click a link).
   - **Expected:** `desktop/renderer/offline.html` renders with *"Can’t reach Agentication"*, target URL, and **Retry** button.
2. Start `pnpm dev` again and click **Retry**.
   - **Expected:** App recovers and loads `http://localhost:3000`.
3. **Sub-frame failure isolation:**
   - Open DevTools in dev (`Ctrl+Shift+I`) on a working page and inject a failing iframe:
     ```js
     const f = document.createElement('iframe'); f.src = 'https://localhost:59999/nope'; document.body.appendChild(f);
     ```
   - **Expected:** Main page stays intact; `offline.html` does **not** replace the app.

---

## 7. Tray, Notifications (Installed Build), Startup Toggle & Quit

1. Click the window **Close (X)** button.
   - **Expected:** Window hides to the System Tray; app stays running.
2. Click the Tray icon.
   - **Expected:** Window restores and focuses.
3. **Notification toast (test on the installed build only):** Windows toast notifications require a Start Menu shortcut matching `AppUserModelId` (`com.agentication.desktop`), which only the NSIS installer creates. In the installed app (or with a test page), trigger:
   ```js
   await window.desktop.notify({ title: 'Test Alert', body: 'Notification works', route: '/dashboard/messages' })
   ```
   - **Expected:** Windows toast notification appears; clicking it focuses the window and navigates to `/dashboard/messages`.
4. Right-click Tray icon → toggle **Launch at Startup**.
   - **Expected:** Checkbox state persists (`window.desktop.getAutoLaunch()` reflects the change).
5. Right-click Tray icon → **Quit Agentication**.
   - **Expected:** Process exits cleanly (`isQuitting = true` bypasses close-to-tray).

---

## 8. Verify Logs Contain No Secrets

At startup, the app logs its exact `userData` and `logFile` paths:
- **Dev mode:** `%APPDATA%\Electron\logs\main.log` (or check the `[app] started ... logFile=...` line)
- **Installed build:** `%APPDATA%\Agentication\logs\main.log`

Run in PowerShell after testing auth flows (replace `<sent-state>` and `<sent-ticket>` with the literal values from your test):
```powershell
$log = "$env:APPDATA\Agentication\logs\main.log"   # or $env:APPDATA\Electron\logs\main.log in dev
Get-Content $log | Select-Object -Last 30
Select-String -Path $log -Pattern "ticket=|state=|token=|code=|Authorization:|Cookie:" | Select-String -NotMatch "\[redacted\]"
Select-String -Path $log -SimpleMatch "<sent-state>", "<sent-ticket>"
```
- **Expected:** Both `Select-String` checks print **nothing** (no unredacted keys and no literal secret/state/ticket values survive).

---

## 9. Build & Install the NSIS `.exe` Locally

Windows requires **Developer Mode** (Settings → System → For developers → Developer Mode) or an **Administrator** PowerShell because `electron-builder` extracts `winCodeSign` symlinks.

```powershell
npm run desktop:build:win
```
- **Expected:** `desktop/release/Agentication-Setup-0.1.0.exe` is created.
- Run `Agentication-Setup-0.1.0.exe`, complete installation, launch Agentication, and repeat **Test 2** (`send-link`) to verify `agentcation://` invokes the installed `Agentication.exe`.

---

## 10. Auto-Update Test (`0.1.0` → `0.1.1` via GitHub Releases)

1. Tag and push `desktop-v0.1.0` so CI publishes `Agentication-Setup-0.1.0.exe` + `latest.yml` to GitHub Releases.
2. Download `Agentication-Setup-0.1.0.exe` from the `desktop-v0.1.0` GitHub Release and install it on Windows.
3. Bump `"version"` in `desktop/package.json` to `"0.1.1"`, commit, tag `desktop-v0.1.1`, and push so CI publishes `Agentication-Setup-0.1.1.exe` + `latest.yml` to GitHub Releases.
4. Launch the installed `0.1.0` app and wait ~30 seconds (or right-click Tray → **Check for Updates**).
5. **Expected:** `electron-updater` downloads `0.1.1` from GitHub Releases and shows the dialog *"Agentication 0.1.1 is ready to install."* with **Restart Now / Later**. Clicking **Restart Now** sets `isQuitting = true`, calls `quitAndInstall()`, and relaunches on `0.1.1`.
