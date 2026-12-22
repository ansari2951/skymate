# SkyMate — Desktop Voice Assistant

**Bolo. SkyMate kar dega.**  
Hindi, English, aur Hinglish mein Windows PC control karne wala Electron desktop assistant.

## Features
- **Offline Local Commands (No API Key):** `Notepad kholo`, `Chrome kholo`, `YouTube pe lofi search karo`, `Screenshot lo`, `Desktop dikhao`, `Neeche scroll karo`, chained commands (`Notepad kholo aur likho hello`).
- **AI Vision Control:** Gemini, OpenRouter, ya OpenAI API key lagao — SkyMate screen dekh kar step-by-step actions execute karega.
- **Safety & Approvals:** Default mode `Ask when it matters` (`pay`, `delete`, `send`, `run` par confirmation popup). `Esc` se kabhi bhi task stop karo.
- **Secure Keys:** API keys Windows DPAPI (`Electron safeStorage`) se encrypt hoti hain.
- **Floating Bar:** `Ctrl + Space` se kahin bhi open/hide karo.
- **Local Wake Word (Windows):** `"Hey SkyMate"` offline Windows Speech Recognition (`scripts/wake.ps1`) se chalta hai.

## Run

```bash
npm install
npm test
npm start
```

## Build Windows Installer

```bash
npm run dist:win
```
