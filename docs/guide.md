# SkyMate Desktop Guide

[Back to README](../README.md) · [Security](../SECURITY.md) · [Testing](../TESTING.md)

## First Launch

1. Download the latest Windows installer or portable ZIP from **Releases** (or run from source with `npm.cmd start`).
2. Because community builds are unsigned, Windows SmartScreen may show a warning — review the source code first before running.
3. SkyMate opens in the system tray and shows the main dashboard.

## Shortcuts

| Shortcut | Action |
| :--- | :--- |
| **`Ctrl + Space`** | Show / hide the floating command bar |
| **`Esc`** (while task running) | Emergency stop for the active task |
| **`Esc`** (inside floating bar) | Hide the floating bar |
| **`Enter`** | Run the typed command |

## Setting Up AI Vision (Optional)

Local commands work **free with no API key**. For screen-reading AI actions:

1. Open **Connections** in the left sidebar.
2. Pick a provider: **Google Gemini**, **OpenRouter**, or **OpenAI**.
3. Enter your model name (default: `gemini-2.5-flash` for Gemini).
4. Paste your API key and click **Save Settings** — it is encrypted via Windows DPAPI.
5. Click **Test Connection** to verify it works.

### Approval Modes

- **Safe mode (`matters`, default):** Asks for confirmation before `pay`, `delete`, `send`, or `run` (terminal) actions.
- **Ask all (`all`):** Asks before every AI-proposed action.
- **Hands-free (`never`):** Executes automatically without popups (use with caution).

## Voice & Wake Word (Windows)

1. Open **Voice** and select your **Reply Language**:
   - `Hinglish (Latin letters)`
   - `Roman Urdu (Latin letters)`
   - `English`
   - `Hindi`
2. Click **Test microphone** and speak for 6 seconds to confirm your mic works (runs 100% locally).
3. Toggle **Enable "Hey SkyMate"** to listen locally in the background using Windows Speech Recognition.
4. On **Home**, click the inline **Mic** icon for one-shot offline dictation (`scripts/dictate.ps1`).

## Tasks & Routines

Open **Tasks** to run or add 1-click custom macros, for example:
- **Study Mode:** `Notepad kholo aur YouTube pe lofi music search karo`
- **Side by Side:** `Chrome aur Notepad side by side laga do`
- **Quick Note:** `Notepad kholo aur likho Today's notes:`
- **Take Screenshot:** `Screenshot lo` (saved in `Pictures/SkyMate`)

- **Select Area Privacy Crop:** Click **`Full screen`** in the top bar (or say `"area select karo"`) and drag a rectangle. AI vision only captures and uploads that selected area, and click coordinates map accurately back to the desktop. Right-click the button (or say `"clear area"`) to reset to full screen.
- **Guide-Only Mode, App Exclusions & Pacing:** Configure under **Connections** — block clicks entirely, prevent screenshots of password managers/banking apps, and choose `Fast` (`80ms`), `Balanced` (`280ms`), or `Deliberate` (`900ms`) step pacing.
- **System Doctor (`Activity → Run Doctor` or `npm.cmd run doctor`):** Checks Node.js, Electron, scripts, offline Speech Recognizer, and Warm Win32 Daemon latency without capturing the screen or printing API keys.
- **Saved Workflows (`Tasks → Saved Workflows`):** Run parameterized templates like `workflow yt_search lofi music` or `workflow quick_note Meeting at 10`.
- **CLI & MCP Server:** Run `npm.cmd run cli -- "Chrome kholo"` from terminal, or connect Claude Code / Cursor / Codex / OpenCode / Antigravity using **Connections → MCP Server**.

## Theme & Floating Bar

- Use the **Light / Dark / Auto** switcher at the bottom of the sidebar.
- Use the **Floating bar** toggle switch to show or hide the compact command strip.
