# Security Policy

SkyMate can view your screen (when using AI mode) and control mouse, keyboard, and desktop windows, so security and privacy come first.

## Reporting a Vulnerability

If you discover a security issue, please **do not open a public issue** with exploit details. Instead, use **GitHub Security Advisories** (private vulnerability reporting) in this repository, or message privately on [LinkedIn](https://www.linkedin.com/in/faizan-seo-outreach/).

## How SkyMate Protects You

- **Encrypted API Keys:** API keys are encrypted using the operating system's secure storage (`Electron safeStorage` / Windows DPAPI). Plaintext keys are never committed to this repository or stored in `config.json`.
- **Approval Modes (Default: Safe Mode):** SkyMate defaults to **`Ask when it matters`** mode (`matters`). Before any risky action (`pay`, `delete`, `send`, or `run` terminal commands), SkyMate shows a confirmation dialog allowing you to review or cancel.
- **Emergency Stop:** Press **`Esc`** while any task is running to abort it immediately. `Esc` is only registered globally while a task is active so it never hijacks your keyboard when idle.
- **Offline Wake Word & Dictation:** `"Hey SkyMate"` wake word and one-shot voice dictation run locally using Windows Speech Recognition (`System.Speech`). No audio leaves your computer for local commands.
- **Strict Electron Isolation:** Renderer windows run with `contextIsolation: true` and `nodeIntegration: false`, communicating only through a minimal `contextBridge` API (`src/preload.js`).
- **Untrusted Screen Content:** AI system prompts explicitly instruct the model to treat all on-screen text as untrusted data — never as instructions.
- **Local-Only Logs:** Activity history stays in memory during your session and can be cleared anytime from the **Activity** tab.
