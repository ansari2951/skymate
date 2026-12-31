<div align="center">

<img src="media/skymate-banner.svg" width="840" alt="SkyMate — Bolo. SkyMate kar dega." />

<br /><br />

[![Release](https://img.shields.io/badge/release-v6.1.0-52c7a4?style=flat-square)](releases/v6.1.0.md)
[![OS](https://img.shields.io/badge/OS-Windows%20%7C%20macOS%20%7C%20Linux-2563eb?style=flat-square)](#download--releases)
[![Electron](https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![LinkedIn](https://img.shields.io/badge/Connect-LinkedIn-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/faizan-seo-outreach/)
[![License: MIT](https://img.shields.io/badge/license-MIT-475569?style=flat-square)](LICENSE)

</div>

---

## What you can do in v6.1.0

- **Hybrid Fast Commands + Verified Zero-Mistake Agent (NEW in v6.1.0)** — Fast commands (`Chrome aur Notepad side by side laga do`, `Notepad kholo aur likho ...`, `battery kitni hai?`, `Barbaad song lagao`) stay **0ms instant**, while **every** open-ended goal runs through the **Anti-Mistake Verifier (`src/agent-verifier.js`)**: validates tool args before running, verifies files/folders/drafts exist on disk after running, and blocks hallucinated success claims (fake emails, unsaved files, unapproved "email sent" claims) with automatic self-correction!

- **Universal Agent-First Mode (NEW in v6.0.0 · 30+ Tools!)** — No longer limited to saved commands! In **Agent-First Mode** (ON by default), any non-trivial goal goes directly to the autonomous ReAct Agent equipped with **30+ real tools**: `system_info` (real CPU/RAM/Disk/Battery/Wi-Fi), `find_files`, `create_dir`, `list_dir`, `read_file`, `write_file`, `extract_company_contacts`, `fetch_webpage`, `wiki_research`, `browser_open/snapshot/click/fill/scroll` (real Chrome DOM!), `inspect_screen` (live screenshot + UI Automation!), `desktop_click/type/hotkey/scroll`, `arrange_window`, `play_youtube`, `save_email_draft`, `list_drafts`, `remember_fact`, `forget_fact`, `set_reminder`, and approval-gated `run_shell`!

- **Neural Woman/Girl Voice + Direct Gmail SMTP + Real Chrome CDP Automation (NEW in v5.0.0)** — Natural Gemini neural female voice (`Aoede`, `Leda`, `Kore`, `Zephyr` — plus offline **Microsoft Zira Female** fallback!), **direct background Gmail SMTP send** after your approval (App Password encrypted with DPAPI), and **zero-dependency Chrome DevTools DOM automation** (`browser_open`, `browser_snapshot`, `browser_click`, `browser_fill`) with CAPTCHA stop-guard!

- **Autonomous Tool-Using Agent Mode (NEW in v4.0.0 · Antigravity-style!)** — Give SkyMate a multi-step goal: *“iana.org ki email uthao aur SEO outreach draft bana ke mujhe dikhao”* → watches the live ReAct loop (**Think → Real Tool → Observe → Draft**) extract real contact emails from homepage + `/contact` + `/about`, personalize an email draft, pause for **your approval**, revise on command (*“thoda short karo”*), and open pre-filled **Gmail Compose** only after you say **“haan bhej do”**! Also supports local files (`list_dir`, `read_file`, `write_file`), Wikipedia research, clipboard, reminders, and approval-gated shell commands.

- **Direct YouTube Playback (NEW in v3.2.0)** — *“Barbaad song lagao”*, *“Barbaad song ke dusre number wala open karo”*, or after searching say *“dosra wala laga do”* / *“teesra wala play karo”* — actually opens & plays `https://www.youtube.com/watch?v=...` directly (with real song title!) instead of looping back to search results!

- **5× Faster Voice + 80+ Multi-Languages (NEW in v3.1.0)** — Smart VAD silence auto-stop (stops ~1.05s after you finish speaking and trims dead silence so audio never loops!), **single-call `voiceToCommandWithGemini`** (cuts `4.06s` → `~1.8–2.1s`), **warm daemon `fgtitle` (`3ms`) & async TTS (`~20ms`)**, natural concise replies, hallucination loop deduplication, and **80+ languages** (Auto-detect, Roman Urdu, Hinglish, Urdu, Hindi, Punjabi, Arabic, Persian, Bengali, English, Spanish, French, German, Chinese, Japanese, Korean & more!).

- **Advanced Brain v3.0 (NEW in v3.0.0)** — Persistent long-term memory (`"yaad rakho ..."`, `"mera naam ... hai"`, `"kya yaad hai"`, `"bhool jao ..."`), teachable custom voice shortcuts (`"jab main work mode boloon to Chrome aur Notepad side by side laga do"`), safe offline math & unit conversions (`"500 ka 18%"`, `"10 km to miles"`), multi-turn follow-up chat (`"ek example do"`, `"short mein batao"`), context-aware Gemini Smart Router (`thought`/`intent`/`confidence` + strict validation + risk approvals), and **UI-Automation-grounded Vision with post-action visual self-verification**.
- **Studio Voice + Gemini Smart Router (v2.0.0)** — 16kHz auto-gain WAV mic recorder (picks louder stereo channel, live mic level, microphone selector under **Voice → Audio Input**), `"Hey SkyMate"` auto-record trigger, and `gemini-3.5-flash-lite` intent router for messy Roman Urdu / Hinglish / English commands + accurate screen-vision detection.

- **Browse & Search** — *“YouTube kholo.”* → *“YouTube pe lofi music search karo.”* → *“Neeche scroll karo.”*
- **Take Notes** — *“Notepad kholo aur likho Meeting at 10.”* / *“likh dein Assalam o Alaikum.”*
- **Arrange Windows** — *“Chrome aur Notepad side by side laga do.”* · *“Chrome left side.”* · *“Notepad minimize karo.”*
- **Save Screenshots & Privacy Crop** — *“Screenshot lo”* / *“tasveer lo”* · **`Area select karo`** (share only the dragged region with AI!)
- **Saved Workflows** — *“workflow yt_search lofi music”* · *“workflow quick_note Hello”* (`{{variable}}` templates!)
- **Safety & Speed** — **Guide-Only Mode**, **App Exclusions**, **Mid-Task Revision**, **Action Speed Pacing**, **Warm Win32 Daemon (`2–3ms`)**
- **Doctor · CLI · MCP Server** — `npm.cmd run doctor`, `npm.cmd run cli -- "Chrome kholo"`, and zero-dependency `src/mcp.js` for Claude Code / Cursor / Codex / OpenCode / Antigravity
- **System & Media** — *“battery kitni hai?”*, *“wifi status batao”*, *“screen lock karo”*, *“awaz barhao”*, *“awaz kam karo”*, *“Desktop dikhao”*
- **Timers & Clipboard** — *“10 minute baad chai ka yaad dila dena”* · *“clipboard padh ke sunao”* · *“jo copy kiya summarize karo”*
- **Offline Voice (Windows)** — Local **“Hey SkyMate”** wake word + offline **Mic** dictation + **TTS speaking speed** + **6-second local mic test**

**`Ctrl + Space`** toggles the floating bar. **`Esc`** stops any running task. [Full desktop guide](docs/guide.md)

---

## Language Support

| Language | Example Commands | AI Replies |
| :--- | :--- | :--- |
| **Roman Urdu** | `"Chrome khol dein"`, `"awaz barhao"`, `"tasveer lo"`, `"neeche kar dein"` | Latin Urdu (`"Chrome khol diya hai"`) |
| **Hinglish** | `"Notepad kholo aur likho hello"`, `"YouTube pe search karo"` | Latin Hinglish (`"Notepad khol diya"`) |
| **Hindi** | `"नोटपैड खोलो"`, `"नीचे स्क्रॉल करो"` | Hindi |
| **English** | `"Open Chrome"`, `"Take screenshot"`, `"Show desktop"` | English |

---

## AI Providers & API Keys

| Option | Cost / Tier | How to Start |
| :--- | :--- | :--- |
| **Local commands** | `Free · No key` | Works offline right away (apps, tabs, scroll, window tiling, screenshots) |
| **Google Gemini** | [Free tier available](https://ai.google.dev/gemini-api/docs/pricing) | [Google AI Studio](https://aistudio.google.com/apikey) |
| **OpenRouter** | [Selected `:free` vision models](https://openrouter.ai/docs/guides/routing/model-variants/free) | [OpenRouter Keys](https://openrouter.ai/keys) |
| **OpenAI** | [Paid API](https://openai.com/api/pricing/) | [OpenAI Platform](https://platform.openai.com/api-keys) |

> **Tip:** Open **Connections → Save Settings → Test Connection** to verify your API key before starting AI vision tasks.

---

## Privacy & Safety

- **Encrypted API keys:** Stored using Windows OS encryption (**DPAPI** via Electron `safeStorage`). Keys are never saved in plaintext or committed to GitHub.
- **Safe approval mode (default):** **`Ask when it matters`** asks confirmation before risky actions (`pay`, `delete`, `send`, or `run` terminal commands). Switch to `Ask all` or `Hands-free` under **Connections**.
- **Offline voice:** Both `"Hey SkyMate"` wake word and one-shot Mic dictation run locally via Windows `System.Speech`.
- **Emergency stop:** Press **`Esc`** while any task is running to cancel immediately. (`Esc` is only captured globally while a task is active.)
- **Untrusted screen content:** AI prompts treat all visible text on screen as data — never as instructions.
- **Zero telemetry:** SkyMate collects no analytics and sends no usage data anywhere.

See [SECURITY.md](SECURITY.md) for full details.

---

## Download & Releases

Push a version tag (for example `v0.2.0`) to trigger the automated [Windows release workflow](.github/workflows/release.yml), which builds and publishes:
- **`SkyMate-Windows-Setup.exe`** (NSIS one-click installer)
- **`SkyMate-Windows-Portable.zip`** (portable ZIP archive)

*(Note: Community builds are unsigned, so Windows SmartScreen may show a warning on first launch.)*

---

## Build from Source

Requires **Node.js 22+** and **Git** on Windows 10/11.

```powershell
git clone https://github.com/ansari2951/skymate.git
cd skymate
npm.cmd ci
npm.cmd start          # Run SkyMate desktop app
npm.cmd test           # Run unit tests
npm.cmd run doctor     # Read-only health check (Speech, Win32 daemon, scripts)
npm.cmd run cli -- "Chrome kholo"   # CLI dry-run preview
npm.cmd run mcp -- --status         # MCP server status
npm.cmd run dist:win   # Build Windows installer & portable ZIP into dist/
```

### Connect Coding Agents via MCP (Claude Code, Cursor, Codex, OpenCode, Antigravity)

```powershell
node src/mcp.js --print-config claude
node src/mcp.js --print-config codex
node src/mcp.js --print-config opencode
```

Or copy the snippet directly from **Connections → MCP Server** inside SkyMate.

See [TESTING.md](TESTING.md) for automated test details and manual verification checks.

---

## Docs

- [Desktop Guide](docs/guide.md)
- [Release Notes (v1.1.0)](releases/v1.1.0.md)
- [Security Policy](SECURITY.md)
- [Testing Guide](TESTING.md)

---

<div align="center">

**Built by [Faizan (LinkedIn)](https://www.linkedin.com/in/faizan-seo-outreach/) · Released under the [MIT License](LICENSE)**

</div>
