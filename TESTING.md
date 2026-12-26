# Testing SkyMate

This guide covers automated unit tests, syntax validation, and manual desktop checks for SkyMate.

## Quick Automated Tests & Diagnostics

Run the built-in Node.js test suite (no external test runner needed):

```powershell
npm.cmd test
npm.cmd run doctor
npm.cmd run cli -- "Chrome kholo"
npm.cmd run mcp -- --status
```

What `test/awaaz.test.js` covers:
- Local Hindi, English, and Hinglish command parsing
- Roman Urdu command parsing (`khol dein`, `awaz barhao`, `tasveer lo`, `likh dein`)
- Window arrangement parsing (`side by side`, `left`, `right`, `minimize`, `maximize`, `close`)
- Chained command splitting (`Notepad kholo aur likho ...`)
- Devanagari → Hinglish romanization
- Safety risk classification (`pay`, `delete`, `send`, `run`) and approval modes (`matters`, `all`, `never`)
- AI action schema validation and JSON extraction

## Syntax & Script Verification

Check all JavaScript files:

```powershell
Get-ChildItem -Recurse -Path src,test -Filter *.js | ForEach-Object { node --check $_.FullName }
```

Check PowerShell speech scripts (`scripts/wake.ps1`, `scripts/dictate.ps1`):

```powershell
Get-ChildItem -Path scripts -Filter *.ps1 | ForEach-Object {
  $errors = $null
  [void][System.Management.Automation.PSParser]::Tokenize((Get-Content $_.FullName -Raw), [ref]$errors)
  if ($errors.Count -gt 0) { throw "Syntax error in $($_.Name)" }
  Write-Output "$($_.Name): OK"
}
```

## Manual Desktop Checklist

1. **Launch & Tray:** Run `npm.cmd start` and verify the tray icon and dashboard appear.
2. **Floating Bar:** Press `Ctrl + Space` to toggle the floating bar; press `Esc` inside the bar to hide it.
3. **Local Commands (no API key):** Try `"Notepad kholo"`, `"Chrome aur Notepad side by side laga do"`, `"Screenshot lo"` (verify PNG saved in `Pictures/SkyMate`).
4. **Mic Dictation:** Click the Mic button on Home and speak `"open notepad"` (uses offline `scripts/dictate.ps1`).
5. **6-Second Mic Test:** Open **Voice → Test microphone**, speak for 6 seconds, and confirm the level meter moves.
6. **Wake Word:** Toggle **Enable "Hey SkyMate"** and confirm status turns active on Windows.
7. **Theme Switcher:** Toggle **Light / Dark / Auto** in the sidebar footer.
8. **AI Vision (optional):** Add a Gemini / OpenRouter / OpenAI key in **Connections**, click **Test Connection**, and try a visual task.
